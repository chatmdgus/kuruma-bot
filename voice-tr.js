'use strict';
// voice-tr.js — 음성 채팅 실시간 통역 (VOICE_TR, 시험판)
// `!통역` 켠 사람 목소리만 사람별로 따로 받아서 → 말이 끊기면(0.7초 무음) 그 구간만 음성 인식(OpenAI) → 번역(translate-rules) → 음성 채널 채팅에 자막.
// 자막은 음성 채널에 딸린 채팅에 알림 없이 올리고 VTR_KEEP_HOURS(기본 5)시간 뒤 자동 삭제 (VTR_VCCHAT).
// 녹음은 저장 안 함(메모리에서 바로 보내고 버림). 음성 연결은 tts.js와 같이 씀(봇은 서버당 음성 채널 하나).
// .env: VTR_USERS(쓸 수 있는 사람 ID 쉼표, `all`이면 누구나, 기본 BOT_OWNER_ID), VTR_MODEL(기본 gpt-4o-mini-transcribe),
//       VTR_PRICE_MIN(분당 $, 기본 0.003), VTR_BUDGET_YEN(월 한도, 기본 300)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EndBehaviorType, VoiceConnectionStatus, entersState } = require('@discordjs/voice');
const { escapeMarkdown, MessageFlags } = require('discord.js');

const CMDS = ['!통역', '!通訳', '!翻訳', '!vtr'];   // 일본인은 !翻訳로 많이 침 (전각 ！도 fullwidth-cmd가 처리)
const OFF = ['끝', '끄기', '종료', 'off', 'stop', '終了', 'オフ', '終わり'];
const STATUS = ['상태', 'status', '状態'];
const ALL = ['전체', '전원', '다', 'all', '全員', 'みんな'];
const ME = ['나만', 'me', '自分だけ', '自分'];   // `!통역 나만`: 내 목소리만 (기본은 전원)
const TEST_CH = () => process.env.TR_TEST_CHANNEL || '1561588267520892948';
const SUB_TOPIC = 'VOICE_TR 음성 통역 자막 — 통역 끝나면 자동으로 삭제됨 / 通訳が終わると自動で削除されます';
const SILENCE_MS = +(process.env.VTR_SILENCE_MS || 1000);   // 이만큼 소리가 안 오면 한 마디 끝 (짧으면 문장 중간에 끊겨서 인식이 나빠짐)
const MAX_MS = 20000;       // 길게 말해도 20초마다 끊어서 보냄
const MIN_MS = 600;         // 이보다 짧은 소리(기침·클릭·숨소리)는 버림

const owner = () => process.env.BOT_OWNER_ID || '290464044630933525';
const allowed = (id) => { const l = (process.env.VTR_USERS || owner()).split(',').map((s) => s.trim()); return l.includes('all') || l.includes(id); };
const MODEL = () => process.env.VTR_MODEL || 'gpt-4o-mini-transcribe';   // 주인 결정: 비용 반값인 mini (더 정확한 건 VTR_MODEL=gpt-4o-transcribe, 분당 약 $0.006)
const PRICE_MIN = () => +(process.env.VTR_PRICE_MIN || (MODEL().includes('mini') ? 0.003 : 0.006));
const BUDGET = () => +(process.env.VTR_BUDGET_YEN || (process.env.SONIOX_API_KEY ? 1500 : 300));   // Soniox 쓰면 기본 월 1500엔
const YEN = () => +(process.env.LLM_USDJPY || 165);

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
// 혼자 나오면 거의 다 잡음을 잘못 들은 것 (Whisper 단골 헛소리·추임새)
const FILLER = /^(감사합니다|아멘|고맙습니다|감사해요|아+|어+|음+|으+|네|예|응|오|와|ありがとうございます|ありがとうございました|はい|うん|あ+|え+|おお|ん+|お疲れ様でした|ご視聴ありがとうございました)[.。!！?？…~ー\s]*$/;
const HALLU = /자막\s*(제공|by)|字幕(提供|作成|by)|시청해\s*주셔서|구독과\s*좋아요|구독\s*부탁|MBC\s*뉴스|ご視聴ありがとう|チャンネル登録|다음\s*(영상|시간)에\s*(서\s*)?만나|(次|また次)の(動画|映像)で(お会い|会い)|^[.。…\s]*$/;
// VTR_STOCK: 잡음일 때 나오는 영어 상투어. 언어를 정해 다시 물으면 한국어·일본어 말을 지어내서 다시 안 물음 (횟수도 아낌)
const STOCK = /^\W*(you|thank you( very much| so much)?|thanks( for watching)?|bye([ -]bye)?|oh|okay|ok|hmm+|uh|um|ah|yeah|(i'll )?see you( next time| in the next video)?|the end|субтитры.*)\W*$/i;

// VTR_OGG: 받은 Opus 패킷을 풀지 않고 그대로 Ogg 파일로 묶어서 보냄.
// (예전엔 opusscript로 풀었는데, 이상한 패킷 하나에 wasm이 assert로 죽으면 그 뒤로 전부 못 풀었음)
const OGG_CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; t[i] = r >>> 0; } return t; })();
function oggPage(type, granule, seq, packets) {
  const lace = [];
  for (const p of packets) { let n = p.length; while (n >= 255) { lace.push(255); n -= 255; } lace.push(n); }
  const h = Buffer.alloc(27 + lace.length);
  h.write('OggS', 0); h[4] = 0; h[5] = type; h.writeBigUInt64LE(BigInt(granule), 6);
  h.writeUInt32LE(0x6b757275, 14); h.writeUInt32LE(seq, 18); h.writeUInt32LE(0, 22); h[26] = lace.length;
  Buffer.from(lace).copy(h, 27);
  const page = Buffer.concat([h, ...packets]);
  let crc = 0; for (const b of page) crc = ((crc << 8) ^ OGG_CRC[((crc >>> 24) ^ b) & 0xff]) >>> 0;
  page.writeUInt32LE(crc, 22);
  return page;
}
// Opus 패킷 하나가 몇 샘플(48kHz)인지 — TOC 바이트로 계산
function opusSamples(p) {
  if (!p.length) return 0;
  const c = p[0] >> 3, code = p[0] & 3;
  const fs = c < 12 ? [480, 960, 1920, 2880][c & 3] : c < 16 ? [480, 960][c & 1] : [120, 240, 480, 960][c & 3];
  return fs * (code === 0 ? 1 : code === 3 ? (p[1] || 0) & 0x3f : 2);
}
function toOgg(packets) {
  const head = Buffer.alloc(19); head.write('OpusHead', 0); head[8] = 1; head[9] = 2; head.writeUInt16LE(0, 10); head.writeUInt32LE(48000, 12);
  const vendor = Buffer.from('kuruma');
  const tags = Buffer.alloc(16 + vendor.length); tags.write('OpusTags', 0); tags.writeUInt32LE(vendor.length, 8); vendor.copy(tags, 12); tags.writeUInt32LE(0, 12 + vendor.length);
  const pages = [oggPage(2, 0, 0, [head]), oggPage(0, 0, 1, [tags])];
  let granule = 0, seq = 2, voiced = 0, group = [], laces = 0;
  for (let i = 0; i < packets.length; i++) {
    const p = packets[i], n = opusSamples(p), l = Math.floor(p.length / 255) + 1;
    if (p.length > 10) voiced += n;   // 3바이트짜리 무음 프레임은 빼고 실제 소리만
    if (laces + l > 255) { pages.push(oggPage(0, granule, seq++, group)); group = []; laces = 0; }
    group.push(p); laces += l; granule += n;
  }
  pages.push(oggPage(4, granule, seq, group));
  return { ogg: Buffer.concat(pages), ms: granule / 48, voicedMs: voiced / 48 };
}

