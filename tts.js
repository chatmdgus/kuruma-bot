const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const {
  joinVoiceChannel, getVoiceConnection, createAudioPlayer, createAudioResource,
  StreamType, AudioPlayerStatus, VoiceConnectionStatus, entersState, NoSubscriberBehavior,
} = require("@discordjs/voice");
const { MsEdgeTTS, OUTPUT_FORMAT } = require("msedge-tts");

// 언어별 음성 (Edge TTS, 무료)
const VOICES = {
  ko: "ko-KR-SunHiNeural",   // 남성: ko-KR-InJoonNeural
  ja: "ja-JP-NanamiNeural",  // 남성: ja-JP-KeitaNeural
  en: "en-US-JennyNeural",
};

function detectVoice(text) {
  const hangul = (text.match(/[\uAC00-\uD7AF]/g) || []).length;
  const ja = (text.match(/[\u3040-\u30FF\u4E00-\u9FFF]/g) || []).length;
  if (hangul === 0 && ja === 0) return "en";
  return hangul > ja ? "ko" : "ja";
}

function cleanTextOrig(text) {
  return text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/<a?:\w+:\d+>/g, "")
    .replace(/<@!?&?\d+>/g, "")
    .replace(/<#\d+>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

const states = new Map();
// MUSIC: music.js가 채우는 연결 고리 (노래와 음성 연결을 같이 씀)
const hooks = { busyIn: null, onIdle: null, onLeave: null, onManualLeave: null };
const isPlaying = (guildId) => !!states.get(guildId)?.playing;
function getState(guildId) {
  if (!states.has(guildId)) {
    const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
    const st = { player, queue: [], playing: false };
    player.on(AudioPlayerStatus.Idle, () => { st.playing = false; playNext(guildId); });
    player.on("error", (e) => { console.error("TTS 재생 오류:", e.message); st.playing = false; playNext(guildId); });
    states.set(guildId, st);
  }
  return states.get(guildId);
}

async function synth(text, voice) {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tts-"));
  let r;
  try { r = await tts.toFile(dir, text, { pitch: "+20Hz", rate: "+5%" }); }
  catch (e) { fs.rm(dir, { recursive: true, force: true }, () => {}); throw e; }   // TTS_SILENT: 실패하면 임시 폴더도 지움
  return typeof r === "string" ? r : r.audioFilePath;
}

function toOggOpus(inputFile) {
  const ff = spawn("ffmpeg", [
    "-loglevel", "error", "-i", inputFile,
    "-f", "ogg", "-c:a", "libopus", "-ar", "48000", "-ac", "2", "-b:a", "64k", "pipe:1",
  ]);
  ff.on("close", () => fs.rm(path.dirname(inputFile), { recursive: true, force: true }, () => {}));
  return ff.stdout;
}

async function playNext(guildId) {
  const st = states.get(guildId);
  if (!st || st.playing) return;
  if (st.queue.length === 0) { hooks.onIdle?.(guildId); return; }   // MUSIC: TTS 다 읽으면 노래 다시
  const item = st.queue.shift();
  st.playing = true;
  getVoiceConnection(guildId)?.subscribe(st.player);   // MUSIC: 읽는 동안 노래는 자동으로 멈춤
  try {
    const file = await synth(item.text, item.voice);
    const resource = createAudioResource(toOggOpus(file), { inputType: StreamType.OggOpus });
    st.player.play(resource);
  } catch (e) {
    console.error("TTS 합성 실패:", e.message);
    st.playing = false;
    playNext(guildId);
  }
}

async function ensureConnection(voiceChannel, opts = {}) {
  const guildId = voiceChannel.guild.id;
  let conn = getVoiceConnection(guildId);
  if (conn && conn.joinConfig.channelId !== voiceChannel.id) {
    // POSSESS_SAFE: 빙의(possess)가 이 연결로 누구 목소리를 받는 중이면 다른 채널로 끌고 가지 않음
    if (conn.receiver?.subscriptions?.size > 0) { const e = new Error('bot_busy_receiving'); e.code = 'bot_busy'; e.channelId = conn.joinConfig.channelId; throw e; }
    conn.destroy(); hooks.onLeave?.(guildId); conn = null;
  }
  if (!conn) {
    conn = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId,
      adapterCreator: voiceChannel.guild.voiceAdapterCreator,
      selfDeaf: true,
    });
    conn.on("stateChange", (o, n) => console.log(`[voice] ${o.status} -> ${n.status}`));
    conn.on("error", (e) => console.error("[voice] error:", e.message));
    try {
      await entersState(conn, VoiceConnectionStatus.Ready, 30000);
    } catch (e) {
      console.error("[voice] Ready 실패, 현재 상태:", conn.state.status);
      if (conn.state.status !== VoiceConnectionStatus.Destroyed) conn.destroy();
      states.delete(guildId);
      throw e;
    }
    // VOICE_RECONNECT: 끊겨도 바로 부수지 말고 5초 안에 다시 붙는지 봄 (디스코드 음성 서버 이동·잠깐 끊김은 저절로 다시 붙음)
    conn.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([entersState(conn, VoiceConnectionStatus.Signalling, 5000), entersState(conn, VoiceConnectionStatus.Connecting, 5000)]);
      } catch {
        try { conn.destroy(); } catch {} states.delete(guildId); hooks.onLeave?.(guildId);
      }
    });
  }
  if (opts.subscribe !== false) conn.subscribe(getState(guildId).player);
  return conn;
}

