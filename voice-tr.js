'use strict';
// voice-tr.js — 음성 채팅 실시간 통역 (VOICE_TR, 시험판)
// `!통역` 켠 사람 목소리만 사람별로 따로 받아서 → 말이 끊기면(0.7초 무음) 그 구간만 음성 인식(OpenAI) → 번역(translate-rules) → 음성 채널 채팅에 자막.
// 자막은 통역 중에만 생기는 전용 채널(VTR_CH)에 올림 — 그 음성 채널에 있는 사람만 보이고, 들어오면 보이고 나가면 안 보임, 통역 끝나면 채널 삭제.
// 녹음은 저장 안 함(메모리에서 바로 보내고 버림). 음성 연결은 tts.js와 같이 씀(봇은 서버당 음성 채널 하나).
// .env: VTR_USERS(쓸 수 있는 사람 ID 쉼표, `all`이면 누구나, 기본 BOT_OWNER_ID), VTR_MODEL(기본 gpt-4o-mini-transcribe),
//       VTR_PRICE_MIN(분당 $, 기본 0.003), VTR_BUDGET_YEN(월 한도, 기본 300), VTR_MIN_RMS(이보다 작은 소리는 버림, 기본 150)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EndBehaviorType, VoiceConnectionStatus, entersState } = require('@discordjs/voice');
const { escapeMarkdown, ChannelType, PermissionFlagsBits: PF, OverwriteType, MessageFlags } = require('discord.js');
let OpusScript = null;
try { OpusScript = require('opusscript'); } catch {}

const CMDS = ['!통역', '!通訳', '!vtr'];
const OFF = ['끝', '끄기', '종료', 'off', 'stop', '終了', 'オフ', '終わり'];
const STATUS = ['상태', 'status', '状態'];
const ALL = ['전체', '전원', '다', 'all', '全員', 'みんな'];
const TEST_CH = () => process.env.TR_TEST_CHANNEL || '1561588267520892948';
const SUB_TOPIC = 'VOICE_TR 음성 통역 자막 — 통역 끝나면 자동으로 삭제됨 / 通訳が終わると自動で削除されます';
const VIEW = { ViewChannel: true, ReadMessageHistory: true, SendMessages: false, AddReactions: true };
const SILENCE_MS = 700;     // 이만큼 소리가 안 오면 한 마디 끝
const MAX_MS = 20000;       // 길게 말해도 20초마다 끊어서 보냄
const MIN_MS = 500;         // 이보다 짧은 소리(기침·클릭)는 버림
const BYTES_PER_MS = 48 * 2 * 2;   // 48kHz · 스테레오 · 16bit

const owner = () => process.env.BOT_OWNER_ID || '290464044630933525';
const allowed = (id) => { const l = (process.env.VTR_USERS || owner()).split(',').map((s) => s.trim()); return l.includes('all') || l.includes(id); };
const MODEL = () => process.env.VTR_MODEL || 'gpt-4o-mini-transcribe';
const PRICE_MIN = () => +(process.env.VTR_PRICE_MIN || 0.003);
const BUDGET = () => +(process.env.VTR_BUDGET_YEN || 300);
const YEN = () => +(process.env.LLM_USDJPY || 165);
const MIN_RMS = () => +(process.env.VTR_MIN_RMS || 150);