// VTR_GROQ: .env GROQ_API_KEY 있으면 음성 인식은 Groq 무료(whisper-large-v3-turbo). 무료 한도(2026-12-25 응답 헤더로 확인): 모델마다 하루 100번·분당 10번 (예전엔 2000번·20번)
// 한도에 걸리면 VTR_FALLBACK_OPENAI=1일 때만 OpenAI(유료)로, 아니면 그 말은 건너뜀. VTR_STT=openai면 Groq 안 씀
const useGroq = () => !!process.env.GROQ_API_KEY && process.env.VTR_STT !== 'openai';
const GROQ_MODEL = () => process.env.VTR_GROQ_MODEL || 'whisper-large-v3';   // turbo보다 정확, 무료 한도는 같음
const GROQ_RPM = 9, GROQ_RPD = 100;   // GROQ_RPD 는 첫 값. 그다음부터는 응답 헤더(x-ratelimit-*)를 따름
// VTR_CF: CF_STT_URL 이 있으면 Cloudflare Workers AI whisper turbo 먼저, 하루 몫을 다 쓰거나 실패하면 Groq. 없으면 Groq 만. Worker 는 scripts/cf-whisper/
const useCf = () => /^https:/.test(process.env.CF_STT_URL || '') && (process.env.CF_STT_TOKEN || '').length >= 16 && process.env.VTR_STT !== 'openai';
const CF_DAY_SEC = () => +(process.env.CF_STT_DAY_SEC || 6400);   // 하루에 보낼 소리 길이(초). 무료 하루 1만 뉴런 가운데 5천은 게임방 채팅 번역 몫 → 5천 ÷ 분당 46.63 = 107분
const utcDay = () => new Date().toISOString().slice(0, 10);   // Cloudflare 무료 양은 UTC 0시(한국 9시)에 다시 참
// Whisper는 잡음·숨소리를 "감사합니다."·"아" 같은 말로 지어냄 → 자신 없는 구간은 버림
// VTR_NSP: 말 없음 확률만 보고 버리면 멀쩡한 일본어도 많이 버려져서(시험 132개 중 26개), 자신까지 낮을 때만 버림(4개)
const cleanSegments = (segs) => segs.filter((g) => !((g.no_speech_prob ?? 0) > 0.5 && (g.avg_logprob ?? 0) < -0.5) && (g.avg_logprob ?? 0) > -1.0 && (g.compression_ratio ?? 1) < 2.4).map((g) => String(g.text || '').trim()).join(' ').trim();
const groqQuota = {};   // 모델 → { limit, left } (Groq 가 알려준 하루 요청 수)
async function sttCf(audio, language) {
  const r = await fetch(process.env.CF_STT_URL, {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.CF_STT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio: audio.toString('base64'), language }), signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) { const body = (await r.text().catch(() => '')).slice(0, 600); const e = new Error(`STT(cf) HTTP ${r.status} ${body}`); e.status = r.status; e.daily = /"daily":true/.test(body); throw e; }
  const j = await r.json();
  return Array.isArray(j.segments) && j.segments.length ? cleanSegments(j.segments) : String(j.text || '').trim();
}
// VTR_SONIOX: .env SONIOX_API_KEY 있으면 음성 인식은 Soniox(유료, 실시간 $0.12/시간 ≈ 분당 $0.002). 한일 섞인 말에 강하다고 함
// 실패하거나 월 한도(VTR_BUDGET_YEN, 기본 1500엔)를 넘으면 Groq 무료로. VTR_STT=groq|openai면 Soniox 안 씀
const useSoniox = () => !!process.env.SONIOX_API_KEY && !['groq', 'openai'].includes(process.env.VTR_STT);
const SONIOX_MODEL = () => process.env.VTR_SONIOX_MODEL || 'stt-rt-v5';
const SONIOX_PRICE_MIN = () => +(process.env.VTR_SONIOX_PRICE_MIN || 0.002);
function sttSoniox(audio, language) {
  const WebSocket = require('ws');
  return new Promise((resolve, reject) => {
    const out = []; let done = false;
    const ws = new WebSocket(process.env.VTR_SONIOX_URL || 'wss://stt-rt.soniox.com/transcribe-websocket', { headers: { Authorization: `Bearer ${process.env.SONIOX_API_KEY}` } });
    const t = setTimeout(() => finish(new Error('STT(soniox) 시간 초과')), 20000);
    function finish(err) { if (done) return; done = true; clearTimeout(t); try { ws.close(); } catch {} err ? reject(err) : resolve(out.join('').trim()); }
    ws.on('open', () => {
      const cfg = { model: SONIOX_MODEL(), audio_format: 'auto', language_hints: language ? [language] : ['ko', 'ja'], enable_language_identification: true };
      if (language) cfg.language_hints_strict = true;
      ws.send(JSON.stringify(cfg));
      ws.send(audio);   // 한 마디 Ogg 통째로
      ws.send('');      // 빈 메시지 = 오디오 끝
    });
    ws.on('message', (data) => {
      let j; try { j = JSON.parse(data.toString()); } catch { return; }
      if (j.error_code) { const e = new Error(`STT(soniox) ${j.error_code} ${j.error_message || ''}`); e.status = j.error_code; return finish(e); }
      for (const tk of j.tokens || []) if (tk.is_final && tk.text !== '<end>' && tk.text !== '<fin>') out.push(tk.text);
      if (j.finished) finish();
    });
    ws.on('error', (e) => finish(e));
    ws.on('close', () => finish());
  });
}