async function handleTtsMessage(message) {
  const vc = message.member?.voice?.channel;
  if (!vc) { await message.react("❓").catch(() => {}); return; }
  const busy = hooks.busyIn?.(message.guild.id);   // MUSIC: 다른 채널에서 노래 트는 중이면 안 끌려감
  if (busy && busy !== vc.id) { await message.react("🎵").catch(() => {}); return; }
  const text = cleanText(message.content || "");
  if (!text) return;
  try { await ensureConnection(vc); } catch (e) {
    if (e.code === 'bot_busy') { await message.react("👻").catch(() => {}); return; }   // POSSESS_SAFE: 다른 채널에서 빙의 중
    throw e;
  }
  if (/^[ㄱ-ㅎㅏ-ㅣ\s.,!?~…ー～〜。、！？]+$/.test(text)) return;   // TTS_SILENT: 자모·부호뿐이면 Edge TTS가 소리를 안 줌(No audio data received)
  const st = getState(message.guild.id);
  st.queue.push({ text, voice: VOICES[detectVoice(text)] });
  playNext(message.guild.id);
}

function leaveVoice(guildId) {
  hooks.onManualLeave?.(guildId);   // VTR_REVIVE: 일부러 나가는 거면(!나가·빈 채널) 음성 통역도 다시 들어가지 않게 끝냄
  const conn = getVoiceConnection(guildId);
  if (conn) conn.destroy();
  states.delete(guildId);
  hooks.onLeave?.(guildId);   // MUSIC
}

// 음성 채널에 사람이 없으면 자동 퇴장
function setupVoiceCleanup(client) {
  client.on("voiceStateUpdate", (oldState) => {
    const ch = oldState.channel;
    if (!ch) return;
    const conn = getVoiceConnection(oldState.guild.id);
    if (!conn || conn.joinConfig.channelId !== ch.id) return;
    const humans = ch.members.filter((m) => !m.user.bot).size;
    if (humans === 0) leaveVoice(oldState.guild.id);
  });
}

module.exports = { handleTtsMessage, leaveVoice, setupVoiceCleanup, ensureConnection, isPlaying, hooks };

// 단독 へ는 조사(e)가 아니라 감탄사(he)로 읽게
function fixReading(t) {
  if (typeof t !== 'string') return t;
  return t.replace(/(^|[^ぁ-んァ-ヶ一-龠々ーa-zA-Z0-9０-９ａ-ｚＡ-Ｚ])へ/g, '$1ヘ');
}
function cleanText(...args) { return fixReading(cleanTextOrig(...args)); }