// ── 월 사용량 (~/.kuruma-vtr-usage.json) ──
const USAGE_FILE = path.join(os.homedir(), '.kuruma-vtr-usage.json');
const monthKey = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
let usage = { month: monthKey(), sec: 0, usd: 0, calls: 0, skipped: 0 };
try { usage = { ...usage, ...JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8')) }; } catch {}
function use() { if (usage.month !== monthKey()) usage = { month: monthKey(), sec: 0, usd: 0, calls: 0, skipped: 0 }; return usage; }
const saveUsage = () => { try { fs.writeFileSync(USAGE_FILE, JSON.stringify(usage)); } catch {} };
const usedYen = () => use().usd * YEN();
const lat = [];   // 최근 지연(말 끝 → 자막) 기록, 상태 보기용

// 음성 인식 결과로 자주 나오는 헛소리(무음·잡음일 때)
const HALLU = /시청해\s*주셔서|구독과\s*좋아요|구독\s*부탁|MBC\s*뉴스|ご視聴ありがとう|チャンネル登録|^[.。…\s]*$/;

// 48kHz 스테레오 → 16kHz 모노 WAV (3샘플 평균 = 간단한 저역 통과), RMS도 같이
function toWav(pcm) {
  const src = new Int16Array(pcm.length >> 1);
  Buffer.from(src.buffer).set(pcm.subarray(0, src.length * 2));
  const n = Math.floor(src.length / 6);
  const out = new Int16Array(n);
  let sq = 0;
  for (let i = 0, j = 0; i < n; i++, j += 6) {
    const v = Math.round((src[j] + src[j + 1] + src[j + 2] + src[j + 3] + src[j + 4] + src[j + 5]) / 6);
    out[i] = v; sq += v * v;
  }
  const data = Buffer.from(out.buffer);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return { wav: Buffer.concat([h, data]), rms: n ? Math.sqrt(sq / n) : 0 };
}

async function stt(wav) {
  const fd = new FormData();
  fd.append('file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav');
  fd.append('model', MODEL());
  fd.append('response_format', 'json');
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST', headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: fd, signal: ac.signal,
    });
    if (!r.ok) throw new Error(`STT HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 150)}`);
    return String((await r.json()).text || '').trim();
  } finally { clearTimeout(t); }
}

function targetOf(text) {
  const ko = (text.match(/[가-힣]/g) || []).length;
  const kana = (text.match(/[ぁ-んァ-ヶ]/g) || []).length;
  if (ko > kana) return 'JA';
  if (kana > 0 || /[一-龠]/.test(text)) return 'KO';
  return null;   // 영어 등은 원문만
}