async function stt(audio, prompt, language, provider = 'openai', model = null) {
  if (provider === 'soniox') return sttSoniox(audio, language);
  const groq = provider === 'groq';
  const fd = new FormData();
  fd.append('file', new Blob([audio], { type: 'audio/ogg' }), 'speech.ogg');
  fd.append('model', model || (groq ? GROQ_MODEL() : MODEL()));
  fd.append('response_format', groq ? 'verbose_json' : 'json');   // VTR_HALLU2: Groq는 구간별 '말 없음 확률'을 같이 받아서 잡음 구간을 버림
  if (prompt) fd.append('prompt', prompt);
  if (language) fd.append('language', language);   // VTR_ACC: 참가자 이름·직전 대화를 알려줘서 이름·문맥 인식 개선
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(groq ? 'https://api.groq.com/openai/v1/audio/transcriptions' : 'https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST', headers: { Authorization: `Bearer ${groq ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY}` }, body: fd, signal: ac.signal,
    });
    if (groq) { const h = (k) => r.headers?.get?.(`x-ratelimit-${k}-requests`); if (h('limit') && h('remaining')) groqQuota[model || GROQ_MODEL()] = { limit: +h('limit'), left: +h('remaining') }; }
    if (!r.ok) { const e = new Error(`STT(${provider}) HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 600)}`); e.status = r.status; e.retryAfter = +r.headers?.get?.('retry-after') || 0; throw e; }
    const j = await r.json();
    if (groq && Array.isArray(j.segments)) return cleanSegments(j.segments);
    return String(j.text || '').trim();
  } finally { clearTimeout(t); }
}

function targetOf(text) {
  const ko = (text.match(/[가-힣]/g) || []).length;
  const kana = (text.match(/[ぁ-んァ-ヶ]/g) || []).length;
  if (ko > kana) return 'JA';
  if (kana > 0 || /[一-龠]/.test(text)) return 'KO';
  return null;   // 영어 등은 원문만
}

// 그 사람이 주로 쓰는 언어: 이번 통역에서 인식된 언어 → 국적 역할(한국/일본) → 한국어
function langOf(s, userId) {
  const l = s.langs?.[userId];
  if (l && l.ko !== l.ja) return l.ko > l.ja ? 'ko' : 'ja';
  const roles = s.guild.members.cache.get(userId)?.roles?.cache;
  if (roles?.some((r) => /日本|일본|japan/i.test(r.name))) return 'ja';
  return 'ko';
}