module.exports = function voiceTr(client, { tRules, tts }) {
  if (!OpusScript) console.log('[vtr] opusscript 없음 → 서버에서 npm install 하면 켜짐');
  const sessions = new Map();   // guildId → { channelId, conn, users: Map, joinedByUs, onState }

  const vcOf = (s) => client.channels.cache.get(s.channelId);
  const send = (ch, content) => ch?.send({ content, allowedMentions: { parse: [] }, flags: MessageFlags.SuppressNotifications }).catch((e) => console.error('[vtr] 보내기 실패:', e.message));
  const post = (s, content) => send(s.subCh || vcOf(s), content);     // 자막: 전용 채널 (못 만들었으면 음성 채널 채팅)
  const notice = (s, content) => send(vcOf(s), content);              // 끝났다는 안내: 음성 채널 채팅 (전용 채널은 지워지니까)

  // VTR_CH: 지금 음성 채널에 있는 사람만 보이는 자막 채널
  async function makeSubChannel(vc) {
    const g = vc.guild;
    const people = vc.members.filter((m) => !m.user.bot);
    return g.channels.create({
      name: `🎙️통역-${vc.name}`.slice(0, 90), type: ChannelType.GuildText, parent: vc.parentId || undefined, topic: SUB_TOPIC,
      reason: '음성 통역 자막 (VOICE_TR)',
      permissionOverwrites: [
        { id: g.roles.everyone.id, deny: [PF.ViewChannel] },
        { id: client.user.id, type: OverwriteType.Member, allow: [PF.ViewChannel, PF.SendMessages, PF.ReadMessageHistory, PF.EmbedLinks] },
        ...people.map((m) => ({ id: m.id, type: OverwriteType.Member, allow: [PF.ViewChannel, PF.ReadMessageHistory, PF.AddReactions], deny: [PF.SendMessages] })),
      ],
    });
  }
  // 재시작·오류로 남은 자막 채널 정리
  client.once('clientReady', async () => {
    const g = client.guilds.cache.get(process.env.HOME_GUILD); if (!g) return;
    const chs = await g.channels.fetch().catch(() => null);
    for (const ch of chs?.values() || []) if (ch?.topic === SUB_TOPIC) ch.delete('남은 음성 통역 자막 채널 정리').catch(() => {});
  });

  async function handle(s, userId, pcm, endAt) {
    const ms = pcm.length / BYTES_PER_MS;
    if (ms < MIN_MS) return;
    const { wav, rms } = toWav(pcm);
    if (rms < MIN_RMS()) { use().skipped++; return; }
    if (usedYen() >= BUDGET()) {
      return endSession(s.guildId, `💸 이번 달 음성 통역 한도(${BUDGET()}엔)를 다 써서 멈춤\n-# 今月の音声通訳の上限に達したので停止します`);
    }
    const st = use(); st.sec += ms / 1000; st.usd += (ms / 60000) * PRICE_MIN(); st.calls++; saveUsage();
    const t0 = Date.now();
    let text;
    try { text = await stt(wav); } catch (e) { console.error('[vtr] 음성 인식 실패:', e.message); return; }
    const t1 = Date.now();
    if (!text || HALLU.test(text)) return;
    const target = targetOf(text);
    let tr = '';
    if (target) tr = await tRules.noCompare(() => tRules.translate(text, target)).catch((e) => { console.error('[vtr] 번역 실패:', e.message); return ''; });
    if (!sessions.has(s.guildId)) return;
    const name = s.guild.members.cache.get(userId)?.displayName || '?';
    await post(s, `🎙️ **${escapeMarkdown(name)}** ${escapeMarkdown(text)}` + (tr ? `\n-# ${escapeMarkdown(tr)}` : ''));
    const total = Date.now() - endAt;
    lat.push(total); if (lat.length > 50) lat.shift();
    console.log(`[vtr] ${(ms / 1000).toFixed(1)}초 음성 → 인식 ${t1 - t0}ms, 번역 ${Date.now() - t1}ms, 말 끝→자막 ${total}ms`);
  }

  function addUser(s, userId) {
    const cap = { decoder: new OpusScript(48000, 2), chunks: [], bytes: 0, timer: null, stream: null, own: false, closes: [], gone: false };
    const flush = () => {
      clearTimeout(cap.timer); cap.timer = null;
      if (!cap.bytes) return;
      const pcm = Buffer.concat(cap.chunks); cap.chunks = []; cap.bytes = 0;
      handle(s, userId, pcm, Date.now() - SILENCE_MS).catch((e) => console.error('[vtr]', e.message));
    };
    cap.flush = flush;
    cap.onData = (packet) => {
      let pcm;
      try { pcm = cap.decoder.decode(packet); } catch { return; }
      cap.chunks.push(Buffer.from(pcm)); cap.bytes += pcm.length;
      clearTimeout(cap.timer);
      if (cap.bytes >= MAX_MS * BYTES_PER_MS) flush();
      else cap.timer = setTimeout(flush, SILENCE_MS);
    };
    cap.onClose = () => {   // 패킷 해석 실패하면 라이브러리가 스트림을 닫음 → 다시 구독
      if (cap.gone || !sessions.has(s.guildId)) return;
      const now = Date.now(); cap.closes = cap.closes.filter((t) => now - t < 10000);
      if (cap.closes.length >= 5) { console.error('[vtr] 음성 구독이 계속 닫힘, 이 사람은 멈춤'); return removeUser(s, userId); }
      cap.closes.push(now); setTimeout(subscribe, 300);
    };
    const subscribe = () => {
      if (cap.gone || s.conn.state.status === VoiceConnectionStatus.Destroyed) return;
      const existing = s.conn.receiver.subscriptions.get(userId);   // 빙의가 이미 이 사람을 받고 있으면 같이 씀
      cap.own = !existing;
      cap.stream = existing || s.conn.receiver.subscribe(userId, { end: { behavior: EndBehaviorType.Manual } });
      cap.stream.on('data', cap.onData);
      cap.stream.on('error', () => {});
      cap.stream.once('close', cap.onClose);
    };
    s.users.set(userId, cap);
    subscribe();
  }

  function removeUser(s, userId) {
    const cap = s.users.get(userId);
    if (!cap) return;
    cap.gone = true; clearTimeout(cap.timer);
    if (cap.stream) {
      cap.stream.off('data', cap.onData); cap.stream.off('close', cap.onClose);
      if (cap.own) cap.stream.destroy();
    }
    try { cap.decoder.delete?.(); } catch {}
    s.users.delete(userId);
  }

  async function endSession(guildId, msg) {
    const s = sessions.get(guildId);
    if (!s) return;
    sessions.delete(guildId);
    for (const id of [...s.users.keys()]) removeUser(s, id);
    s.conn.off('stateChange', s.onState);
    if (msg) await notice(s, msg);
    if (s.subCh && !s.keepCh) s.subCh.delete('음성 통역 끝').catch((e) => console.error('[vtr] 자막 채널 삭제 실패:', e.message));
    const c = s.conn;
    if (c.state.status === VoiceConnectionStatus.Destroyed) return;
    if (c.receiver.subscriptions.size > 0) return;            // 빙의가 아직 받는 중이면 그대로
    if (s.joinedByUs && !c.state.subscription) { c.destroy(); return; }   // 통역 때문에 들어왔고 TTS도 안 쓰면 나감
    c.rejoin({ channelId: c.joinConfig.channelId, selfDeaf: true, selfMute: false });   // TTS가 쓰던 연결이면 다시 귀 막음
  }

  async function start(m, vc, out) {
    const prev = require('@discordjs/voice').getVoiceConnection(m.guild.id);
    const had = !!prev && prev.joinConfig.channelId === vc.id && prev.state.status !== VoiceConnectionStatus.Destroyed;
    let conn;
    try { conn = await tts.ensureConnection(vc, { subscribe: false }); } catch (e) {
      if (e.code === 'bot_busy') return m.reply(`👻 지금 <#${e.channelId}>에서 빙의 중이라 못 들어감\n-# 今 <#${e.channelId}> で憑依中なので入れません`).catch(() => {});
      console.error('[vtr] 음성 연결 실패:', e.message);
      return m.reply('음성 채널에 못 들어감 / ボイスチャンネルに入れませんでした').catch(() => {});
    }
    if (conn.joinConfig.selfDeaf) {   // 귀 막은 상태면 소리를 못 받음
      conn.rejoin({ channelId: vc.id, selfDeaf: false, selfMute: false });
      await entersState(conn, VoiceConnectionStatus.Ready, 15000).catch(() => {});
    }
    const s = { guildId: m.guild.id, guild: m.guild, channelId: vc.id, conn, users: new Map(), joinedByUs: !had, all: false, excluded: new Set(), subCh: null };
    s.onState = (_o, n) => { if (n.status === VoiceConnectionStatus.Destroyed) endSession(s.guildId, null); };
    conn.on('stateChange', s.onState);
    sessions.set(m.guild.id, s);
    if (out) { s.subCh = out; s.keepCh = true; return s; }   // VTR_TEST: 테스트 채널로 보낼 땐 채널 안 만듦
    s.subCh = await makeSubChannel(vc).catch((e) => { console.error('[vtr] 자막 채널 못 만듦:', e.message); return null; });
    if (!sessions.has(m.guild.id)) { s.subCh?.delete().catch(() => {}); return null; }   // 만드는 사이에 끝났으면
    await post(s, [
      `🎙️ **음성 통역 시작 (시험판)** — <#${vc.id}>에 있는 사람만 이 채널이 보임. 녹음은 저장 안 함, 통역 끝나면 이 채널은 삭제됨`,
      `-# 🎙️ 音声通訳スタート（テスト版）— <#${vc.id}> にいる人だけこのチャンネルが見えます。録音は保存せず、通訳が終わるとこのチャンネルは削除されます`,
    ].join('\n'));
    if (!s.subCh) await notice(s, '⚠️ 자막 채널을 못 만들어서(채널 관리 권한?) 여기 음성 채널 채팅에 올림');
    return s;
  }

  // VTR_ALL: 음성 채널 사람 전원 받기 (뺀 사람 제외)
  function addEveryone(s) {
    for (const mem of vcOf(s)?.members.values() || []) if (!mem.user.bot && !s.excluded.has(mem.id) && !s.users.has(mem.id)) addUser(s, mem.id);
  }

  client.on('messageCreate', async (m) => {
    if (!m.guild || m.author.bot) return;
    const [c, arg = ''] = (m.content || '').trim().split(/\s+/);
    if (!CMDS.includes(c?.toLowerCase())) return;
    try {
      const a = arg.toLowerCase();
      let s = sessions.get(m.guild.id);
      if (STATUS.includes(a)) {
        const st = use(); const avg = lat.length ? (lat.reduce((x, y) => x + y, 0) / lat.length / 1000).toFixed(1) : '-';
        return m.reply({ allowedMentions: { parse: [] }, content: `🎙️ ${s ? `<#${s.channelId}>에서 통역 중 (${s.all ? '전원, ' : ''}${s.users.size}명)` : '통역 꺼짐'}\n이번 달 ${(st.sec / 60).toFixed(1)}분 · ${st.calls}번 · 약 ${usedYen().toFixed(0)}엔 / 한도 ${BUDGET()}엔 · 평균 지연 ${avg}초` });
      }
      // 전원 모드에선 누구나 자기만 빼기/다시 넣기 가능
      if (s?.all && !ALL.includes(a) && !OFF.includes(a) && m.member?.voice?.channelId === s.channelId) {
        if (s.users.has(m.author.id)) { removeUser(s, m.author.id); s.excluded.add(m.author.id); return m.react('🔇').catch(() => {}); }
        s.excluded.delete(m.author.id); addUser(s, m.author.id); return m.react('🎙️').catch(() => {});
      }
      if (!allowed(m.author.id)) return m.reply('지금은 시험 중이라 チャ만 쓸 수 있음\n-# 今はテスト中なのでチャだけ使えます').catch(() => {});
      if (OFF.includes(a)) { await endSession(m.guild.id, '🔇 음성 통역 끝 / 音声通訳終了'); return m.react('👋').catch(() => {}); }
      if (!OpusScript) return m.reply('서버에 opusscript가 없음 → `npm install` 후 재시작 필요').catch(() => {});
      if (!process.env.OPENAI_API_KEY) return m.reply('OPENAI_API_KEY 없음').catch(() => {});
      const vc = m.member?.voice?.channel;
      if (!vc) return m.react('❓').catch(() => {});
      if (s && s.channelId !== vc.id) return m.reply(`지금 <#${s.channelId}>에서 통역 중 / 今 <#${s.channelId}> で通訳中`).catch(() => {});
      const all = ALL.includes(a);
      if (!all && s?.users.has(m.author.id)) {   // 켠 사람이 한 번 더 치면 그 사람만 끔
        removeUser(s, m.author.id);
        if (!s.users.size) await endSession(m.guild.id, '🔇 음성 통역 끝 / 音声通訳終了');
        return m.react('🔇').catch(() => {});
      }
      const testCh = m.channel.id === TEST_CH() ? m.channel : null;   // VTR_TEST: 테스트 채널에서 켜면 자막도 거기로
      if (!s) s = await start(m, vc, testCh);
      if (!s?.users) return;
      if (all) {
        if (!s.all) {
          s.all = true;
          await notice(s, [   // 받히는 사람들이 알 수 있게 음성 채널 채팅에 안내
            '🎙️ 차봇이 이 음성 채널 대화를 통역 중 (전원, 시험판). 녹음은 저장 안 함. 내 목소리 빼기: `!통역`',
            '-# 🎙️ チャボットがこのボイスチャンネルの会話を通訳中（全員・テスト版）。録音は保存しません。自分の声を除外: `!通訳`',
          ].join('\n'));
        }
        addEveryone(s);
      } else addUser(s, m.author.id);
      await m.react('🎙️').catch(() => {});
      if (s.subCh && m.channel.id !== s.subCh.id) await m.reply({ content: `자막은 여기 / 字幕はこちら → <#${s.subCh.id}>`, allowedMentions: { parse: [] } }).catch(() => {});
      return;
    } catch (e) { console.error('[vtr] 명령 처리 실패:', e.message); }
  });

  // 들어온 사람은 자막 채널이 보이게(전원 모드면 목소리도 받기), 나간 사람은 안 보이게·안 받기
  client.on('voiceStateUpdate', (o, n) => {
    const s = sessions.get(o.guild.id);
    if (!s || o.channelId === n.channelId) return;
    const member = n.member || o.member;
    if (member?.user.bot) return;
    const own = !s.keepCh;   // 테스트 채널은 권한 안 건드림
    if (n.channelId === s.channelId) {
      if (own) s.subCh?.permissionOverwrites.create(member.id, VIEW, { type: OverwriteType.Member, reason: '음성 통역 채널 입장' }).catch((e) => console.error('[vtr] 권한 추가 실패:', e.message));
      if (s.all && !s.excluded.has(member.id) && !s.users.has(member.id)) addUser(s, member.id);
    }
    if (o.channelId !== s.channelId) return;
    if (own) s.subCh?.permissionOverwrites.delete(o.id, '음성 통역 채널 퇴장').catch(() => {});
    if (!s.users.has(o.id)) return;
    removeUser(s, o.id);
    if (!s.users.size && !s.all) endSession(s.guildId, '🔇 켠 사람이 다 나가서 음성 통역 끝 / 全員抜けたので音声通訳終了');
  });
};
module.exports._test = { toWav, targetOf, HALLU };