module.exports = function voiceTr(client, { tRules, tts }) {
  const sessions = new Map();   // guildId → { channelId, conn, users: Map, joinedByUs, onState }

  const vcOf = (s) => client.channels.cache.get(s.channelId);
  // VTR_VCCHAT: 자막은 음성 채널에 딸린 채팅에 (알림 없이), KEEP_H 시간 뒤 자동 삭제 (재시작해도 ~/.kuruma-vtr-msgs.json으로 이어서)
  const KEEP_MS = () => +(process.env.VTR_KEEP_HOURS || 5) * 3600e3;
  const MSG_FILE = path.join(os.homedir(), '.kuruma-vtr-msgs.json');
  let expiring = [];
  try { expiring = JSON.parse(fs.readFileSync(MSG_FILE, 'utf8')); } catch {}
  const saveExp = () => { try { fs.writeFileSync(MSG_FILE, JSON.stringify(expiring)); } catch {} };
  async function sweep() {
    const now = Date.now();
    const due = expiring.filter((x) => x.t <= now);
    if (!due.length) return;
    expiring = expiring.filter((x) => x.t > now); saveExp();
    const byCh = new Map();
    for (const x of due) byCh.set(x.c, [...(byCh.get(x.c) || []), x.m]);
    for (const [cid, ids] of byCh) {
      const ch = await client.channels.fetch(cid).catch(() => null);
      if (!ch) continue;
      for (let k = 0; k < ids.length; k += 100) {
        const part = ids.slice(k, k + 100);
        if (part.length === 1) await ch.messages.delete(part[0]).catch(() => {});
        else await ch.bulkDelete(part, true).catch((e) => console.error('[vtr] 자막 지우기 실패:', e.message));
      }
    }
  }
  client.once('clientReady', () => { sweep(); setInterval(sweep, 10 * 60e3).unref?.(); });
  const send = async (ch, content) => {
    const msg = await ch?.send({ content, allowedMentions: { parse: [] }, flags: MessageFlags.SuppressNotifications }).catch((e) => console.error('[vtr] 보내기 실패:', e.message));
    if (msg) { expiring.push({ c: msg.channelId, m: msg.id, t: Date.now() + KEEP_MS() }); saveExp(); }
    return msg;
  };
  const post = (s, content) => send(s.outCh || vcOf(s), content);   // 자막: 음성 채널 채팅 (테스트 채널에서 켰으면 거기)
  const notice = (s, content) => send(vcOf(s), content);             // 시작·끝 안내는 늘 음성 채널 채팅

  // 예전(VTR_CH) 전용 자막 채널이 남아 있으면 정리
  client.once('clientReady', async () => {
    const g = client.guilds.cache.get(process.env.HOME_GUILD); if (!g) return;
    const chs = await g.channels.fetch().catch(() => null);
    for (const ch of chs?.values() || []) if (ch?.topic === SUB_TOPIC) ch.delete('남은 음성 통역 자막 채널 정리').catch(() => {});
  });

  // VTR_CREDIT: 음성 인식 비용도 OpenAI 선불 크레딧에서 나가니까 번역 쪽 누적(total)에도 더함 → !번역상태·주간 리포트의 남은 크레딧이 맞게
  function charge(ms) {
    const c = (ms / 60000) * PRICE_MIN();
    const st = use(); st.sec += ms / 1000; st.usd += c; st.calls++; saveUsage();
    const L = tRules.llmShared?.state?.(); if (L) { L.total = (L.total || 0) + c; tRules.llmShared.save(); }
  }
  function sonioxCharge(ms) {   // Soniox는 OpenAI 크레딧과 별개, 월 한도(usd)에만 더함
    const st = use(); st.sec += ms / 1000; st.usd += (ms / 60000) * SONIOX_PRICE_MIN(); st.calls++; st.sonioxSec = (st.sonioxSec || 0) + ms / 1000; saveUsage();
  }
  const canSoniox = () => useSoniox() && usedYen() < BUDGET();
  let sonioxFailAt = 0;
  // Groq 무료 한도 세기 (분당·하루). GROQ_TWO: 한도가 모델마다 따로라 large-v3 가 막히면 turbo 로 넘김. 429 는 Groq 가 알려준 시간만큼만 쉼
  const groqHits = [], groqWait = {};
  const groqModels = () => [...new Set([GROQ_MODEL(), 'whisper-large-v3-turbo'])];
  function groqPick() {
    const now = Date.now(); while (groqHits.length && now - groqHits[0].t > 60e3) groqHits.shift();
    const st = use(), day = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
    if (st.groqDay !== day) { st.groqDay = day; st.groqN = 0; }
    return groqModels().find((m) => !(groqWait[m] > now) && groqHits.filter((h) => h.m === m).length < GROQ_RPM) || null;
  }
  const groqFree = () => !!groqPick();
  // 무료 모델을 차례로 써 봄. 다 막혔으면 null
  async function groqTry(wav, prompt, lang, ms) {
    for (let k = 0; k < 2; k++) {
      const m = groqPick(); if (!m) return null;
      groqHits.push({ t: Date.now(), m });
      try { const t = await stt(wav, prompt, lang, 'groq', m); groqCount(ms); return t; } catch (e) {
        if (e.status !== 429) throw e;
        const sec = Math.min(3600, Math.max(5, e.retryAfter || 60)); groqWait[m] = Date.now() + sec * 1000;
        console.log(`[vtr] Groq 한도 (${m}) → ${sec}초 쉼: ${String(e.message).slice(0, 700)}`);
      }
    }
    return null;
  }
  function groqCount(ms) { const st = use(); st.groqN = (st.groqN || 0) + 1; st.groqSec = (st.groqSec || 0) + ms / 1000; st.sec += ms / 1000; st.calls++; saveUsage(); }
  // VTR_CF: 오늘 쓴 소리 길이를 세고, 무료 양이 끝났다고 하면 길게 쉼
  let cfWait = 0;
  const cfSec = () => { const st = use(); if (st.cfDay !== utcDay()) { st.cfDay = utcDay(); st.cfSec = 0; } return st.cfSec || 0; };
  const cfFree = () => useCf() && Date.now() > cfWait && cfSec() < CF_DAY_SEC();
  async function cfTry(wav, lang, ms) {
    try {
      cfSec(); const st = use(); st.cfSec += ms / 1000; saveUsage();   // 실패해도 뉴런은 썼을 수 있어서 보내기 전에 셈
      const t = await sttCf(wav, lang);
      const s2 = use(); s2.sec += ms / 1000; s2.calls++; saveUsage(); return t;
    } catch (e) {
      cfWait = e.daily ? Math.min(Date.parse(utcDay()) + 86400e3, Date.now() + 3600e3) : Date.now() + 60e3;   // 다시 차는 때가 늦는다는 말이 있어서 1시간마다 한 번 물어봄
      console.log(`[vtr] Cloudflare 인식 실패 → ${Math.round((cfWait - Date.now()) / 1000)}초 쉼: ${e.message}`);
      return null;
    }
  }
  // 무료 인식기 차례로: Cloudflare → Groq. 다 막혔으면 null
  async function freeTry(wav, prompt, lang, ms, info) {
    if (cfFree()) { info.prov = 'cf'; const t = await cfTry(wav, lang, ms); if (t !== null) return t; }
    if (!useGroq() || !groqFree()) return null;
    info.prov = 'groq'; return groqTry(wav, prompt, lang, ms);
  }
  const canOpenAI = () => !!process.env.OPENAI_API_KEY && ((!useGroq() && !useCf()) || process.env.VTR_FALLBACK_OPENAI === '1') && usedYen() < BUDGET();
  let skipLogAt = 0;
  // 이번 말을 어디로 보낼지: 무료(Cloudflare → Groq) → (허용 시) OpenAI → 없으면 null(건너뜀)
  function pickProvider() {
    if (canSoniox() && Date.now() - sonioxFailAt > 60e3) return 'soniox';   // 실패하면 1분 동안은 Groq로
    if ((useGroq() && groqFree()) || cfFree()) return 'free';
    if (canOpenAI()) return 'openai';
    if (Date.now() - skipLogAt > 60e3) { skipLogAt = Date.now(); console.log('[vtr] 무료 한도(분당/하루) 걸림 → 이번 말은 건너뜀'); }
    return null;
  }
  async function sttAny(wav, prompt, lang, ms, info = {}) {   // info.prov: 실제로 쓴 인식기
    let prov = pickProvider(); if (!prov) return null;
    info.prov = prov;
    try {
      if (prov === 'free') {
        const t = await freeTry(wav, prompt, lang, ms, info); if (t !== null || !canOpenAI()) return t;
        info.prov = 'openai'; const o = await stt(wav, prompt, lang, 'openai'); charge(ms); return o;
      }
      const t = await stt(wav, prompt, lang, prov);
      prov === 'soniox' ? sonioxCharge(ms) : charge(ms);
      return t;
    } catch (e) {
      if (prov === 'soniox') {   // Soniox 실패 → 이번 말은 무료로
        console.error('[vtr] Soniox 실패 → 무료로:', e.message); sonioxFailAt = Date.now();
        return freeTry(wav, prompt, lang, ms, info);
      }
      throw e;
    }
  }
  // MC_VTR: 마크 서버(KurumaCore) 가까이 음성 통역 — 중계로 들어온 Opus 패킷 묶음 한 마디를 인식·번역해서 글만 돌려줌.
  // 인식·한도·헛소리 거르기는 디스코드 통역이랑 같은 걸 씀 (월 한도 VTR_BUDGET_YEN 도 같이 셈). 녹음·내용은 저장도 로그도 안 함.
  const mcRecent = [];   // 번역 문맥용 직전 말 3개 (메모리에만, 2분 지난 건 버림)
  client.mcVoice = async (packets, hint) => {
    const { ogg, ms, voicedMs } = toOgg(packets);
    const info = {}, bytes = packets.reduce((n, p) => n + p.length, 0);
    const no = (why) => { if (why !== 'limit') console.log(`[mc-vtr] 버림 ${why} · ${(voicedMs / 1000).toFixed(1)}초 · ${(bytes * 8 / Math.max(1, ms)).toFixed(0)}kbps · ${info.prov || '안 보냄'}`); return { text: null, why, prov: info.prov }; };   // MC_SHORT: 버린 이유도 돌려줌 (마크 쪽 상태 보기용, 내용은 안 남김)
    // VTR_SAVE: Groq 무료(하루 200번)밖에 없으면 0.6초 안 되는 소리는 안 보냄 (거의 「네」「아」라 받아도 버림)
    if (voicedMs < (canSoniox() || cfFree() ? 350 : MIN_MS)) return no('short');
    const t0 = Date.now();
    const isKoJa = (t) => /[가-힣ぁ-んァ-ヶ一-龠]/.test(t);
    let text = await sttAny(ogg, '', undefined, ms, info);
    if (text === null) return no('limit');
    // 다른 언어로 나오면 그 사람 언어로 고정해서 한 번 더. 아무것도 안 나온 건 Soniox 일 때만 (Groq 는 한도가 적어서 아낌)
    if (STOCK.test(text)) return no('filler');
    if (text ? !isKoJa(text) : info.prov === 'soniox') text = await sttAny(ogg, '', hint === 'ja' ? 'ja' : 'ko', ms, info).catch(() => '');
    if (!text) return no('empty');
    if (!isKoJa(text)) return no('lang');
    // 「네」「아」 같은 짧은 대답: Whisper(Groq)는 잡음을 이렇게 지어내서 버리지만, Soniox는 진짜 말이라 살림
    if (HALLU.test(text) || (info.prov !== 'soniox' && FILLER.test(text))) return no('filler');
    const target = targetOf(text); if (!target) return no('lang');
    const t1 = Date.now();
    while (mcRecent.length && (t1 - mcRecent[0].t > 120e3 || mcRecent.length > 3)) mcRecent.shift();
    tRules.setContext?.(text, mcRecent.map((x) => x.text).join('\n'));
    mcRecent.push({ t: t1, text });
    const tr = await tRules.noCompare(() => tRules.translate(text, target, process.env.VTR_GPT !== '1'));
    console.log(`[mc-vtr] ${(ms / 1000).toFixed(1)}초 음성 → ${info.prov} 인식 ${t1 - t0}ms, 번역 ${Date.now() - t1}ms`);
    return { text, target, tr: tr || '', prov: info.prov };
  };
  const creditLeft = () => Math.max(0, +(process.env.LLM_CREDIT_USD || 5) - (tRules.llmShared?.state?.().total || 0));

  async function handle(s, userId, packets, endAt) {
    const { ogg: wav, ms, voicedMs } = toOgg(packets);
    if (voicedMs < MIN_MS) { use().skipped++; return; }
    if (!useGroq() && !useCf() && !useSoniox() && usedYen() >= BUDGET()) {
      return endSession(s.guildId, `💸 이번 달 음성 통역 한도(${BUDGET()}엔)를 다 써서 멈춤\n-# 今月の音声通訳の上限に達したので停止します`);
    }
    const t0 = Date.now();
    let text;
    const prompt = '';   // VTR_NOPROMPT: 프롬프트(이름·직전 대화)를 주면 무음·잡음일 때 프롬프트를 그대로 읊어서 뺌
    try { text = await sttAny(wav, prompt, undefined, ms); } catch (e) { console.error('[vtr] 음성 인식 실패:', e.message); return; }
    if (text == null) return;
    const t1 = Date.now();
    // VTR_KOJA: 한국어·일본어만. 다른 언어로 나오면(짧은 말을 체코어·중국어 등으로 착각) 그 사람 언어로 고정해서 한 번 더
    const isKoJa = (t) => /[가-힣ぁ-んァ-ヶ]/.test(t);
    if (STOCK.test(text)) return;
    if (text && !isKoJa(text)) {
      const lang = langOf(s, userId);
      const again = await sttAny(wav, prompt, lang, ms).catch(() => '');
      console.log(`[vtr] 한국어·일본어 아님 → ${lang}로 다시 인식`);
      text = isKoJa(again || '') ? again : '';
    }
    if (!text || HALLU.test(text) || FILLER.test(text)) return;
    const ko = (text.match(/[가-힣]/g) || []).length, ja = (text.match(/[ぁ-んァ-ヶ]/g) || []).length;
    const ls = (s.langs ||= {})[userId] ||= { ko: 0, ja: 0 }; if (ko > ja) ls.ko++; else ls.ja++;
    if (/참가자\/参加者|직전 대화\/直前の会話|친구들의 디스코드 잡담/.test(text)) return;   // 예전 프롬프트 읊기 방지(혹시 남아 있으면)
    const ctx = (s.recent || []).slice(-3).join('\n');
    s.recent = [...(s.recent || []), text].slice(-4);
    tRules.setContext?.(text, ctx);   // 번역도 직전 발화를 문맥으로
    const target = targetOf(text);
    let tr = '';
    if (target) tr = await tRules.noCompare(() => tRules.translate(text, target, process.env.VTR_GPT !== '1'))   // VTR_DEEPL: 음성은 DeepL만 (GPT 예산 아낌, VTR_GPT=1이면 채팅처럼 GPT 먼저).catch((e) => { console.error('[vtr] 번역 실패:', e.message); return ''; });
    if (!sessions.has(s.guildId)) return;
    const name = s.guild.members.cache.get(userId)?.displayName || '?';
    await post(s, `🎙️ **${escapeMarkdown(name)}** ${escapeMarkdown(text)}` + (tr ? `\n-# ${escapeMarkdown(tr)}` : ''));
    const total = Date.now() - endAt;
    lat.push(total); if (lat.length > 50) lat.shift();
    console.log(`[vtr] ${(ms / 1000).toFixed(1)}초 음성 → 인식 ${t1 - t0}ms, 번역 ${Date.now() - t1}ms, 말 끝→자막 ${total}ms`);
  }

  function addUser(s, userId) {
    const cap = { packets: [], samples: 0, timer: null, stream: null, own: false, closes: [], gone: false };
    const flush = () => {
      clearTimeout(cap.timer); cap.timer = null;
      if (!cap.packets.length) return;
      const packets = cap.packets; cap.packets = []; cap.samples = 0;
      handle(s, userId, packets, Date.now() - SILENCE_MS).catch((e) => console.error('[vtr]', e.message));
    };
    cap.flush = flush;
    cap.onData = (packet) => {
      if (!packet?.length) return;
      cap.packets.push(Buffer.from(packet)); cap.samples += opusSamples(packet);
      clearTimeout(cap.timer);
      if (cap.samples >= MAX_MS * 48) flush();
      else cap.timer = setTimeout(flush, SILENCE_MS);
    };
    cap.onClose = () => {   // 패킷 해석 실패하면 라이브러리가 스트림을 닫음 → 다시 구독
      if (cap.gone || !sessions.has(s.guildId)) return;
      const now = Date.now(); cap.closes = cap.closes.filter((t) => now - t < 10000);
      // VTR_KEEP: 예전엔 10초에 5번 닫히면 그 사람을 빼버려서 통역이 조용히 끊겼음 → 포기하지 않고 쉬었다가 다시
      if (cap.closes.length >= 5) { console.error('[vtr] 음성 구독이 계속 닫힘 → 5초 뒤 다시'); cap.closes = []; return setTimeout(subscribe, 5000); }
      cap.closes.push(now); setTimeout(subscribe, 300);
    };
    const subscribe = () => {
      if (cap.gone || s.conn.state.status === VoiceConnectionStatus.Destroyed) return;
      if (cap.stream && !cap.stream.destroyed && s.conn.receiver.subscriptions.get(userId) === cap.stream) return;   // 이미 살아 있음
      const existing = s.conn.receiver.subscriptions.get(userId);   // 빙의가 이미 이 사람을 받고 있으면 같이 씀
      cap.own = !existing;
      cap.stream = existing || s.conn.receiver.subscribe(userId, { end: { behavior: EndBehaviorType.Manual } });
      cap.stream.on('data', cap.onData);
      cap.stream.on('error', () => {});
      cap.stream.once('close', cap.onClose);
    };
    cap.subscribe = subscribe;
    s.users.set(userId, cap);
    subscribe();
  }

  tts.hooks.onManualLeave = (gid) => { if (sessions.has(gid)) endSession(gid, '🔇 음성 통역 끝 / 音声通訳終了'); };

  // 말하기 시작했는데 구독 스트림이 죽어 있으면 다시 구독 (안전망)
  function watchSpeaking(s) {
    s.onSpeak = (id) => { const cap = s.users.get(id); if (cap && (!cap.stream || cap.stream.destroyed)) { console.log('[vtr] 죽은 구독 발견 → 다시 구독'); cap.subscribe(); } };
    s.conn.receiver.speaking.on('start', s.onSpeak);
  }

  // VTR_REVIVE: 음성 연결이 끊기면(디스코드 쪽 재연결·서버 이동 등) 통역을 조용히 끝내지 말고 다시 들어감
  async function revive(s) {
    const now = Date.now(); s.revives = (s.revives || []).filter((t) => now - t < 10 * 60e3);
    const vc = vcOf(s);
    const humans = [...(vc?.members.values() || [])].filter((x) => !x.user.bot).length;
    if (!humans || s.revives.length >= 3) return endSession(s.guildId, '⚠️ 음성 연결이 끊겨서 통역 끝 — 다시 `!통역` / 接続が切れたので通訳終了 — もう一度 `!通訳`');
    s.revives.push(now);
    console.log('[vtr] 음성 연결 끊김 → 다시 들어감');
    let conn;
    try { conn = await tts.ensureConnection(vc, { subscribe: false }); } catch (e) { return endSession(s.guildId, `⚠️ 음성 연결이 끊겨서 통역 끝 (${e.message}) — 다시 \`!통역\``); }
    if (conn.joinConfig.selfDeaf) { conn.rejoin({ channelId: vc.id, selfDeaf: false, selfMute: false }); await entersState(conn, VoiceConnectionStatus.Ready, 15000).catch(() => {}); }
    if (!sessions.has(s.guildId)) return;
    s.conn = conn; conn.on('stateChange', s.onState); watchSpeaking(s);
    for (const [id, cap] of s.users) { cap.stream = null; cap.closes = []; cap.subscribe(); }
  }

  function removeUser(s, userId) {
    const cap = s.users.get(userId);
    if (!cap) return;
    cap.gone = true; clearTimeout(cap.timer);
    if (cap.stream) {
      cap.stream.off('data', cap.onData); cap.stream.off('close', cap.onClose);
      if (cap.own) cap.stream.destroy();
    }
    s.users.delete(userId);
  }

  async function endSession(guildId, msg) {
    const s = sessions.get(guildId);
    if (!s) return;
    sessions.delete(guildId);
    for (const id of [...s.users.keys()]) removeUser(s, id);
    s.conn.off('stateChange', s.onState);
    if (s.onSpeak) s.conn.receiver.speaking.off('start', s.onSpeak);
    if (msg) await notice(s, msg);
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
    const s = { guildId: m.guild.id, guild: m.guild, channelId: vc.id, conn, users: new Map(), joinedByUs: !had, all: false, excluded: new Set(), outCh: out || null };
    s.onState = (_o, n) => {
      if (n.status !== VoiceConnectionStatus.Destroyed || sessions.get(s.guildId) !== s) return;
      s.conn.off('stateChange', s.onState); if (s.onSpeak) s.conn.receiver.speaking.off('start', s.onSpeak);
      setTimeout(() => sessions.get(s.guildId) === s && revive(s).catch((e) => console.error('[vtr] 다시 들어가기 실패:', e.message)), 1500);
    };
    conn.on('stateChange', s.onState);
    watchSpeaking(s);
    sessions.set(m.guild.id, s);
    await notice(s, [
      `🎙️ **음성 통역 시작 (시험판)** — 자막은 ${out ? `<#${out.id}>` : '여기'}에 올라오고 ${+(process.env.VTR_KEEP_HOURS || 5)}시간 뒤 지워짐. 녹음은 저장 안 함`,
      `-# 🎙️ 音声通訳スタート（テスト版）— 字幕は${out ? `<#${out.id}>` : 'ここ'}に流れて${+(process.env.VTR_KEEP_HOURS || 5)}時間後に消えます。録音は保存しません`,
    ].join('\n'));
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
        return m.reply({ allowedMentions: { parse: [] }, content: `🎙️ ${s ? `<#${s.channelId}>에서 통역 중 (${s.all ? '전원, ' : ''}${s.users.size}명)` : '통역 꺼짐'}\n이번 달 ${(st.sec / 60).toFixed(1)}분 · ${st.calls}번 · 약 ${usedYen().toFixed(0)}엔 / 한도 ${BUDGET()}엔 · 평균 지연 ${avg}초\n음성 인식: ${canSoniox() ? `Soniox 유료 (이번 달 ${((st.sonioxSec || 0) / 60).toFixed(0)}분)` : useSoniox() ? 'Soniox 한도 넘음 → Groq 무료' : useGroq() ? `Groq 무료 (오늘 ${st.groqDay === new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) ? st.groqN || 0 : 0}번 씀, 남은 횟수 ${groqModels().map((m) => (groqQuota[m] ? `${groqQuota[m].left}/${groqQuota[m].limit}` : `?/${GROQ_RPD}`)).join(' + ')}${useCf() ? ` · Cloudflare 무료 ${(cfSec() / 60).toFixed(0)}/${(CF_DAY_SEC() / 60).toFixed(0)}분` : ''}${process.env.VTR_FALLBACK_OPENAI === '1' ? ', 한도 넘으면 OpenAI' : ''})` : 'OpenAI 유료'} · OpenAI 남은 크레딧 약 $${creditLeft().toFixed(2)}` });
      }
      // 전원 모드에선 누구나 자기만 빼기/다시 넣기 가능
      if (s?.all && !ALL.includes(a) && !OFF.includes(a) && m.member?.voice?.channelId === s.channelId) {
        if (s.users.has(m.author.id)) { removeUser(s, m.author.id); s.excluded.add(m.author.id); return m.react('🔇').catch(() => {}); }
        s.excluded.delete(m.author.id); addUser(s, m.author.id); return m.react('🎙️').catch(() => {});
      }
      if (!allowed(m.author.id)) return m.reply('지금은 시험 중이라 チャ만 쓸 수 있음\n-# 今はテスト中なのでチャだけ使えます').catch(() => {});
      if (OFF.includes(a)) { await endSession(m.guild.id, '🔇 음성 통역 끝 / 音声通訳終了'); return m.react('👋').catch(() => {}); }
      if (!process.env.OPENAI_API_KEY) return m.reply('OPENAI_API_KEY 없음').catch(() => {});
      const vc = m.member?.voice?.channel;
      if (!vc) return m.react('❓').catch(() => {});
      if (s && s.channelId !== vc.id) return m.reply(`지금 <#${s.channelId}>에서 통역 중 / 今 <#${s.channelId}> で通訳中`).catch(() => {});
      const all = !ME.includes(a);   // VTR_DEFAULT_ALL: `!통역`만 쳐도 전원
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
      return;
    } catch (e) { console.error('[vtr] 명령 처리 실패:', e.message); }
  });

  // 전원 모드면 들어온 사람 목소리도 받기, 나간 사람은 안 받기
  client.on('voiceStateUpdate', (o, n) => {
    const s = sessions.get(o.guild.id);
    if (!s || o.channelId === n.channelId) return;
    const member = n.member || o.member;
    if (member?.user.bot) return;
    if (n.channelId === s.channelId) {
      if (s.all && !s.excluded.has(member.id) && !s.users.has(member.id)) addUser(s, member.id);
    }
    if (o.channelId !== s.channelId) return;
    if (!s.users.has(o.id)) return;
    removeUser(s, o.id);
    if (!s.users.size && !s.all) endSession(s.guildId, '🔇 켠 사람이 다 나가서 음성 통역 끝 / 全員抜けたので音声通訳終了');
  });
};
module.exports._test = { toOgg, opusSamples, targetOf, HALLU, FILLER };
