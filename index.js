require("dotenv").config();
// TR_GUILDS: 우리 서버(HOME_GUILD) 말고 다른 서버에선 번역만 (지정한 채널만). 다른 기능·이벤트는 우리 서버에서만 돌게 함
process.env.HOME_GUILD = process.env.HOME_GUILD || "1538865836322988135";
const fs = require("fs");
const { Client, GatewayIntentBits, Partials } = require("discord.js");
const tts = require("./tts");

// ===== 이름 사전 =====
const NAME_PAIRS = [
  ["주연", ["ジュヨン", "チュヨン"]],
  ["소연", ["ソヨン"]],
  ["언형", ["オンヒョン", "アンヒョン"]],
  ["햄찌", ["ハムチ", "ヘムチ", "ハムッチ", "ヘムジ", "HAMZZI"]],
  ["츈츈", ["チュンチュン", "Chunchun"]],
  ["닛타", ["ニッタ", "にった", "新田"]],
  ["유이", ["ユイ", "ゆい", "結衣"]],
  ["포치", ["ポチ", "ぽち"]],
  ["류아", ["リュア", "りゅあ"]],
  ["조랭", ["チョレン", "ジョレン", "チョレング"]],
  ["곰", ["コム"]],
  ["세나", ["セナ", "せな", "瀬名"]],
  ["서현", ["ソヒョン"]],
];
const NAME_MAP = {};
for (const [ko, jaList] of NAME_PAIRS) {
  NAME_MAP[ko] = jaList[0];
  for (const ja of jaList) NAME_MAP[ja] = ko;
}
const NAME_KEYS = Object.keys(NAME_MAP).sort((a, b) => b.length - a.length);

// ===== 게임 사전 =====
const GAME_DB = [
  { name: "발로란트", url: "https://playvalorant.com/ja-jp/", image: "",
    aliases: ["발로란트", "발로", "valorant", "valo", "ヴァロラント", "ヴァロ", "バロ"] },
  { name: "리그오브레전드", url: "https://www.leagueoflegends.com/ja-jp/", image: "",
    aliases: ["롤", "lol", "리그오브레전드", "리그", "ロル", "リーグオブレジェンド"] },
  { name: "오버워치2", url: "https://overwatch.blizzard.com/ja-jp/", image: "",
    aliases: ["오버워치", "옵치", "overwatch", "ow", "ow2", "オーバーウォッチ", "オバウォ"] },
  { name: "원신", url: "https://genshin.hoyoverse.com/ja/", image: "",
    aliases: ["원신", "genshin", "原神", "げんしん"] },
  { name: "포트나이트", url: "https://www.fortnite.com/?lang=ja", image: "",
    aliases: ["포트나이트", "포나", "fortnite", "フォートナイト", "フォトナ"] },
  { name: "마리오카트", url: "https://www.nintendo.com/jp/software/switch/mariokart/", image: "",
    aliases: ["마리오카트", "마카", "mariokart", "マリオカート", "マリカ", "マリカー"] },
  { name: "스플래툰3", url: "https://www.nintendo.com/jp/switch/av5ja/", image: "",
    aliases: ["스플래툰", "스플라", "splatoon", "スプラトゥーン", "スプラ"] },
  { name: "몬스터헌터", url: "https://store.steampowered.com/app/2246340/",
    image: "https://cdn.akamai.steamstatic.com/steam/apps/2246340/header.jpg",
    aliases: ["몬헌", "몬스터헌터", "monsterhunter", "mh", "モンハン", "モンスターハンター"] },
  { name: "R.E.P.O.", url: "https://store.steampowered.com/app/3241660/",
    image: "https://cdn.akamai.steamstatic.com/steam/apps/3241660/header.jpg",
    aliases: ["레포", "repo", "r.e.p.o.", "r.e.p.o", "レポ", "リポ"] },
  { name: "PEAK", url: "https://store.steampowered.com/app/3527290/",
    image: "https://cdn.akamai.steamstatic.com/steam/apps/3527290/header.jpg",
    aliases: ["피크", "peak", "ピーク"] },
  { name: "Dead by Daylight", url: "https://store.steampowered.com/app/381210/",
    image: "https://cdn.akamai.steamstatic.com/steam/apps/381210/header.jpg",
    aliases: ["데바데", "데드바이데이라이트", "dbd", "deadbydaylight", "デドバ", "デッドバイデイライト"] },
  { name: "PUBG", url: "https://store.steampowered.com/app/578080/",
    image: "https://cdn.akamai.steamstatic.com/steam/apps/578080/header.jpg",
    aliases: ["배그", "배틀그라운드", "pubg", "battlegrounds", "パブジー", "ぱぶじー"] },
  { name: "Apex Legends", url: "https://store.steampowered.com/app/1172470/",
    image: "https://cdn.akamai.steamstatic.com/steam/apps/1172470/header.jpg",
    aliases: ["에펙", "에이펙스", "apex", "apexlegends", "エーペックス", "エペ", "apex"] },
  { name: "VRChat", url: "https://store.steampowered.com/app/438100/",
    image: "https://cdn.akamai.steamstatic.com/steam/apps/438100/header.jpg",
    aliases: ["vrchat", "vrc", "브챗", "브이알챗", "ブイチャ", "VRチャット"] },
];

function findGame(title) {
  const t = title.toLowerCase();
  for (const g of GAME_DB) {
    if (g.aliases.some((a) => a.toLowerCase() === t)) return g;
  }
  return null;
}

// ===== 밈/반응 사전 =====
const REACTION_MAP = {
  "응가": "💩",
  "うんち": "💩",
  "굿나잇": "잘 자~ おやすみ~ 🌙",
  "おやすみ": "잘 자~ おやすみ~ 🌙",
};

// ===== 데이터 저장 =====
const DATA_FILE = "./data.json";
let db = { reminders: [], parties: [] };
try { db = { reminders: [], parties: [], ...JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) }; } catch {}
function saveDb() { fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); }

const TRANSLATE_CHANNELS = (process.env.TRANSLATE_CHANNELS || "")
  .split(",").map((s) => s.trim()).filter(Boolean);

// TTS 채널 (텍스트를 음성 채널에서 읽어줌)
const TTS_CHANNELS = (process.env.TTS_CHANNELS || "")
  .split(",").map((s) => s.trim()).filter(Boolean);

// 명령어 원문을 지울 채널 (봇 명령어 전용 채널)
const CLEAN_COMMAND_CHANNELS = (process.env.CLEAN_COMMAND_CHANNELS || "")
  .split(",").map((s) => s.trim()).filter(Boolean);

// BOOTH 링크 전용 채널 (booth.pm 링크 없는 메시지 자동 삭제)
const BOOTH_ONLY_CHANNELS = (process.env.BOOTH_ONLY_CHANNELS || "")
  .split(",").map((s) => s.trim()).filter(Boolean);

// 영상 전용 채널 (영상 첨부/클립 링크 없는 메시지 자동 삭제)
const CLIP_ONLY_CHANNELS = (process.env.CLIP_ONLY_CHANNELS || "")
  .split(",").map((s) => s.trim()).filter(Boolean);


const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers, // WELCOME: 입장 소개
    GatewayIntentBits.GuildModeration, // LOG_MOVE: 차단 로그
    ...(process.env.PRESENCE_INTENT === '1' ? [GatewayIntentBits.GuildPresences] : []), // VOICE_STATUS: 포털에서 Presence Intent 켠 뒤 .env에 PRESENCE_INTENT=1 (안 켜고 넣으면 로그인 실패)
  ],
  partials: [Partials.Message, Partials.Reaction],
});
client.setMaxListeners(40); // WARNFIX: 모듈별 messageCreate 리스너가 17개 이상 (여유 있게)
process.on('unhandledRejection', (e) => console.error('[unhandled]', e?.message || e));   // CRASH_GUARD: 놓친 Promise 오류로 봇 전체가 재시작되지 않게

// ===== 번역 =====
function detectTargetLang(text) {
  const hangulCount = (text.match(/[\uAC00-\uD7AF\u1100-\u11FF]/g) || []).length;
  const kanaCount = (text.match(/[\u3040-\u30FF]/g) || []).length;
  const kanjiCount = (text.match(/[\u4E00-\u9FFF]/g) || []).length;
  if (hangulCount === 0 && kanaCount === 0 && kanjiCount === 0) return null;
  if (hangulCount > kanaCount + kanjiCount) return "JA";
  return "KO";
}

function protectNames(text, targetLang) {
  let out = text;
  const isHangul = (s) => /[\uAC00-\uD7AF]/.test(s);
  for (const key of NAME_KEYS) {
    const to = NAME_MAP[key];
    if (targetLang === "KO" && !isHangul(to)) continue;
    if (targetLang === "JA" && isHangul(to)) continue;
    out = out.split(key).join(`<x>${to}</x>`);
  }
  return out;
}

const tRules = require('./translate-rules');
async function translate(text, target, ...rest) {
  try { return await tRules.translate(text, target); } catch (e) { console.error('[tr] 재시도:', e.message); }
  try { return await tRules.translate(text, target); }
  catch (e) {
    console.error('[tr] 폴백:', e.message);
    const r = await translateLegacy(text, target, ...rest);
    return tRules.postFix ? tRules.postFix(r, target, text) : r;
  }
}
async function translateLegacy(text, targetLang) {
  const res = await fetch("https://api-free.deepl.com/v2/translate", {
    method: "POST",
    headers: {
      Authorization: `DeepL-Auth-Key ${process.env.DEEPL_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text: [protectNames(text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), targetLang)],
      target_lang: targetLang,
      tag_handling: "xml",
      ignore_tags: ["x"],
    }),
  });
  if (!res.ok) throw new Error(`DeepL ${res.status}: ${await res.text()}`);
  return (await res.json()).translations[0].text.replace(/<\/?x>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

// ===== 웹훅 =====
const webhookCache = new Map();
async function getWebhook(channel) {
  if (channel.isThread?.()) channel = channel.parent;   // TR_THREAD: 스레드는 웹훅이 없어서 부모 채널 웹훅 + threadId 로 보냄
  if (!channel) throw new Error('webhook channel 없음');
  if (webhookCache.has(channel.id)) return webhookCache.get(channel.id);
  const hooks = await channel.fetchWebhooks();
  let hook = hooks.find((h) => h.owner?.id === client.user.id);
  if (!hook) hook = await channel.createWebhook({ name: "translator" });
  webhookCache.set(channel.id, hook);
  return hook;
}

// ===== 시간 유틸 (JST) =====
const JST_OFFSET = 9 * 60 * 60 * 1000;
const DAY_LABEL = ["일/日", "월/月", "화/火", "수/水", "목/木", "금/金", "토/土"];
function nowJst() { return new Date(Date.now() + JST_OFFSET); }

function parseRemindTime(str) {
  const rel = str.match(/^(\d+)(m|h|d)$/i);
  if (rel) {
    const mult = { m: 60000, h: 3600000, d: 86400000 }[rel[2].toLowerCase()];
    return Date.now() + parseInt(rel[1]) * mult;
  }
  const abs = str.match(/^(\d{1,2}):(\d{2})$/);
  if (abs) {
    const t = nowJst();
    t.setUTCHours(parseInt(abs[1]), parseInt(abs[2]), 0, 0);
    let ts = t.getTime() - JST_OFFSET;
    if (ts <= Date.now()) ts += 86400000;
    return ts;
  }
  return null;
}

function relativeDate(word) {
  const map = {
    "오늘": 0, "今日": 0, "きょう": 0,
    "내일": 1, "明日": 1, "あした": 1, "あす": 1,
    "모레": 2, "明後日": 2, "あさって": 2,
    "글피": 3, "明々後日": 3, "明明後日": 3,
  };
  let offset = null;
  if (word in map) offset = map[word];
  else {
    const m = word.match(/^(\d{1,2})(일후|일뒤|日後)$/);
    if (m) offset = parseInt(m[1]);
  }
  if (offset === null || offset > 30) return null;
  const t = new Date(Date.now() + JST_OFFSET + offset * 86400000);
  return `${t.getUTCMonth() + 1}/${t.getUTCDate()}`;
}

function partyTimestamp(dateStr, timeStr) {
  const n = nowJst();
  let [mo, d] = dateStr ? dateStr.split("/").map(Number) : [n.getUTCMonth() + 1, n.getUTCDate()];
  let [h, mi] = timeStr ? timeStr.split(":").map(Number) : [23, 59];
  const t = new Date(Date.UTC(n.getUTCFullYear(), mo - 1, d, h, mi, 0));
  let ts = t.getTime() - JST_OFFSET;
  if (ts <= Date.now()) {
    if (!dateStr) ts += 86400000;
    else ts = Date.UTC(n.getUTCFullYear() + 1, mo - 1, d, h, mi, 0) - JST_OFFSET;
  }
  return ts;
}

function fmtPartyDay(ts) {   // PARTY_RANGE
  const t = new Date(ts + JST_OFFSET);
  return `${t.getUTCMonth() + 1}/${t.getUTCDate()}(${DAY_LABEL[t.getUTCDay()]})`;
}
function fmtPartyWhen(p) {
  const hm = (ts) => { const t = new Date(ts + JST_OFFSET); return `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`; };
  const start = fmtPartyDay(p.at) + (p.noTime ? '' : ' ' + hm(p.at));
  if (p.openEnd) return `${start}부터 / から` + (p.noTime ? '' : ' (JST)');
  if (p.until && dayStartOf(p.until) > dayStartOf(p.at)) return `${start} ~ ${fmtPartyDay(p.until)}` + (p.noTime ? '' : ' (JST)');
  if (p.noTime) return `${start} 시간 미정 / 時間未定`;
  return `${start} (JST)`;
}
function fmtPartyDate(ts) {
  const t = new Date(ts + JST_OFFSET);
  const day = DAY_LABEL[t.getUTCDay()];
  return `${t.getUTCMonth() + 1}/${t.getUTCDate()}(${day}) ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
}

// ===== 리마인더 =====
function scheduleReminder(r) {
  const delay = r.at - Date.now();
  if (delay < 0) return fireReminder(r);
  setTimeout(() => fireReminder(r), Math.min(delay, 2147483647));
}

async function fireReminder(r) {
  if (!db.reminders.find((x) => x.id === r.id)) return;
  try {
    const ch = await client.channels.fetch(r.channelId);
    const who = [`<@${r.userId}>`, ...(r.mentions || [])].join(" ");
    await ch.send(`⏰ ${who} ${r.text}`);
  } catch (e) { console.error("리마인더 발송 실패:", e.message); }
  db.reminders = db.reminders.filter((x) => x.id !== r.id);
  saveDb();
}

// ===== 파티 =====
const PARTY_NOTIFY_BEFORE = 10 * 60 * 1000; // 10분 전 알림

// ───────── PARTY_FORUM: .env PARTY_FORUM(포럼 채널 ID)이 있으면 모집글을 포럼 포스트로 올림 ─────────
//   봇이 만든 포스트: 첫 글이 모집 카드(✅/❌). 사람이 직접 만든 포스트: 봇이 제목·본문을 읽고 포스트 안에 모집 카드를 닮
//   태그(있으면): 모집중 → 마감/취소 로 자동 변경, 끝나면 포스트 보관(archive). 봇에 '스레드 관리' 권한 필요
const PARTY_FORUM = () => (process.env.PARTY_FORUM || '').trim();
const TAG_RE = { open: /모집\s*중|募集中/, closed: /마감|완료|終了|締切/, cancel: /취소|キャンセル|中止/ };
const forumTag = (forum, re) => forum?.availableTags?.find((t) => re.test(t.name))?.id || null;
async function partyForum() {
  const id = PARTY_FORUM(); if (!id) return null;
  const f = await client.channels.fetch(id).catch(() => null);
  return typeof f?.threads?.create === 'function' && Array.isArray(f.availableTags) ? f : null;
}
async function partyThreadState(p, kind) {   // kind: open | closed | cancel
  if (!p?.forum) return;
  try {
    const th = await client.channels.fetch(p.channelId).catch(() => null);
    if (!th?.isThread?.()) return;
    const all = Object.values(TAG_RE).map((re) => forumTag(th.parent, re)).filter(Boolean);
    const tag = forumTag(th.parent, TAG_RE[kind]) || (kind === 'cancel' ? forumTag(th.parent, TAG_RE.closed) : null);
    // PARTY_CANCEL2: 봇이 만든 포스트를 ❌로 취소하면 포스트째 지움 (목록이 깔끔하게)
    if (kind === 'cancel' && th.ownerId === client.user.id) {
      await th.delete('모집 취소').then(() => console.log('[party] 취소된 포스트 삭제'), (e) => console.error('[party] 포스트 삭제 실패', e.message));
      return;
    }
    if (tag) await th.setAppliedTags([...(th.appliedTags || []).filter((t) => !all.includes(t)), tag].slice(0, 5)).catch((e) => console.error('[party] 태그 실패', e.message));
    // 태그가 없어도 목록에서 바로 보이게 제목 앞에 표시
    const mark = { closed: '⏹️ ', cancel: '❌ ' }[kind];
    if (mark && !th.name.startsWith(mark)) await th.setName((mark + th.name).slice(0, 100)).catch((e) => console.error('[party] 제목 표시 실패 (스레드 관리 권한)', e.message));
    if (kind === 'cancel') await th.setLocked(true).catch(() => {});
    if (kind !== 'open') await th.setArchived(true).catch((e) => console.error('[party] 보관 실패', e.message));
  } catch (e) { console.error('[party] 포럼 상태 실패', e.message); }
}

const PARTY_DAY_NOTICE_HOUR = 10;   // PARTY_RANGE: 시간 미정 모집은 첫날 아침 10시(JST)에 알림
const dayStartOf = (ts) => Math.floor((ts + JST_OFFSET) / 86400e3) * 86400e3 - JST_OFFSET;
const partySchedVer = new Map();   // PARTY_EDIT: 다시 예약하면 예전 타이머는 무시
function scheduleParty(p) {
  if (!p.at) return;
  const v = (partySchedVer.get(p.id) || 0) + 1; partySchedVer.set(p.id, v);
  const later = (fn, at) => setTimeout(() => { if (partySchedVer.get(p.id) === v) fn(); }, Math.max(0, Math.min(at - Date.now(), 2147483647)));
  if (!p.notified) {
    let at = p.noTime ? dayStartOf(p.at) + PARTY_DAY_NOTICE_HOUR * 3600e3 : p.at - PARTY_NOTIFY_BEFORE;
    if (p.noTime && at < (p.created || 0)) { p.notified = true; saveDb(); }   // 알림 시각 지나서 만든 건 알림 생략
    else later(() => fireParty(p.id), at);
  }
  if (p.until) later(() => endParty(p.id), p.until);
}
async function endParty(id) {
  const p = db.parties.find((x) => x.id === id);
  if (!p || Date.now() < p.until - 1000) return;
  p.closed = true; await updatePartyPost(p);   // PARTY_CLOSED: 끝난 모집글에 '모집 마감' 표시
  db.parties = db.parties.filter((x) => x.id !== id); saveDb();
  partyThreadState(p, 'closed');   // PARTY_FORUM
}

async function fireParty(partyId) {
  const p = db.parties.find((x) => x.id === partyId);
  if (!p || p.fired || p.notified) return;
  const keep = p.until && p.until > Date.now() + 60e3;   // 기간 모집은 알림 뒤에도 마지막 날까지 참가 가능
  if (keep) p.notified = true; else p.fired = true;
  saveDb();
  try {
    const ch = await client.channels.fetch(p.channelId);
    const who = [...p.members.map((id) => `<@${id}>`), ...(p.guests || [])].join(" ");
    const title = String(p.title).split('\u3164').join(' ');
    if (p.noTime) await ch.send(`🎮 ${who} 오늘 **${title}** 하는 날! / 今日は**${title}**の日！`);
    else await ch.send(`🎮 ${who} **${title}** 10분 전이에요! / 10分前です！`);
  } catch (e) { console.error("파티 알림 실패:", e.message); }
  if (!keep) { p.closed = true; await updatePartyPost(p); db.parties = db.parties.filter((x) => x.id !== partyId); saveDb(); partyThreadState(p, 'closed'); }
}

function partyLines(p, names) {
  const lines = [`🎮 **${String(p.title).split('\u3164').join(' ')}**`];   // PARTY_FILL_SHOW: 여러 단어 제목은 ㅤ(\u3164)로 묶여 있어서 화면엔 띄어쓰기로
  if (p.at) lines.push(`📅 ${fmtPartyWhen(p)}`);
  lines.push(`👥 ${names.join(", ")}${p.cap ? ` (${names.length}/${p.cap})` : ` (${names.length}名)`}`);
  if (p.desc) {
    lines.push(`📝 ${p.desc}`);
    if (p.descTr) lines.push(`-# ${p.descTr}`);
  }
  if (p.game) lines.push(`🔗 ${p.game.url}`);   // PARTY_NO_IMG_URL: 스팀 링크 미리보기에 큰 이미지가 이미 나와서, 이미지 주소 줄(글자+이미지 두 번)은 뺌
  if (p.urls && p.urls.length) lines.push(p.urls.map((u) => `🔗 ${u}`).join("\n"));
  lines.push(`✅ 참가 / 参加！`);
  if (p.closed) lines.push('-# ⏹️ 모집 마감 / 募集終了');
  else lines.push('-# ✏️ 수정·사용법은 `!명령어` ｜ 使い方は `!コマンド`');   // PARTY_TIP: 자세한 건 도움말로
  return lines.join("\n");
}

async function updatePartyPost(p) {
  try {
    const ch = await client.channels.fetch(p.channelId);
    if (ch.isThread?.() && ch.archived) await ch.setArchived(false).catch(() => {});   // PARTY_FORUM: 보관된 포스트는 고치기 전에 꺼냄
    const post = await ch.messages.fetch(p.id);
    const names = [];
    for (const id of p.members) {
      const m = await post.guild.members.fetch(id).catch(() => null);
      names.push(m?.displayName || "?");
    }
    if (p.guests) names.push(...p.guests.map((g) => `${g}*`));
    await post.edit({ content: `@everyone\n` + partyLines(p, names), allowedMentions: { parse: [] } });
    const totalNow = p.members.length + (p.guests?.length || 0);
    if (p.cap && totalNow >= p.cap && !p.at) await fireParty(p.id);
  } catch (e) { console.error("파티 갱신 실패:", e.message); }
}

// ===== 명령어 =====
async function handleCommand(message) {
  const [cmd, ...args] = message.content.trim().split(/\s+/);

  if (["!remind", "!리마인드", "!リマインド"].includes(cmd)) {
    const at = parseRemindTime(args[0] || "");
    const text = args.slice(1).join(" ");
    if (!at || !text) {
      return message.reply("사용법: `!remind 30m 라면` / `!remind 21:00 게임` (시각은 JST, @멘션 포함 가능)");
    }
    const extraMentions = [
      ...message.mentions.users.map((u) => `<@${u.id}>`),
      ...message.mentions.roles.map((ro) => `<@&${ro.id}>`),
      ...(message.mentions.everyone ? ["@everyone"] : []),
    ];
    const r = { id: Date.now() + Math.random(), userId: message.author.id, channelId: message.channel.id, at, text, mentions: extraMentions };
    db.reminders.push(r); saveDb(); scheduleReminder(r);
    const when = new Date(at + JST_OFFSET).toISOString().slice(5, 16).replace("T", " ");
    return message.reply(`⏰ 등록 완료! ${when} (JST)`);
  }

  // !파티 [0823|8/23] [2100|21:00] 제목 [인원] [내용...]
  if (["!파티", "!募集", "!party"].includes(cmd)) {
    let dateStr = null, timeStr = null, cap = 0, title = null, endStr = null, openEnd = false;
    const descParts = [];
    for (const a of args) {
      if (/^<@!?\d+>$/.test(a)) continue;
      const rgm = (!title && !dateStr) ? a.match(/^(\d{1,2}\/\d{1,2})~(\d{1,2}\/\d{1,2})?$/) : null;   // PARTY_RANGE
      if (rgm) { dateStr = rgm[1]; endStr = rgm[2] || null; openEnd = !rgm[2]; continue; }
      const rel = (!title && !dateStr) ? relativeDate(a) : null;
      if (rel) { dateStr = rel; continue; }
      if (!title && !dateStr && /^\d{1,2}\/\d{1,2}$/.test(a)) dateStr = a;
      else if (!title && !dateStr && /^\d{4}$/.test(a) && !timeStr) {
        const mo = parseInt(a.slice(0, 2)), d = parseInt(a.slice(2));
        if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) dateStr = `${mo}/${d}`;
        else if (mo <= 23 && parseInt(a.slice(2)) <= 59) timeStr = `${a.slice(0, 2)}:${a.slice(2)}`;
      }
      else if (!title && !timeStr && /^\d{1,2}:\d{2}$/.test(a)) timeStr = a;
      else if (!title && !timeStr && /^\d{4}$/.test(a)) {
        const h = parseInt(a.slice(0, 2)), mi = parseInt(a.slice(2));
        if (h <= 23 && mi <= 59) timeStr = `${h}:${String(mi).padStart(2, "0")}`;
      }
      else if (title && !cap && /^\d{1,2}$/.test(a)) cap = parseInt(a);
      else if (!title) title = a;
      else descParts.push(a);
    }
    if (!title) {
      return message.reply("사용법: `!파티 0823 2100 발로란트 5 같이 랭크 돌려요` (날짜·시간·인원·내용 생략 가능, 제목은 한 단어)");
    }
    let desc = descParts.join(" ");
    const urls = desc.match(/https?:\/\/\S+/g) || [];
    for (const u of urls) desc = desc.replace(u, "").trim();
    desc = desc.replace(/\s{2,}/g, " ");
    let descTr = "";
    if (desc) {
      const t = detectTargetLang(desc);
      if (t) descTr = await translate(desc, t).catch(() => "");
    }
    const at = (dateStr || timeStr) ? partyTimestamp(dateStr, timeStr) : null;
    // PARTY_RANGE: 시간 없이 날짜만 → '시간 미정', 기간이면 마지막 날 23:59까지 모집 유지
    const noTime = !!dateStr && !timeStr;
    let until = null;
    if (at && endStr) { until = partyTimestamp(endStr, '23:59'); if (until < at) until = null; }
    if (at && openEnd) until = Math.floor((at + JST_OFFSET) / 86400e3) * 86400e3 - JST_OFFSET + 6 * 86400e3 + (23 * 60 + 59) * 60e3;
    if (at && noTime && !until) until = at;   // 그날 하루 동안 모집

    const preMembers = [message.author.id];
    for (const u of message.mentions.users.values()) {
      if (!u.bot && !preMembers.includes(u.id)) preMembers.push(u.id);
    }
    const p = {
      id: null, channelId: message.channel.id, title, cap, desc, descTr, urls, game: findGame(title),
      at, hostId: message.author.id, members: preMembers, guests: [], fired: false,
      noTime, until, openEnd, created: Date.now(),
    };
    const preNames = [];
    for (const id of preMembers) {
      const m = await message.guild.members.fetch(id).catch(() => null);
      preNames.push(m?.displayName || "?");
    }
    const card = { content: `@everyone\n` + partyLines(p, preNames), allowedMentions: { parse: ["everyone"] } };
    const forum = !message._partyThread && await partyForum();
    let post;
    if (forum) {   // PARTY_FORUM: 봇이 포럼에 새 포스트를 만들고, 첫 글이 모집 카드
      const name = (String(title).split("\u3164").join(" ") + (at ? ` · ${fmtPartyWhen(p)}` : "")).slice(0, 100);
      const tag = forumTag(forum, TAG_RE.open);
      const th = await forum.threads.create({ name, message: card, ...(tag ? { appliedTags: [tag] } : {}) });
      post = await th.fetchStarterMessage();
      p.channelId = th.id; p.forum = true;
    } else {
      post = await message.channel.send(card);
      if (message._partyThread) p.forum = true;   // 사람이 만든 포스트 안에 카드
    }
    await post.react("✅");
    await post.react("❌");
    await message.delete().catch(() => {});
    p.id = post.id;
    db.parties.push(p); saveDb();
    if (at) scheduleParty(p);
    if (message._partyThread) partyThreadState(p, 'open');
    if (forum && !message._fromAsk) {   // 다른 채널에서 !파티 → 어디 올라갔는지 잠깐 알려줌
      message.channel.send({ content: `📌 모집글 올림 / 募集を作成 → ${post.url}`, allowedMentions: { parse: [] } })
        .then((n) => setTimeout(() => n.delete().catch(() => {}), 60e3)).catch(() => {});
    }
    // PARTY_NOTICE: 자유채팅에 새 모집 공지 한 번 (알림 없이, 모집글 링크)
    try {
      const freeId = process.env.FUN_CHANNEL || "1538870664688173066";
      if (freeId !== message.channel.id) {
        const fc = await client.channels.fetch(freeId).catch(() => null);
        const t = String(title).split("\u3164").join(" ");
        const when = at ? ` · 📅 ${fmtPartyWhen(p)}` : "";
        const n = await fc?.send({
          content: `📢 새 모집 **${t}**${when} → ${post.url}\n-# 📢 新しい募集 **${t}** — ✅で参加！`,
          allowedMentions: { parse: [] },
        });
        if (n) { p.noticeId = n.id; p.noticeCh = freeId; saveDb(); }
      }
    } catch (e) { console.error("[party] 자유채팅 공지 실패", e.message); }
    return;
  }

  // !수정 — 작성자가 자기 모집글 고치기 (답장하거나, 그 채널의 내 최신 모집글)   PARTY_EDIT
  //   !수정 새 설명 / !수정 제목 X / !수정 인원 16 / !수정 날짜 토요일부터 월요일까지 / !수정 시간 21:00 (또는 '밤 9시', '미정')
  if (["!수정", "!編集", "!edit"].includes(cmd)) {
    let p = null;
    if (message.reference?.messageId) p = db.parties.find((x) => x.id === message.reference.messageId);
    if (!p) p = [...db.parties].reverse().find((x) => x.channelId === message.channel.id && x.hostId === message.author.id);
    const R = (t) => message.reply({ content: t, allowedMentions: { repliedUser: false } }).catch(() => {});
    if (!p) return R("고칠 모집글이 없음 (모집글에 답장하면서 쳐도 됨)\n-# 編集する募集がありません");
    if (p.hostId !== message.author.id && message.guild?.ownerId !== message.author.id) return R("❌ 작성자만 고칠 수 있음 / 作成者のみ編集できます");
    const rest = args.join(" ").trim();
    const km = rest.match(/^(제목|タイトル|인원|정원|人数|날짜|일정|日付|日程|시간|時間)\s+([\s\S]+)$/);
    const key = km ? km[1] : "내용", val = (km ? km[2] : rest).trim();
    if (!val) return R("사용법: `!수정 새 설명` · `!수정 제목 팰월드` · `!수정 인원 16` · `!수정 날짜 토요일부터 월요일까지` · `!수정 시간 21:00`");
    const parseTime = (t) => {
      if (/^(미정|未定|없음|なし)$/.test(t)) return "none";
      let m = t.match(/(\d{1,2}):(\d{2})/);
      if (m) return +m[1] <= 23 && +m[2] <= 59 ? `${+m[1]}:${m[2]}` : null;
      m = t.match(/(오전|오후|아침|저녁|밤|낮|새벽|午前|午後|朝|夜|深夜)?\s*(\d{1,2})\s*(?:시|時)\s*(반|半|(\d{1,2})\s*(?:분|分))?/);
      if (!m) return null;
      let h = +m[2]; const mi = m[3] === "반" || m[3] === "半" ? 30 : +(m[4] || 0);
      if (/오전|아침|새벽|午前|朝|深夜/.test(m[1] || "")) { if (h === 12) h = 0; } else if (h >= 1 && h <= 11) h += 12;
      return h <= 23 && mi <= 59 ? `${h}:${String(mi).padStart(2, "0")}` : null;
    };
    const hmOf = (ts) => { const t = new Date(ts + JST_OFFSET); return `${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2, "0")}`; };
    const mdOf = (ts) => { const t = new Date(ts + JST_OFFSET); return `${t.getUTCMonth() + 1}/${t.getUTCDate()}`; };
    const setWhen = (startMD, endMD, open, time) => {   // !파티 와 같은 규칙으로 다시 계산
      p.at = partyTimestamp(startMD, time || null);
      p.noTime = !time; p.openEnd = !!open; p.until = null;
      if (endMD) { const u = partyTimestamp(endMD, "23:59"); if (u >= p.at) p.until = u; }
      if (open) p.until = dayStartOf(p.at) + 6 * 86400e3 + (23 * 60 + 59) * 60e3;
      if (p.noTime && !p.until) p.until = p.at;
      p.notified = false; p.fired = false; p.created = Date.now();
    };
    if (/^(제목|タイトル)$/.test(key)) { p.title = val.replace(/^["“”「『]|["“”」』]$/g, ""); p.game = findGame(p.title) || null; }
    else if (/^(인원|정원|人数)$/.test(key)) {
      const n = parseInt(val.replace(/[^\d]/g, ""), 10);
      if (!(n >= 0 && n <= 99)) return R("인원은 숫자로 (0 = 제한 없음)");
      p.cap = n;
    } else if (/^(날짜|일정|日付|日程)$/.test(key)) {
      const rg = nlRange(val);
      let start = null, end = null, open = false;
      if (rg) { start = nlMD(rg.start); end = rg.end && rg.end > rg.start ? nlMD(rg.end) : null; open = !!rg.open; }
      else {
        const m = val.match(new RegExp(NL_DAY_STRICT)); const d = m && nlDayToDate(m[0]);
        if (d) start = nlMD(d);
      }
      if (!start) return R("날짜를 못 읽었음. 예: `!수정 날짜 10/24`, `!수정 날짜 토요일부터 월요일까지`, `!수정 날짜 이번 주말`");
      const t = parseTime(val);
      setWhen(start, end, open, t && t !== "none" ? t : (p.at && !p.noTime && t !== "none" ? hmOf(p.at) : null));
      scheduleParty(p);
    } else if (/^(시간|時間)$/.test(key)) {
      const t = parseTime(val);
      if (!t) return R("시간을 못 읽었음. 예: `!수정 시간 21:00`, `!수정 시간 밤 9시`, `!수정 시간 미정`");
      const start = p.at ? mdOf(p.at) : mdOf(Date.now());
      const end = p.until && !p.openEnd && dayStartOf(p.until) > dayStartOf(p.at || Date.now()) ? mdOf(p.until) : null;
      setWhen(start, end, p.openEnd, t === "none" ? null : t);
      scheduleParty(p);
    } else {
      let desc = val;
      const urls = desc.match(/https?:\/\/\S+/g) || [];
      for (const u of urls) desc = desc.replace(u, "").trim();
      p.desc = desc.replace(/\s{2,}/g, " "); p.urls = urls.length ? urls : p.urls;
      p.descTr = "";
      if (p.desc) { const t = detectTargetLang(p.desc); if (t) p.descTr = await translate(p.desc, t).catch(() => ""); }
    }
    saveDb();
    await updatePartyPost(p);
    await message.delete().catch(() => {});
    return;
  }

  // !추가 이름 — 최신(또는 답장한) 모집글에 게스트 추가
  if (["!추가", "!追加", "!add"].includes(cmd)) {
    const name = args.join(" ").trim();
    if (!name) return message.reply("사용법: `!추가 이름` (모집글에 답장하면 그 파티에 추가)");
    let p = null;
    if (message.reference?.messageId) p = db.parties.find((x) => x.id === message.reference.messageId);
    if (!p) {
      const list = db.parties.filter((x) => x.channelId === message.channel.id && !x.fired);
      p = list[list.length - 1];
    }
    if (!p) return message.reply("진행 중인 모집이 없어요 / 進行中の募集がありません");
    p.guests = p.guests || [];
    const total = p.members.length + p.guests.length;
    if (p.cap && total >= p.cap) return message.reply("정원이 가득 찼어요 / 満員です");
    if (p.guests.includes(name)) return message.reply("이미 추가된 이름이에요");
    p.guests.push(name); saveDb();
    await updatePartyPost(p);
    return message.reply(`✅ **${name}** 추가! / 追加しました`);
  }

  // !제거 이름 — 게스트 제거
  if (["!제거", "!削除", "!remove"].includes(cmd)) {
    const name = args.join(" ").trim();
    let p = null;
    if (message.reference?.messageId) p = db.parties.find((x) => x.id === message.reference.messageId);
    if (!p) {
      const list = db.parties.filter((x) => x.channelId === message.channel.id && !x.fired);
      p = list[list.length - 1];
    }
    if (!p || !p.guests?.includes(name)) return message.reply("그 이름의 게스트가 없어요 / その名前のゲストはいません");
    p.guests = p.guests.filter((g) => g !== name); saveDb();
    await updatePartyPost(p);
    return message.reply(`🗑️ **${name}** 제거 / 削除しました`);
  }

  if (["!나가", "!退出", "!leave"].includes(cmd)) {
    tts.leaveVoice(message.guild.id);
    return message.react("👋").catch(() => {});
  }

  if (["!도움말", "!help", "!ヘルプ", "!명령어", "!コマンド", "!commands"].includes(cmd)) {   // HELP2
    return message.channel.send({ allowedMentions: { parse: [] }, content: [
      "📖 **차봇 사용법 / チャボットの使い方**",
      "",
      "**🎮 모집 / 募集** — 모집 포럼에 포스트를 올리거나, 아무 채널에 그냥 말로 쓰면 돼요",
      "`토요일 9시 팰월드 4명 구함` · `토요일부터 월요일까지 마크 할 사람` · `이번 주말 롤 할 사람`",
      "-# 例: `土曜21時 パルワールド 4人募集` · `今週末 マイクラやる人`",
      "명령어로: `!파티 10/24 21:00 팰월드 5 설명` (날짜·시간·인원은 빼도 됨, 기간은 `10/24~10/26`)",
      "✅ 참가 · ❌ 모집 취소(작성자) · `!추가 이름` 디스코드 없는 사람 추가",
      "-# ✅ 参加 · ❌ 取消（作成者）",
      "",
      "**✏️ 모집글 수정 / 編集** — 모집글에 답장하면서 치면 그 글, 아니면 내 최신 글",
      "`!수정 새 설명` · `!수정 날짜 토요일부터 월요일까지` · `!수정 시간 밤 9시` · `!수정 인원 8` · `!수정 제목 마크`",
      "-# `!編集 新しい説明` · `!編集 日程 土曜から月曜まで` · `!編集 時間 21:00` · `!編集 人数 8`",
      "",
      "**🎂 생일 / 誕生日** `!생일 3/5` · `!생일 목록` · `!생일 삭제` — 그날 아침 자유채팅에서 축하",
      "-# `!誕生日 3/5` · `!誕生日 一覧` · `!誕生日 削除`",
      "**⏰ 리마인더 / リマインド** `!remind 30m 내용`",
      "**🌐 번역 / 翻訳** `!단어 햄찌 = ヘムッチ` 단어장 · `!이름` · `!번역상태`",
      "",
      "-# 전각 `！`로 쳐도 돼요 / 全角の `！` でもOK",
    ].join("\n") });
  }
}

// ===== 리액션 이벤트 =====
client.on("messageReactionAdd", async (reaction, user) => {
  try {
    if (user.bot) return;
    if (reaction.partial) await reaction.fetch();

    // ❌ = 주최자 전용 모집 취소
    if (reaction.emoji.name === "❌") {
      const p = db.parties.find((x) => x.id === reaction.message.id);
      if (!p) return;
      if (user.id !== p.hostId) {
        await reaction.users.remove(user.id).catch(() => {});
        return;
      }
      db.parties = db.parties.filter((x) => x.id !== p.id); saveDb();
      if (p.noticeId) client.channels.fetch(p.noticeCh).then((c) => c.messages.delete(p.noticeId)).catch(() => {});   // PARTY_NOTICE
      await reaction.message.edit({
        content: `~~🎮 **${String(p.title).split('\u3164').join(' ')}**~~\n❌ 모집이 취소됐어요 / 募集はキャンセルされました`,
        allowedMentions: { parse: [] },
      }).catch(() => {});
      await reaction.message.reactions.removeAll().catch(() => {});
      partyThreadState(p, 'cancel');   // PARTY_FORUM
      return;
    }

    if (reaction.emoji.name !== "✅") return;
    const p = db.parties.find((x) => x.id === reaction.message.id);
    if (!p || p.fired) return;
    const totalR = p.members.length + (p.guests?.length || 0);
    if (p.cap && totalR >= p.cap && !p.members.includes(user.id)) return;
    if (!p.members.includes(user.id)) {
      p.members.push(user.id); saveDb();
      await updatePartyPost(p);
    }
  } catch (e) { console.error("리액션 처리 실패:", e.message); }
});

client.on("messageReactionRemove", async (reaction, user) => {
  try {
    if (user.bot) return;
    if (reaction.partial) await reaction.fetch();
    if (reaction.emoji.name !== "✅") return;
    const p = db.parties.find((x) => x.id === reaction.message.id);
    if (!p || p.fired) return;
    if (user.id === p.hostId) return;   // PARTY_HOST_STAY: 작성자는 ✅ 풀어도 참가자 유지 (취소는 ❌)
    p.members = p.members.filter((id) => id !== user.id); saveDb();
    await updatePartyPost(p);
  } catch (e) { console.error("리액션 처리 실패:", e.message); }
});

// ===== 메시지 이벤트 =====
client.on("messageCreate", async (message) => {
  try {
    if (message.author.bot || message.webhookId) return;
    const trCh = message.channel.isThread?.() ? message.channel.parentId : message.channel.id;   // TR_THREAD: 스레드는 부모 채널 기준
    if (TRANSLATE_CHANNELS.length > 0 && !TRANSLATE_CHANNELS.includes(trCh)) return;

    const content = message.content?.trim();
    if (!content) return;

    // 영상 전용 채널: 영상 없는 메시지 자동 삭제
    if (CLIP_ONLY_CHANNELS.includes(message.channel.id) && !message._kurumaAsk) {   // ASK_SKIP: '야 쿠루마봇' 질문은 번역만
      const hasVideoFile = [...message.attachments.values()].some(
        (a) => (a.contentType || "").startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(a.name || "")
      );
      const hasClipLink = /https?:\/\/(www\.)?(youtu\.be|youtube\.com|clips\.twitch\.tv|twitch\.tv\/\S+\/clip|medal\.tv|streamable\.com|x\.com|twitter\.com)\/\S+/i.test(content) ||
        /https?:\/\/\S+\.(mp4|mov|webm)(\?\S*)?$/i.test(content);
      if (!hasVideoFile && !hasClipLink) {
        await message.delete().catch(() => {});
        return;
      }
      return; // 영상 메시지는 번역 없이 통과
    }

    // BOOTH 전용 채널: booth.pm 링크 없는 메시지 자동 삭제
    if (BOOTH_ONLY_CHANNELS.includes(message.channel.id) && !message._kurumaAsk) {
      const hasBooth = /https?:\/\/([\w-]+\.)?booth\.pm\/\S*/i.test(content);
      if (!hasBooth) {
        await message.delete().catch(() => {});
        return;
      }
      return; // BOOTH 링크 있는 메시지는 번역 없이 통과
    }

    if (TTS_CHANNELS.includes(message.channel.id) && !content.startsWith("!") && !message._kurumaAsk) {
      await tts.handleTtsMessage(message);
      return;
    }

    if (content.startsWith("!")) {
      const result = await handleCommand(message);
      if (CLEAN_COMMAND_CHANNELS.includes(message.channel.id)) {
        await message.delete().catch(() => {});
      }
      return result;
    }

    // 봇 명령어 채널: 다른 봇 명령어(m! 등)도 잠시 후 삭제
    if (CLEAN_COMMAND_CHANNELS.includes(message.channel.id) && /^(m!|\?)/.test(content)) {
      setTimeout(() => message.delete().catch(() => {}), 3000);
      return;
    }

    if (!message._kurumaAsk) for (const [kw, resp] of Object.entries(REACTION_MAP)) {
      if (content.includes(kw)) {
        // OYASUMI_ONLY: 글 답장(잘 자~)은 짧은 인사일 때만 — 「존아をおやすみって翻訳してる」처럼 말 속에 나온 건 무시
        if (!/^\p{Emoji}+$/u.test(resp) && (content.length > 20 || /翻訳|번역/.test(content))) continue;
        if (/^\p{Emoji}+$/u.test(resp)) await message.react(resp).catch(() => {});
        else await message.channel.send(resp);
        break;
      }
    }

    if (message._kurumaAsk) return; // ASK_SKIP: '야 쿠루마봇' 질문은 번역 안 함 (대답이 한/일 둘 다라서)
    await trPost(message, content); // TR_CATCHUP: 번역 부분은 trPost로 분리
  } catch (err) {
    console.error("처리 실패:", err.message);
  }
});

tts.setupVoiceCleanup(client);

// ===== TR_CATCHUP: 번역 + 재시작 동안 밀린 메시지 번역 =====
async function trPost(message, content) {
  if (message.channel.id === process.env.TR_TEST_CHANNEL) return; // NO_TR_TEST: 테스트 채널은 자동 번역/비교 안 함
  if (/^https?:\/\/\S+$/.test(content)) return;
  const targetLang = detectTargetLang(content);
  if (!targetLang) return;

  const translated = await translate(content, targetLang);
  if (translated.trim() === content) return;

  const hook = await getWebhook(message.channel);
  const threadId = message.channel.isThread?.() ? message.channel.id : undefined;   // TR_THREAD
  const sentTr = await hook.send({
    ...(threadId ? { threadId } : {}),
    content: subtext(translated),
    username: message.member?.displayName || message.author.username,
    avatarURL: (message.member ?? message.author).displayAvatarURL({ extension: "png", size: 128 }),
    allowedMentions: { parse: [] },   // TR_NOPING: 번역 글의 @멘션은 보이기만 하고 알림은 안 감 (원문에서 이미 감)
  });
  if (sentTr?.id) { TR_MAP.set(message.id, { hook, id: sentTr.id, threadId }); if (TR_MAP.size > 500) TR_MAP.delete(TR_MAP.keys().next().value); }
}

// 살아있는 시각을 저장소 밖 파일에 기록 (30초마다 + 종료 직전). 다시 켜지면 그 뒤 메시지를 번역
const ALIVE_FILE = require("path").join(require("os").homedir(), ".tr-alive.json");
const CATCHUP_MAX = 15 * 60e3;   // 15분 넘게 꺼져 있었으면 밀린 번역은 안 함
const writeAlive = (exact) => { try { fs.writeFileSync(ALIVE_FILE, JSON.stringify({ t: Date.now(), exact })); } catch {} };
setInterval(() => writeAlive(false), 30e3);
for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => { writeAlive(true); process.exit(0); });

async function trCatchup() {
  let alive = null;
  try { alive = JSON.parse(fs.readFileSync(ALIVE_FILE, "utf8")); } catch {}
  writeAlive(false);
  if (!alive || Date.now() - alive.t > CATCHUP_MAX) return;
  const after = String((BigInt(alive.t - 1420070400000) << 22n));
  const skip = new Set([...CLIP_ONLY_CHANNELS, ...BOOTH_ONLY_CHANNELS, ...TTS_CHANNELS, process.env.TR_TEST_CHANNEL]);
  let done = 0;
  for (const g of client.guilds.cache.values()) {
    const home = g.id === process.env.HOME_GUILD;
    for (const ch of g.channels.cache.values()) {
      if (!ch.isTextBased?.() || ch.isVoiceBased?.() || skip.has(ch.id)) continue;
      if (!home && !trgChannels(g.id).includes(ch.id)) continue;   // TR_GUILDS
      if (home && TRANSLATE_CHANNELS.length > 0 && !TRANSLATE_CHANNELS.includes(ch.id)) continue;
      if (!ch.viewable || ch.lastMessageId == null || BigInt(ch.lastMessageId) <= BigInt(after)) continue;
      const msgs = await ch.messages.fetch({ after, limit: 50 }).catch(() => null);
      if (!msgs?.size) continue;
      const list = [...msgs.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
      for (const m of list) {
        if (m.author.bot || m.webhookId || m.createdTimestamp >= client.readyTimestamp) continue;   // 켜진 뒤 글은 평소대로 번역됨
        const content = m.content?.trim();
        if (!content || /^(!|m!|\?)/.test(content)) continue;
        // 종료 직전 시각이 정확하지 않으면(크래시) 이미 번역된 글인지 확인
        const name = m.member?.displayName || m.author.username;
        if (!alive.exact && list.some((x) => x.webhookId && x.author.username === name && x.createdTimestamp >= m.createdTimestamp && x.createdTimestamp - m.createdTimestamp < 60e3)) continue;
        await trPost(m, content).catch((e) => console.error("[catchup]", e.message));
        done++;
      }
    }
  }
  if (done) console.log(`[catchup] 밀린 메시지 ${done}개 번역`);
}

client.once("clientReady", () => {
  console.log(`✅ 로그인 완료: ${client.user.tag}`);
  setTimeout(() => trCatchup().catch((e) => console.error("[catchup]", e.message)), 3000);
  db.reminders.forEach(scheduleReminder);
  db.parties.filter((p) => p.at && !p.fired).forEach(scheduleParty);
});
require('./booth-watch')(client);
client.login(process.env.DISCORD_TOKEN);
require('./steam-sale')(client);
tRules.attach(client, typeof NAME_PAIRS !== 'undefined' ? NAME_PAIRS : [], typeof detectTargetLang === 'function' ? detectTargetLang : null);
require('./booth-free')(client);
require('./keep-mine');

// ───────── 원문 삭제/수정 시 번역도 같이 삭제/수정 ─────────
function subtext(t) { return String(t).split('\n').map((l) => (l.trim() ? `-# ${l}` : l)).join('\n'); }
const TR_MAP = new Map();
client.on('messageDelete', trOnDelete);
async function trOnDelete(m) {
  const r = TR_MAP.get(m.id);
  if (!r) return;
  TR_MAP.delete(m.id);
  await r.hook.deleteMessage(r.id, r.threadId).catch((e) => console.error('[tr-sync] 삭제 실패', e.message));
}
client.on('messageUpdate', trOnUpdate);
async function trOnUpdate(oldM, m) {
  const r = TR_MAP.get(m.id);
  if (!r) return;
  if (m.partial) m = await m.fetch().catch(() => null);
  if (!m?.content || (!oldM.partial && oldM.content === m.content)) return;
  const tl = detectTargetLang(m.content);
  if (!tl) return;
  const t = await translate(m.content, tl).catch(() => null);
  if (t) await r.hook.editMessage(r.id, { content: subtext(t), allowedMentions: { parse: [] }, ...(r.threadId ? { threadId: r.threadId } : {}) }).catch((e) => console.error('[tr-sync] 수정 실패', e.message));
}

// ───────── TR_GUILDS: 다른 서버에선 번역만 ─────────
//   그 서버 관리자(서버 관리 권한)나 차봇 주인이 번역할 채널에서 `!번역채널` (다시 치면 끔), `!번역채널 목록`
//   목록은 ~/.kuruma-tr-guilds.json { 서버ID: [채널ID…] }. 단어장·GPT/DeepL 한도는 우리 서버와 같이 씀
const TRG_FILE = require('path').join(require('os').homedir(), '.kuruma-tr-guilds.json');
let trGuilds = {};
try { trGuilds = JSON.parse(fs.readFileSync(TRG_FILE, 'utf8')); } catch {}
const trgSave = () => { try { fs.writeFileSync(TRG_FILE, JSON.stringify(trGuilds)); } catch (e) { console.error('[tr-guilds] 저장 실패', e.message); } };
const trgChannels = (gid) => trGuilds[gid] || [];
const BOT_OWNER = process.env.BOT_OWNER_ID || '290464044630933525';
function guildOfEvent(args) {
  for (const a of args.slice(0, 2)) {
    if (!a || typeof a !== 'object') continue;
    const g = a.guildId ?? a.guild?.id ?? a.message?.guildId ?? a.d?.guild_id;
    if (g) return String(g);
  }
  return null;
}
async function foreignMessage(m) {
  try {
    if (m.author?.bot || m.webhookId || !m.guild) return;
    const content = (m.content || '').trim();
    const trCh = m.channel.isThread?.() ? m.channel.parentId : m.channel.id;
    const cmd = content.normalize('NFKC').match(/^!(번역채널|翻訳チャンネル)(?:\s+(목록|一覧|list))?$/i);
    if (cmd) {
      const ok = m.author.id === BOT_OWNER || m.member?.permissions?.has?.('ManageGuild');
      if (!ok) return m.reply({ content: '서버 관리 권한이 있는 사람만 바꿀 수 있어요\n-# サーバー管理権限がある人だけ変更できます', allowedMentions: { repliedUser: false } }).catch(() => {});
      const list = trgChannels(m.guild.id);
      if (cmd[2]) return m.reply({ content: (list.length ? list.map((id) => `<#${id}>`).join(' ') : '없음') + '\n-# 翻訳チャンネル一覧', allowedMentions: { parse: [], repliedUser: false } }).catch(() => {});
      const on = !list.includes(trCh);
      trGuilds[m.guild.id] = on ? [...list, trCh] : list.filter((x) => x !== trCh);
      trgSave();
      console.log(`[tr-guilds] ${m.guild.name}: ${on ? '켬' : '끔'} (${trGuilds[m.guild.id].length}채널)`);
      return m.reply({ content: on ? '✅ 이 채널 번역 켬\n-# このチャンネルの翻訳をオン' : '⏹️ 이 채널 번역 끔\n-# このチャンネルの翻訳をオフ', allowedMentions: { repliedUser: false } }).catch(() => {});
    }
    if (!content || content.startsWith('!') || !trgChannels(m.guild.id).includes(trCh)) return;
    await tRules.noCompare(() => trPost(m, content));   // 비교 기록엔 안 남김
  } catch (e) { console.error('[tr-guilds] 번역 실패', e.message); }
}
{
  const HOME = process.env.HOME_GUILD;
  const origEmit = client.emit.bind(client);
  client.emit = (ev, ...args) => {
    const g = guildOfEvent(args);
    if (!g || g === HOME) return origEmit(ev, ...args);
    // 다른 서버 이벤트: 번역 관련만 처리하고 나머지 기능(츳코미·인사·로그·모집 등)에는 안 넘김
    if (ev === 'messageCreate') foreignMessage(args[0]);
    else if (ev === 'messageDelete') trOnDelete(args[0]).catch(() => {});
    else if (ev === 'messageUpdate') trOnUpdate(args[0], args[1]).catch(() => {});
    return true;
  };
}
require('./steam-picks')(client);

// ───────── 파티: GAME_DB에 없는 게임은 스팀에서 자동 검색해서 링크/이미지 붙이기 ─────────
{
  const _handleCommand = handleCommand;
  const camel = (t) => t.replace(/([a-z'])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2');
  const steamSuggest = async (q) => {   // STEAM_SUGGEST: storesearch에 없는 출시 전·데모만 있는 게임도 잡음
    const r = await fetch(`https://store.steampowered.com/search/suggest?term=${encodeURIComponent(q)}&f=games&cc=JP&l=english`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const html = await r.text();
    const out = [];
    for (const m of html.matchAll(/data-ds-appid="(\d+)"[\s\S]*?class="match_name">([^<]+)</g)) out.push({ id: m[1], name: m[2].trim() });
    return out.find((i) => !/\b(demo|playtest|soundtrack|dlc)\b/i.test(i.name) && !i.name.includes(':'))
      || out.find((i) => !/\b(soundtrack|dlc)\b/i.test(i.name)) || null;
  };
  const steamFind = async (q) => {
    const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=english&cc=JP`);
    const items = (await r.json()).items || [];
    return items.find((i) => !i.name.includes(':')) || items[0] || (await steamSuggest(q).catch(() => null));
  };
  const ensureGame = async (title) => {
    if (!title || findGame(title)) return;
    let terms = [];
    try { terms = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'terms.json'), 'utf8')); } catch {}
    const alias = terms.find((t) => t.from.toLowerCase() === title.split('\u3164').join(' ').toLowerCase() && /^[\x20-\x7E]+$/.test(t.to))?.to;
    const plain = title.split('\u3164').join(' ');
    for (const q of [...new Set([alias, camel(plain), plain].filter(Boolean))]) {
      try {
        const it = await steamFind(q);
        if (!it) continue;
        const entry = {
          name: it.name, steamName: it.name, url: `https://store.steampowered.com/app/${it.id}/`,
          image: null,
          aliases: [title, plain, it.name, it.name.split(' ').join('\u3164')],
        };
        GAME_DB.push(entry);
        console.log('[party] 스팀 자동 등록:', title, '→', it.name);
        return;
      } catch (e) { console.error('[party] steam', e.message); }
    }
    console.log('[party] 스팀에서 못 찾음:', title);
  };
  const PARTY_FILL = '\u3164';
  const isMeta = (t) => /^<@/.test(t) || /^https?:/.test(t) || /^\d+([\/:]\d+)?$/.test(t) || /^\d{1,2}\/\d{1,2}~(\d{1,2}\/\d{1,2})?$/.test(t) ||
    /^(오늘|내일|모레|글피|今日|明日|明後日|明々後日|\d+일\s*후|\d+日後)$/.test(t);
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  handleCommand = async function (message, ...rest) {
    const m = (message.content || '').match(/^(!(?:파티|募集|party))\s+([\s\S]+)/i);
    if (m) {
      // PARTY_QUOTE_OPTIONAL: 따옴표는 있어도 되고 없어도 됨
      let body = m[2];
      body = body.replace(/["“”「『]([^"“”」』]+)["“”」』]/, (_, t) => t.trim().split(/\s+/).join(PARTY_FILL));
      const toks = body.split(/\s+/).filter(Boolean);
      const i = toks.findIndex((t) => !isMeta(t));
      if (i >= 0) {
        let j = i;
        while (j < toks.length && /^[\x21-\x7E]+$/.test(toks[j]) && !/^\d{1,2}$/.test(toks[j]) && !isMeta(toks[j])) j++;
        if (j - i >= 2) {
          const run = toks.slice(i, j);
          body = body.replace(new RegExp(run.map(esc).join('\\s+')), run.join(PARTY_FILL));
        }
        const title = body.split(/\s+/).filter(Boolean).find((t) => !isMeta(t));
        message.content = `${m[1]} ${body}`;
        await ensureGame(title).catch(() => {});
        const sg = findGame(title);
        if (sg && sg.steamName) message.content = message.content.replace(title, sg.steamName.split(' ').join(PARTY_FILL));
      }
    }
    return _handleCommand(message, ...rest);
  };
}

// ───────── PARTY_BOT_CHECK: 봇 ✅ = 작성자 자리. 작성자가 직접 ✅ 누르면 봇 ✅ 빠지고, 풀면 다시 붙음 (숫자 = 실제 인원) ─────────
{
  const fix = async (r) => {
    if (r.partial) await r.fetch().catch(() => {});
    const p = db.parties.find((x) => x.id === r.message.id);
    if (r.emoji.name !== '✅' || !p) return;
    const users = await r.users.fetch().catch(() => null);
    if (!users) return;
    const hostIn = users.has(p.hostId);   // PARTY_HOST_SLOT
    const botIn = users.has(client.user.id);
    if (hostIn && botIn) await r.users.remove(client.user.id).catch(() => {});
    if (!hostIn && !botIn) await r.message.react('✅').catch(() => {});
  };
  client.on('messageReactionAdd', (r, u) => { if (!u.bot) fix(r).catch(() => {}); });
  client.on('messageReactionRemove', (r, u) => { if (!u.bot) fix(r).catch(() => {}); });
  client.once('clientReady', async () => {
    for (const p of db.parties.slice(-20)) {
      try {
        const ch = await client.channels.fetch(p.channelId);
        const msg = await ch.messages.fetch(p.id);
        const r = msg.reactions.cache.get('✅');
        if (r) await fix(r);
      } catch {}
    }
  });
}

// ───────── 모집 채널: 자연어 문장을 !파티 명령으로 자동 변환 ─────────
// ───────── NL_RANGE: '토요일부터 월요일까지', '토~월', '10/24~10/26', '이번 주말', '이번주 내내', '토요일부터', '金曜まで' 같은 기간 ─────────
const NL_WD_KO = '일월화수목금토', NL_WD_JA = '日月火水木金土';
const NL_DAY_STRICT = String.raw`(?:(?:다음\s*주|담주|이번\s*주|금주|来週|今週)\s*)?(?:[월화수목금토일](?:요일|욜)|[月火水木金土日]曜日?)|\d{1,2}\s*(?:월|月|\/)\s*\d{1,2}\s*(?:일|日)?|\d{1,2}\s*(?:일|日)(?!\s*(?:후|뒤|後|間|동안))|오늘|내일|모레|今日|明日|明後日`;
const NL_DAY_LOOSE = NL_DAY_STRICT + String.raw`|(?:(?:다음\s*주|담주|이번\s*주|来週|今週)\s*)?[월화수목금토일月火水木金土日]`;
function nlDayToDate(tok, base) {   // base: JST Date (오늘 또는 시작일). 반환: JST Date (그날 0시)
  const t = tok.replace(/\s/g, ''); const J = nowJst();
  const day0 = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const today = day0(J), from = day0(base || J);
  let m;
  if ((m = t.match(/^(오늘|今日)$/))) return today;
  if ((m = t.match(/^(내일|明日)$/))) return new Date(today.getTime() + 86400e3);
  if ((m = t.match(/^(모레|明後日)$/))) return new Date(today.getTime() + 2 * 86400e3);
  if ((m = t.match(/^(\d{1,2})(?:월|月|\/)(\d{1,2})(?:일|日)?$/))) {
    let d = new Date(Date.UTC(J.getUTCFullYear(), +m[1] - 1, +m[2]));
    if (d < from) d = new Date(Date.UTC(J.getUTCFullYear() + 1, +m[1] - 1, +m[2]));
    return d;
  }
  if ((m = t.match(/^(\d{1,2})(?:일|日)$/))) {
    let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), +m[1]));
    if (d < from) d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, +m[1]));
    return d;
  }
  if ((m = t.match(/^(다음주|담주|이번주|금주|来週|今週)?([월화수목금토일月火水木金土日])/))) {
    const want = NL_WD_KO.includes(m[2]) ? NL_WD_KO.indexOf(m[2]) : NL_WD_JA.indexOf(m[2]);
    let add = (want - from.getUTCDay() + 7) % 7;
    if (/다음주|담주|来週/.test(m[1] || '') && !base) add = nextWeekAdd(from.getUTCDay(), want);
    return new Date(from.getTime() + add * 86400e3);
  }
  return null;
}
// NEXT_WEEK_FIX: '다음주 X요일' = 다음 주 안의 X요일. 예전엔 '다가오는 X요일 + 7일'이라 수요일에 '다음주 화요일'이 2주 뒤가 됐음
// WEEK_SUN: 주는 달력처럼 일요일~토요일 (주인 결정)
function nextWeekAdd(today, want) {
  return (7 - today) + want;   // 다음 주 일요일까지 + 일요일부터 want까지
}
function nlRange(s) {   // 반환: { start, end, open, rm } (start/end: JST 0시 Date)
  const J = nowJst(); const today = new Date(Date.UTC(J.getUTCFullYear(), J.getUTCMonth(), J.getUTCDate()));
  const wd = today.getUTCDay(); let m;
  const sat = (w) => new Date(today.getTime() + (((6 - wd + 7) % 7) + 7 * w) * 86400e3);
  if ((m = s.match(/((?:다음\s*주|담주)\s*주?\s*말|来週\s*の?\s*週?末)/))) { const a = sat(wd === 0 ? 0 : 1); return { start: a, end: new Date(a.getTime() + 86400e3), rm: m[0] }; }
  if ((m = s.match(/((?:이번\s*)?주말|今週末|週末)(?:\s*(?:내내|동안|に|中))?/))) {
    const a = wd === 0 ? today : sat(0); return { start: a, end: wd === 0 ? today : new Date(a.getTime() + 86400e3), rm: m[0] };
  }
  if ((m = s.match(/(다음\s*주|담주|来週)\s*(내내|동안|중|ずっと|いっぱい|中)/))) {
    const mon = new Date(today.getTime() + (((1 - wd + 7) % 7) || 7) * 86400e3);
    return { start: mon, end: new Date(mon.getTime() + 6 * 86400e3), rm: m[0] };
  }
  if ((m = s.match(/(이번\s*주|금주|今週)\s*(내내|동안|중|ずっと|いっぱい|中)/))) {
    return { start: today, end: new Date(today.getTime() + ((7 - wd) % 7) * 86400e3), rm: m[0] };
  }
  const SEP = String.raw`\s*(?:~|〜|～|-|－|−)\s*`;
  const PAIR = String.raw`\s*(?:부터|から|에서)\s*`;
  if ((m = s.match(new RegExp(`(${NL_DAY_LOOSE})${SEP}(${NL_DAY_LOOSE})(?:\\s*(?:까지|まで))?`)))
      || (m = s.match(new RegExp(`(${NL_DAY_STRICT})${PAIR}(${NL_DAY_STRICT})\\s*(?:까지|まで)?`)))) {
    const a = nlDayToDate(m[1]); const b = a && nlDayToDate(m[2], a);
    if (a && b && b >= a) return { start: a, end: b, rm: m[0] };
  }
  if ((m = s.match(new RegExp(`(${NL_DAY_STRICT})\\s*(?:부터|から)`)))) {
    const a = nlDayToDate(m[1]); if (a) return { start: a, end: null, open: true, rm: m[0] };
  }
  if ((m = s.match(new RegExp(`(${NL_DAY_STRICT})\\s*(?:까지|まで)`)))) {
    const b = nlDayToDate(m[1]); if (b && b > today) return { start: today, end: b, rm: m[0] };
  }
  return null;
}
const nlMD = (d) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;

// NL_CUTE: '할 사람' 대신 쓰는 말 (할 이쁜이, 놀 멋쟁이, 이쁜이들 모여라 …)
const NL_CUTE = '이쁜이|예쁜이|이쁜이들|예쁜이들|멋쟁이|멋쟁이들|귀요미|귀요미들|용사|용사님|친구|친구들|분들|사람들|형님|형님들|누나|누나들|언니|언니들|동생|동생들|고수|고수님|뉴비|천사|여러분|님들';
function nlParty(raw, isKnown = () => false, strict = false) {
  let s = raw.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).replace(/：/g, ':');
  const TRIG0 = /(할\s*사람|하실\s*분|할\s*분|하실분|할사람|모집|구함|괌|구해요|구해|구합니다|같이\s*해요|같이\s*하자|같이\s*할|ㄱㄱ|고고|やる人|やりませんか|しませんか|募集|一緒に|やろう|誰か|놀\s*사람|놀\s*분|노실\s*분|오실\s*분|들어올\s*사람|들어오실\s*분|뛸\s*사람|달릴\s*사람|모십니다|모셔요|모집해요|모집중|구인|파티원|팟\s*구|자리\s*있|명\s*남음|명\s*더|인큐|(?<![<\w])@\s*\d{1,2}(?!\d)|할래|하자|やらない|やらん|やりたい人|参加者|あと\s*\d+\s*人|来れる人|行ける人|入れる人)/;
  // NL_CUTE: '할 이쁜이', '놀 멋쟁이', '이쁜이들 모여라' 같은 말도 모집으로
  const TRIG = new RegExp(String.raw`((?:할|하실|놀|노실|뛸|달릴|오실|들어올|들어오실|갈|가실)\s*(?:${NL_CUTE})|(?:${NL_CUTE})\s*(?:모여라|모여요|모여|모이세요|컴온|ㄱㄱ)|모여라|` + TRIG0.source.slice(1));
  const WEAK = /(할래|하자|ㄱㄱ|고고|やろう|やらん|やらない)/;   // NL_PATTERNS2
  const weakOnly = !s.replace(new RegExp(WEAK.source, 'g'), ' ').match(TRIG);
  s = s.replace(/<(?:@[!&]?|#)\d+>|<a?:\w+:\d+>|https?:\/\/\S+/g, ' ');   // NL_STRIP_LINKS
  if (!s.trim()) return null;
  s = s.replace(/今夜|今晩/g, '今日 夜');
  if (!TRIG.test(s)) return null;
  // NL_CHAT: 'あと1人はどうしよう'·'나머지 한 명은 어쩌지' 같은 고민·질문은 모집이 아님
  const chatty = /(どうしよう|どうしよ|どうする|どうすれば|どうかな|かな[?？]?$|어쩌지|어쩌죠|어떡하지|어떡해|어떻게\s*하지|어떻게\s*할까|어떻게\s*해)/.test(s);
  let date = '', time = '', cap = '', title = '', m;
  const q = s.match(/["“”「『]([^"“”」』]+)["“”」』]/);
  if (q) { title = q[1].trim(); s = s.replace(q[0], ' '); }
  const rg = nlRange(s);   // NL_RANGE
  if (rg) { date = rg.open ? nlMD(rg.start) + '~' : rg.end > rg.start ? `${nlMD(rg.start)}~${nlMD(rg.end)}` : nlMD(rg.start); s = s.replace(rg.rm, ' '); }
  else if ((m = s.match(/(오늘|내일|모레|글피|今日|明日|明後日|明々後日|\d+\s*일\s*후|\d+\s*日後)/))) { date = m[1].replace(/\s/g, ''); s = s.replace(m[0], ' '); }
  else if ((m = s.match(/(\d{1,2})\s*(?:월|\/|月)\s*(\d{1,2})\s*(?:일|日)?/))) { date = `${+m[1]}/${+m[2]}`; s = s.replace(m[0], ' '); }
  {
    const J0 = new Date(Date.now() + 9 * 3600e3); let add = null, rm;
    if ((rm = s.match(/(지금\s*바로|지금|ㅈㄱ|今すぐ|今から|いまから)/))) add = 0;
    else if ((rm = s.match(/(\d{1,3})\s*(분|分)\s*(뒤|후|있다가|이따|後|あと)/))) add = +rm[1];
    else if ((rm = s.match(/(\d{1,2})\s*(시간|時間)\s*(반)?\s*(뒤|후|있다가|이따|後|あと)/))) add = +rm[1] * 60 + (rm[3] ? 30 : 0);
    if (add !== null) {
      const t = new Date(J0.getTime() + (add + 4) * 60e3); const mm = Math.ceil(t.getUTCMinutes() / 5) * 5;
      t.setUTCMinutes(mm, 0, 0);
      time = `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
      if (!date) date = t.getUTCDate() !== J0.getUTCDate() ? '내일' : '오늘';
      s = s.replace(rm[0], ' ');
    }
  }
  if (!time && ((m = s.match(/(오전|오후|아침|저녁|밤|낮|새벽|심야|午前|午後|朝|夜|深夜)?\s*(\d{1,2})\s*(?:시|時)\s*(반|半|(\d{1,2})\s*(?:분|分))?/)) ||
      (m = s.match(/(오전|오후|아침|저녁|밤|낮|새벽|심야|午前|午後|朝|夜|深夜)?\s*(\d{1,2}):(\d{2})()/)))) {
    let h = +m[2]; const ap = m[1] || '';
    const mi = m[3] === '반' || m[3] === '半' ? 30 : +(m[4] || (/^\d{2}$/.test(m[3] || '') ? m[3] : 0)) || 0;
    if (/오전|아침|새벽|午前|朝|深夜/.test(ap)) { if (h === 12) h = 0; } else if (/밤|夜/.test(ap) && h === 12) h = 0; else if (h >= 1 && h <= 11) h += 12;
    if (h <= 23 && mi <= 59) time = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    s = s.replace(m[0], ' ');
  }
  const J = new Date(Date.now() + 9 * 3600e3);
  const ymd = (d) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  if (!date && (m = s.match(/(다음\s*주\s*|담주\s*|来週\s*|이번\s*주\s*|금주\s*|今週\s*)?(월|화|수|목|금|토|일)(?:요일|욜)|(다음\s*주\s*|来週\s*|今週\s*|이번\s*주\s*)?(月|火|水|木|金|土|日)曜日?|(?:이번\s*|今)?(주말|週末)/))) {   // NL_THISWEEK: '이번주 토요일'의 이번주도 같이 지움
    const k = m[2] || m[4] || (m[5] ? '토' : '');
    const want = '일월화수목금토'.indexOf(k) >= 0 ? '일월화수목금토'.indexOf(k) : '日月火水木金土'.indexOf(k);
    let add = (want - J.getUTCDay() + 7) % 7; if (/다음|담주|来週/.test((m[1] || '') + (m[3] || ''))) add = nextWeekAdd(J.getUTCDay(), want);
    date = ymd(new Date(J.getTime() + add * 86400e3)); s = s.replace(m[0], ' ');
  }
  if ((m = s.match(/(?:최대|최고|정원|총|max|最大|定員|合計)\s*(\d{1,2})\s*(?:명|인|人|名)(?:\s*(?:까지|まで|구함|모집|募集))?/i))) { cap = m[1]; s = s.replace(m[0], ' '); }   // NL_CAP_MAX: '최대 N명'은 전체 인원
  if (!cap && (m = s.match(/(\d{1,2})\s*(?:명\s*(?:더|남음|구함|구해요|모집)|人\s*募集)|(?<![<\w])@\s*(\d{1,2})(?!\d)|あと\s*(\d{1,2})\s*人/))) {
    cap = String(+(m[1] || m[2] || m[3]) + 1); s = s.replace(m[0], ' ');
  }
  if (!cap && (m = s.match(/(\d{1,2})\s*(?:명|인큐|인|人|名)/))) { cap = m[1]; s = s.replace(m[0], ' '); }
  const PART = /^(에서|부터|까지|쯤|정도|에|から|頃|ごろ|くらい|ぐらい|に|で|より)+/;
  if (!title) {   // NL_KNOWN_GAME: 문장 안에 등록된 게임(별명 포함)이 있으면 그걸 제목으로, 나머지는 설명으로
    const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // 모집 말 앞에서 먼저 찾고, 없으면 뒤에서도 ('이쁜이들 모여라 롤 9시', '멋쟁이 구함 배그')
    let best = null;
    for (const [k, part] of [s.split(TRIG)[0], s.replace(new RegExp(TRIG.source, 'g'), ' ')].entries()) {
      const segs = part.replace(/[!！?？~～。、,.]/g, ' ').split(/\s+/).filter(Boolean);
      for (let n = Math.min(4, segs.length); n >= 1 && !best; n--)
        for (let i = 0; i + n <= segs.length && !best; i++) {
          const j = segs.slice(i, i + n).join(' ');
          for (const cand of [j, j.replace(/(을|를|은|는|이|가|도|에서|부터|하고|を|は|が|も|で)$/, '')])
            if (!best && (cand.length >= 2 || (k === 1 && n === 1 && cand.length === 1)) && isKnown(cand)) best = { cand, raw: segs.slice(i, i + n) };
        }
      if (best) break;
    }
    if (best) { title = best.cand; s = s.replace(new RegExp(best.raw.map(esc).join('\\s*')), ' '); }
  }
  if (!title) {
    const pick = (txt) => txt.replace(/[!！?？~～。、,.]/g, ' ').split(/\s+/).map((t) => t.replace(PART, '').replace(/(에서|부터|까지|쯤|에|から|に|で)$/, ''))
      .filter((t) => t && !new RegExp(`^(?:${NL_CUTE})$`).test(t) && !/^(같이|다같이|함께|하고|할|좀|게임|한판|판|우리|누구|혹시|또|밤|저녁|오후|오전|디코|빨리|한겜|한게임|상시|선착순|초보|ゲーム|誰か|VC|ボイチャ|一緒|今日|夜|최대|최소|최고|最大|最高|max|이번주|今週)$/i.test(t));
    const toks = pick(s.split(TRIG)[0]);
    const NL_GENERIC = !toks.length;
    if (NL_GENERIC) toks.push(/[ぁ-んァ-ヶ]/.test(raw) && !/[가-힣]/.test(raw) ? 'ゲーム' : '게임');
    let i = toks.length - 1;
    if (/^[\x21-\x7E]+$/.test(toks[i])) while (i > 0 && /^[\x21-\x7E]+$/.test(toks[i - 1])) i--;
    title = toks.slice(i).join(' ').replace(/(을|를|은|는|이|가|도|を|は|が|も)$/, '');
    const words = title.split(' ');
    if (!NL_GENERIC) s = s.replace(new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*') + '\\S*'), ' ');
  }
  if (!title || !(date || time || cap || isKnown(title))) return null;
  if (chatty) return null;
  if (strict && !isKnown(title) && !date && !time) return null;   // NL_STRICT: 모집 채널 밖에선 인원만으로는 안 물어봄 (게임 이름이나 날짜·시간 필요)
  if (weakOnly && !isKnown(title)) return null;
  // NL_DESC_CLEAN: 날짜·인원을 읽었으면 남은 '이번주'·'최대' 같은 말은 설명에서 뺌
  const desc = s.replace(/이번\s*주/g, '이번주').split(/\s+/).map((t) => t.replace(PART, '')).filter(Boolean)
    .filter((t) => !(date && /^(이번주|이번|금주|今週|今度)$/.test(t)) && !(cap && /^(최대|최소|최고|총|정원|max|最大|最高|まで)$/i.test(t))).join(' ').trim();
  return `!파티 ${[date, time, `"${title}"`, cap].filter(Boolean).join(' ')}${desc ? ' ' + desc : ''}`;
}

client.prependListener('messageCreate', (m) => {
  if (m.author?.bot || m.webhookId || !m.content || m.content.startsWith('!') || m._kurumaAsk) return;
  const chs = (process.env.PARTY_CHANNELS || '').split(',').map((x) => x.trim()).filter(Boolean);
  const list = chs.length ? chs : [...new Set(db.parties.filter((p) => !p.forum).map((p) => p.channelId))];
  if (!list.includes(m.channelId)) return;
  const cmd = nlParty(m.content, (t) => !!findGame(t));
  if (cmd) { console.log('[party] 자연어 →', cmd); m.content = cmd; }
});

// ───────── PARTY_ASK: 다른 채널의 모집 문장 → 봇이 물어보고, 봇 메시지의 ✅ 누르면 모집 채널에 모집글 ─────────
{
  const pending = new Map();
  const envChs = () => (process.env.PARTY_CHANNELS || '').split(',').map((x) => x.trim()).filter(Boolean);
  const partyChannels = () => (envChs().length ? envChs() : [...new Set(db.parties.filter((p) => !p.forum).map((p) => p.channelId))]);
  const mainParty = () => PARTY_FORUM() || envChs()[0] || [...db.parties].reverse().find((p) => p.channelId)?.channelId;
  const preview = (cmd) => {
    const m = cmd.match(/^!파티\s+(?:(\S+)\s+)??(?:(\d{1,2}:\d{2})\s+)?"([^"]+)"(?:\s+(\d{1,2}))?/);
    if (!m) return cmd;
    return [m[1] && !/^\d{1,2}:\d{2}$/.test(m[1]) ? `📅 ${m[1]}` : '', m[2] ? `⏰ ${m[2]}` : '', `🎮 ${m[3]}`, m[4] ? `👥 ${m[4]}` : ''].filter(Boolean).join('  ');
  };
  client.on('messageCreate', async (m) => {
    if (m.author?.bot || m.webhookId || !m.content || m.content.startsWith('!') || m._kurumaAsk) return;
    if (partyChannels().includes(m.channelId)) return;
    if (PARTY_FORUM() && m.channel?.parentId === PARTY_FORUM()) return;   // 모집 포스트 안 대화는 그냥 대화
    const cmd = nlParty(m.content, (t) => !!findGame(t), true);
    if (!cmd) return;
    const ask = await m.reply({
      content: `🎪 모집글로 올릴까? / 募集を作成しますか？\n${preview(cmd)}\n-# ✅ 누르면 <#${mainParty()}> 에 올라감 (쓴 사람만 / 本人のみ)`,
      allowedMentions: { repliedUser: false },
    }).catch(() => null);
    if (!ask) return;
    pending.set(ask.id, { cmd, authorId: m.author.id, src: m });
    await ask.react('✅').catch(() => {});
    setTimeout(() => { if (pending.delete(ask.id)) ask.delete().catch(() => {}); }, 10 * 60e3);
  });
  client.on('messageReactionAdd', async (r, u) => {
    if (u.bot || r.emoji.name !== '✅') return;
    const p = pending.get(r.message.id);
    if (!p) return;
    if (p.authorId !== u.id) { r.users.remove(u.id).catch(() => {}); return; }
    pending.delete(r.message.id);
    try {
      const ch = await client.channels.fetch(mainParty());
      const sendCh = PARTY_FORUM() ? p.src.channel : ch;   // 포럼이면 카드는 handleCommand가 포스트로 만들고, 안내는 원래 채널로
      const proxy = Object.create(p.src, {
        content: { value: p.cmd, writable: true },
        channel: { value: sendCh }, channelId: { value: sendCh.id },
        delete: { value: async () => {} },
        reply: { value: (o) => sendCh.send(typeof o === 'string' ? o : { ...o, reply: undefined }) },
        _fromAsk: { value: true },
      });
      await handleCommand(proxy);
      await r.message.edit({ content: `✅ 모집글 올렸어 / 募集を作成しました → <#${ch.id}>` }).catch(() => {});
      await r.message.reactions.removeAll().catch(() => {});
      setTimeout(() => r.message.delete().catch(() => {}), 60e3);
      console.log('[party] 질문 → 모집글 생성:', p.cmd);
    } catch (e) { console.error('[party] 제안 생성 실패', e.message); }
  });
}

// ───────── STEAM_GAMES: data/steam-games.json (스팀 멀티게임 목록)을 GAME_DB에 추가 ─────────
{
  try {
    const list = JSON.parse(fs.readFileSync(require('path').join(__dirname, 'data', 'steam-games.json'), 'utf8'));
    const tpl = GAME_DB[0] || {};
    const norm = (s) => String(s).toLowerCase().replace(/[™®©]/g, '').replace(/[\s\u3164:：\-–—_.,'’!?！？()（）\[\]&]+/g, '');
    const okAlias = (a) => a && (/[^\x00-\x7f]/.test(a) ? a.length >= 2 : a.length >= 3);
    let added = 0;
    for (const g of list) {
      const names = [g.name, ...(g.names || [])].map((s) => s.replace(/[™®©]/g, '').trim()).filter(Boolean);
      if (names.some((n) => findGame(n))) continue;   // 이미 있는 게임은 건너뜀
      const aliases = [...new Set(names.flatMap((n) => [n, n.toLowerCase(), n.replace(/\s+/g, ''), norm(n)]).filter(okAlias))];
      const url = `https://store.steampowered.com/app/${g.id}`;
      const e = {};
      for (const k of Object.keys(tpl)) {
        if (Array.isArray(tpl[k])) e[k] = aliases;
        else if (/url|link|store/i.test(k)) e[k] = url;
        else if (/img|image|thumb|header/i.test(k)) e[k] = null;
        else if (/name|title/i.test(k)) e[k] = names[0];
        else if (/app.?id|steam/i.test(k)) e[k] = typeof tpl[k] === 'number' ? +g.id : g.id;
      }
      if (!('name' in e)) e.name = names[0];
      if (!Object.values(e).some(Array.isArray)) e.aliases = aliases;
      GAME_DB.push(e);
      added++;
    }
    console.log(`[steam-games] ${added}개 추가 (전체 ${GAME_DB.length}개)`);
  } catch (err) { console.error('[steam-games] 목록 로드 실패', err.message); }
}

// ───────── GAME_SLANG: 게임 줄임말/별명 (기본 목록 + !게임별명 명령어) ─────────
{
  const SLANG = {
    'Counter-Strike 2': ['카스', '카스2', 'cs2', 'CS', 'カウンターストライク', 'カンスト2'],
    'Dota 2': ['도타', '도타2', 'ドータ', 'ドタ2'],
    "Tom Clancy's Rainbow Six Siege": ['레식', '레인보우식스', 'r6', 'r6s', 'シージ', 'R6S'],
    'Team Fortress 2': ['팀포', '팀포2', 'tf2', 'チーフォ', 'TF2'],
    'HELLDIVERS 2': ['헬다이버즈', '헬다', '헬다2', 'ヘルダイバー', 'ヘルダイ'],
    'Terraria': ['테라리아', 'テラリア'],
    "Garry's Mod": ['게리모드', 'gmod', 'Gmod', 'ゲーリーズモッド', 'Gモッド'],
    'Rust': ['러스트', 'ラスト'],
    "Baldur's Gate 3": ['발더스게이트', '발더스', '발게3', 'bg3', 'バルダーズゲート', 'バルゲ'],
    'ELDEN RING': ['엘든링', '엘든', 'エルデンリング', 'エルデン'],
    'ELDEN RING NIGHTREIGN': ['나이트레인', '엘든나이트레인', 'ナイトレイン'],
    'Stardew Valley': ['스타듀', '스듀', '스타듀밸리', 'スタデュー', 'スターデューバレー'],
    'Among Us': ['어몽어스', '어몽', 'アモアス', 'アモングアス'],
    'Phasmophobia': ['파스모', '파스모포비아', 'ファズモ', 'ファズモフォビア'],
    'Red Dead Redemption 2': ['레데리', '레데리2', 'rdr2', 'レッドデッド', 'レデリ'],
    'Warframe': ['워프레임', 'ウォーフレーム'],
    'PUBG: BATTLEGROUNDS': ['배그', '배틀그라운드', 'pubg', 'PUBG', 'パブジー', 'ドン勝'],
    'Apex Legends': ['에펙', '에이펙스', 'apex', 'エペ', 'エーペックス', 'APEX'],
    'Grand Theft Auto V Legacy': ['gta', 'gta5', 'GTA', 'GTA5', '지티에이', 'グラセフ'],
    'Grand Theft Auto V Enhanced': ['gta', 'gta5', 'GTA', 'GTA5', '지티에이', 'グラセフ'],
    'Lethal Company': ['리썰', '리썰컴퍼니', '리쎌', 'リーサル', 'リーサルカンパニー'],
    'Deep Rock Galactic': ['딥락', 'drg', 'DRG', 'ディープロック'],
    'It Takes Two': ['잇테투', '잇테이크투', 'イットテイクスツー'],
    'Split Fiction': ['스플릿픽션', '스플릿', 'スプリットフィクション'],
    'Valheim': ['발헤임', 'ヴァルヘイム'],
    "Don't Starve Together": ['돈스타브', '돈스타', '돈스', 'dst', 'DST', 'ドンスタ'],
    'Monster Hunter: World': ['몬헌', '몬헌월드', '몬월', 'mhw', 'MHW', 'モンハン', 'モンハンワールド', 'MHW'],
    'Monster Hunter Rise': ['몬헌라이즈', '라이즈', 'mhr', 'モンハンライズ', 'ライズ'],
    'Monster Hunter Wilds': ['몬헌와일즈', '와일즈', 'mhwilds', 'モンハンワイルズ', 'ワイルズ'],
    'Dead by Daylight': ['데바데', 'dbd', 'DBD', 'デドバ'],
    'Left 4 Dead 2': ['레포데', '레포데2', 'l4d2', 'L4D2', 'レフト4デッド', 'L4D'],
    'PAYDAY 2': ['페이데이', '페데2', 'ペイデイ'],
    'PAYDAY 3': ['페이데이3', 'ペイデイ3'],
    'Sea of Thieves': ['시오브', '씨오브', '씨오브시브즈', 'sot', 'シーオブシーブス', 'シーオブ'],
    'Raft': ['래프트', 'ラフト'],
    'The Forest': ['더포레스트', '포레스트', 'ザフォレスト'],
    'Sons Of The Forest': ['선즈', '선즈오브더포레스트', 'sotf', 'サンズオブザフォレスト', 'サンズ'],
    'Overcooked! 2': ['오버쿡', '오버쿡2', 'オーバークック', 'オバクク'],
    'Overcooked! All You Can Eat': ['오버쿡올유캔잇', 'オーバークック全部盛り'],
    'Fall Guys': ['폴가이즈', 'フォールガイズ', 'フォルガイ'],
    'Destiny 2': ['데스티니', '데스티니2', 'デスティニー', 'デスティニー2'],
    'Palworld': ['팰월드', '팰', 'パルワールド', 'パルワ'],
    'R.E.P.O.': ['레포', 'repo', 'リポ', 'レポ'],
    'PEAK': ['피크', 'ピーク'],
    'Chained Together': ['체인드', '체인드투게더', 'チェインドトゥギャザー'],
    'Content Warning': ['콘텐츠워닝', '컨텐츠워닝', 'コンテンツワーニング'],
    'Risk of Rain 2': ['로오레', '리스크오브레인', 'ror2', 'リスクオブレイン'],
    'Unturned': ['언턴드', 'アンターンド'],
    'Dying Light': ['다잉라이트', 'ダイイングライト'],
    'Path of Exile': ['포이', 'poe', 'PoE', 'パスオブエグザイル'],
    'Path of Exile 2': ['포이2', 'poe2', 'PoE2'],
    'Lost Ark': ['로아', '로스트아크', 'ロストアーク'],
    'Satisfactory': ['새티스', '새티스팩토리', 'サティスファクトリー'],
    'Factorio': ['팩토리오', 'ファクトリオ'],
    'Project Zomboid': ['좀보이드', '좀보', 'ゾンボイド'],
    '7 Days to Die': ['7dtd', '세븐데이즈', '7デイズ'],
    'Hunt: Showdown 1896': ['헌트', '헌트쇼다운', 'ハント'],
    'Marvel Rivals': ['마블라이벌즈', '마라', 'マーベルライバルズ', 'マベライ'],
    'NARAKA: BLADEPOINT': ['나라카', 'ナラカ'],
    'Ready or Not': ['레디오어낫', '레오낫', 'レディオアノット'],
    'Escape from Tarkov': ['타르코프', '탈콥', 'タルコフ'],
    'Abiotic Factor': ['어바이오틱', 'アバイオティック'],
    'Grounded': ['그라운디드', 'グラウンデッド'],
    'Grounded 2': ['그라운디드2', 'グラウンデッド2'],
    'Schedule I': ['스케줄원', '스케줄1', 'スケジュール1'],
    'ARK: Survival Evolved': ['아크', 'ark', 'ARK', 'アーク'],
    'ARK: Survival Ascended': ['아크어센디드', 'asa', 'アークアセンデッド'],
    'Conan Exiles': ['코난', '코난엑자일', 'コナン'],
    'Enshrouded': ['인슈라우디드', 'エンシュラウデッド'],
    'War Thunder': ['워썬더', '워선더', 'ウォーサンダー'],
    'Brawlhalla': ['브롤할라', 'ブロウルハラ'],
    'Pummel Party': ['퍼멜파티', 'パメルパーティー'],
    'Golf With Your Friends': ['골프위드', '골위프', 'ゴルフウィズユアフレンズ'],
    'Euro Truck Simulator 2': ['유로트럭', '유트시', 'ets2', 'ユーロトラック'],
    'Tabletop Simulator': ['테탑시', '테이블탑', 'tts', 'テーブルトップ'],
    'Rocket League': ['로켓리그', 'ロケットリーグ', 'ロケリ'],
    'Supermarket Together': ['슈퍼마켓투게더', 'スーパーマーケットトゥギャザー'],
    'Witch It': ['위치잇', 'ウィッチイット'],
    'Barotrauma': ['바로트라우마', 'バロトラウマ'],
    'Valorant': ['발로', '발로란트', 'ヴァロ'],
  };
  const path = require('path');
  const FILE = path.join(__dirname, 'data', 'game-aliases.json');
  let custom = {};
  try { custom = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
  const arrKey = (g) => Object.keys(g).find((k) => Array.isArray(g[k]));
  const nameOf = (g) => g.name || g.title || Object.values(g).find((v) => typeof v === 'string') || '?';
  const addAlias = (g, a) => {
    const k = arrKey(g) || 'aliases'; if (!g[k]) g[k] = [];
    for (const v of [a, a.toLowerCase()]) if (!g[k].includes(v)) g[k].push(v);
  };
  const nz = (x) => String(x).toLowerCase().replace(/[™®©\s\u3164:：\-–—_.,'’!?！？()（）\[\]&]+/g, '');
  const find2 = (t) => findGame(t) || (() => { const q = nz(t); if (q.length < 3) return null;
    return GAME_DB.find((g) => (g[arrKey(g)] || []).some((a) => nz(a).includes(q))) || null; })();
  let n = 0;
  for (const [title, list] of Object.entries(SLANG)) {
    const g = findGame(title); if (!g) continue;
    for (const a of list) { const hit = findGame(a); if (!hit) { addAlias(g, a); n++; } }
  }
  for (const [a, v] of Object.entries(custom)) {
    const title = typeof v === 'string' ? v : v.title;
    let g = findGame(title);
    if (!g && v && typeof v === 'object' && v.url) {   // GAME_URL_REG: URL로 등록한 게임 복원
      g = { name: title, steamName: title, url: v.url, image: v.image || null, aliases: [title, title.toLowerCase(), title.split(' ').join('\u3164')] };
      GAME_DB.push(g);
    }
    if (g) { addAlias(g, a); n++; }
  }
  console.log(`[game-slang] 별명 ${n}개 적용`);

  client.on('messageCreate', async (m) => {
    if (m.author?.bot || m.webhookId) return;
    const c = (m.content || '').trim();
    const cm = c.match(/^!(게임별명|ゲーム別名|gamealias)(?:\s+([\s\S]+))?$/i); if (!cm) return;
    const R = (t) => m.reply({ content: t, allowedMentions: { repliedUser: false } }).catch(() => {});
    const arg = (cm[2] || '').trim();
    const add = arg.match(/^(.+?)\s*=\s*(.+)$/) || arg.match(/^(.+?)\s+(https?:\/\/store\.steampowered\.com\/app\/\d+\S*)$/);   // GAME_URL_NOEQ
    const del = arg.match(/^(삭제|削除|del)\s+(.+)$/i);
    if (add) {
      const a = add[1].trim().replace(/^["'“”]|["'“”]$/g, ''), title = add[2].trim().replace(/^["'“”]|["'“”]$/g, '');
      let g = find2(title);
      const su = title.match(/store\.steampowered\.com\/app\/(\d+)/);   // GAME_URL_REG: 값이 스팀 URL이면 새 게임으로 등록
      if (su) {
        g = GAME_DB.find((x) => String(x.url || '').includes(`/app/${su[1]}`)) || null;
        if (!g) {
          let nm = a;
          try { const d = (await (await fetch(`https://store.steampowered.com/api/appdetails?appids=${su[1]}&l=english&filters=basic`)).json())[su[1]]?.data; if (d?.name) nm = d.name; } catch {}
          g = { name: nm, steamName: nm, url: `https://store.steampowered.com/app/${su[1]}/`, image: `https://cdn.akamai.steamstatic.com/steam/apps/${su[1]}/header.jpg`,
            aliases: [nm, nm.toLowerCase(), nm.split(' ').join('\u3164')] };
          GAME_DB.push(g);
        }
      }
      if (!g) return R(`❌ 목록에 없는 게임 / 見つかりません: ${title}\n-# 스팀 URL로 등록 가능 / SteamのURLで登録可: \`!게임별명 이름 https://store.steampowered.com/app/숫자/\``);
      const hit = findGame(a);
      if (hit && hit !== g) return R(`❌ 이미 다른 게임 별명임 / 別のゲームで使用中: ${a} → ${nameOf(hit)}`);
      addAlias(g, a); custom[a] = su ? { title: nameOf(g), url: g.url, image: g.image } : nameOf(g);
      fs.writeFileSync(FILE, JSON.stringify(custom, null, 1));
      return R(`✅ ${a} → **${nameOf(g)}**`);
    }
    if (del) {
      const a = del[2].trim(); if (!custom[a]) return R(`❌ 직접 등록한 별명만 삭제 가능 / 手動登録のみ削除可: ${a}`);
      const g = findGame(typeof custom[a] === 'string' ? custom[a] : custom[a].title); const k = g && arrKey(g);
      if (k) g[k] = g[k].filter((x) => x !== a && x !== a.toLowerCase());
      delete custom[a]; fs.writeFileSync(FILE, JSON.stringify(custom, null, 1));
      return R(`🗑️ 삭제 / 削除: ${a}`);
    }
    if (arg) { const g = find2(arg); return R(g ? `🎮 **${nameOf(g)}**\n-# ${(g[arrKey(g)] || []).join(', ')}` : `❌ 못 찾음 / 見つかりません: ${arg}`); }
    return R('🎮 **게임 별명 / ゲーム別名**\n`!게임별명 레식 = Rainbow Six Siege` 추가/追加\n`!게임별명 덤스터갱 https://store.steampowered.com/app/2870790/` 새 게임/新規登録\n`!게임별명 레식` 확인/確認\n`!게임별명 삭제 레식` 삭제/削除\n' +
      `-# 직접 등록 ${Object.keys(custom).length}개 / 手動登録`);
  });
}

// ───────── GAME_SLANG2: 줄임말 추가분 + 애매한 것 정리 ─────────
{
  const MORE = {
    'Project Zomboid': ['프좀', '프로젝트좀보이드', 'pz', 'PZ'],
    'PUBG: BATTLEGROUNDS': ['펍지', '배틀그라운드'],
    'Apex Legends': ['에이펙'],
    "Tom Clancy's Rainbow Six Siege": ['레식스', '시즈', 'R6'],
    'Grand Theft Auto V Legacy': ['지타', '지타5', 'gta온라인', 'GTAオンライン'],
    'Grand Theft Auto V Enhanced': ['지타', '지타5', 'gta온라인', 'GTAオンライン'],
    'Monster Hunter Wilds': ['몬와', '몬헌와', 'MHWs'],
    'Monster Hunter Rise': ['몬라', '몬헌라', '선브'],
    "Don't Starve Together": ['돈스투', '돈굶'],
    'Lethal Company': ['리컴'],
    'HELLDIVERS 2': ['ヘルダイバーズ'],
    "Baldur's Gate 3": ['バルダーズ', 'BG3'],
    'Stardew Valley': ['スタバレ'],
    'Valheim': ['발헤'],
    'The Forest': ['더포'],
    'Sons Of The Forest': ['포레스트2', '선포'],
    'Content Warning': ['콘워'],
    'Fall Guys': ['폴가'],
    "Garry's Mod": ['게모', '개리모드', '개모'],
    'Warframe': ['워프'],
    'Path of Exile': ['패스오브엑자일'],
    'Factorio': ['팩토'],
    'Schedule I': ['스케원'],
    'Pummel Party': ['퍼멜'],
    'Supermarket Together': ['슈마투'],
    'Marvel Rivals': ['마블라'],
    '7 Days to Die': ['7데이즈', '7dtd', 'セブンデイズ'],
    'Dead by Daylight': ['데드바이데이라이트', 'DbD'],
    'Dying Light': ['다라'],
    'Dying Light 2 Stay Human': ['다잉라이트2', '다라2', 'ダイイングライト2'],
    'Goose Goose Duck': ['구구덕', '거위게임', 'グースグースダック', 'ググダ'],
    'Human Fall Flat': ['휴폴플', '휴먼폴플랫', 'ヒューマンフォールフラット', 'ヒューマン'],
    'Ultimate Chicken Horse': ['얼치호', '얼티밋치킨호스', 'アルチキ'],
    'PICO PARK': ['피코파크', '피코', 'ピコパーク'],
    'PICO PARK 2': ['피코파크2', '피코2', 'ピコパーク2'],
    'Gang Beasts': ['갱비스트', 'ギャングビースト'],
    'Party Animals': ['파티애니멀즈', '파애', 'パーティーアニマルズ', 'パティアニ'],
    'Unrailed!': ['언레일드', 'アンレイルド'],
    'Street Fighter 6': ['스파6', '스파', 'スト6', 'SF6'],
    'TEKKEN 8': ['철권', '철권8', '鉄拳', '鉄拳8'],
    'Bloons TD 6': ['블룬스', '블룬', 'btd6', 'BTD6', 'ブルーンズ'],
    'Cuphead': ['컵헤드', 'カップヘッド'],
    'Portal 2': ['포탈2', '포탈', 'ポータル2'],
    'Borderlands 2': ['보더랜드2', '보랜2', 'ボダラン2'],
    'Borderlands 3': ['보더랜드3', '보랜3', 'ボダラン3'],
    'Diablo IV': ['디아4', '디아블로4', 'ディアブロ4', 'D4'],
    'Overwatch 2': ['오버워치', '옵치', 'オバウォ', 'OW2', 'ow2'],
    'THE FINALS': ['더파이널스', '파이널스', 'ファイナルズ'],
    'V Rising': ['브이라이징', 'ブイライジング'],
    'Core Keeper': ['코어키퍼', 'コアキーパー'],
    'Killing Floor 2': ['킬플', '킬플2', '킬링플로어', 'キリングフロア'],
    'Back 4 Blood': ['백포블', 'バック4ブラッド'],
    'World War Z': ['월드워z', 'wwz', 'WWZ'],
    'Warhammer: Vermintide 2': ['버민타이드', '버민', 'ヴァーミンタイド'],
    'Warhammer 40,000: Darktide': ['다크타이드', 'ダークタイド'],
    'Lethal League Blaze': ['리썰리그'],
    'Dead Island 2': ['데드아일랜드2', '데아2'],
    'Muck': ['머크'],
    'Phasmophobia': ['파스모포'],
  };
  const REMOVE = ['カンスト2', 'チーフォ', '발게3', '골위프', '로오레', 'オバクク', '페데2', 'フォルガイ'];
  const arrKey = (g) => Object.keys(g).find((k) => Array.isArray(g[k]));
  for (const g of GAME_DB) { const k = arrKey(g); if (k) g[k] = g[k].filter((a) => !REMOVE.includes(a)); }
  let n = 0;
  for (const [title, list] of Object.entries(MORE)) {
    const g = findGame(title); if (!g) continue;
    const k = arrKey(g) || 'aliases'; if (!g[k]) g[k] = [];
    for (const a of list) for (const v of [a, a.toLowerCase()]) if (!findGame(v) && !g[k].includes(v)) { g[k].push(v); n++; }
  }
  console.log(`[game-slang2] 별명 ${n}개 추가`);
}
require('./member-count')(client);
require('./welcome')(client); // WELCOME
require('./tsukkomi')(client); // TSUKKOMI: 자유채팅 가끔 츳코미
require('./fun')(client); // FUN: 환율·생일·멤버 수 돌파 축하
require('./gate')(client); // CARL_MOVE: 입장 인사·국적 리액션 롤 (칼봇에서 옮김)
// FORUM_TITLE_TR: 포럼 포스트 제목이 한 언어로만 쓰였으면 '원래 제목 / 번역' 으로 바꿈 (본문은 평소 번역처럼 포스트 안에 번역 글)
//   봇에 그 포럼의 '스레드 관리' 권한 필요. 제목에 한글·가나가 이미 둘 다 있으면 안 건드림
client.on('threadCreate', async (th, isNew) => {
  try {
    if (!isNew || th.parent?.type !== 15 || th.ownerId === client.user.id) return;   // 15 = 포럼 채널
    const name = th.name.trim();
    if (/[가-힣]/.test(name) && /[ぁ-んァ-ヶ]/.test(name)) return;
    const tl = detectTargetLang(name);
    if (!tl) return;
    const tr = (await translate(name, tl).catch(() => '')).replace(/\s+/g, ' ').trim();
    if (!tr || tr === name) return;
    const next = `${name} / ${tr}`.slice(0, 100);
    await new Promise((r) => setTimeout(r, 3000));   // 모집 카드 처리(제목 읽기)가 먼저 끝나게
    await th.setName(next, '제목 번역');
    console.log('[forum] 제목 번역');
  } catch (e) { console.error('[forum] 제목 번역 실패 (스레드 관리 권한 확인)', e.message); }
});
// PARTY_FORUM: 사람이 모집 포럼에 직접 포스트를 올리면, 제목·본문을 읽고 포스트 안에 모집 카드(✅/❌)를 닮
client.on('threadCreate', async (th, isNew) => {
  try {
    if (!isNew || !PARTY_FORUM() || th.parentId !== PARTY_FORUM() || th.ownerId === client.user.id) return;
    const name0 = th.name.trim();   // 제목 번역(FORUM_TITLE_TR)으로 이름이 바뀌기 전 원래 제목
    let starter = null;
    for (let i = 0; i < 5 && !starter; i++) {
      starter = await th.fetchStarterMessage().catch(() => null);
      if (!starter) await new Promise((r) => setTimeout(r, 1500));
    }
    if (!starter || starter.author?.bot) return;
    const name = name0, body = (starter.content || '').trim();
    const nl = nlParty(`${name} ${body} 모집`, (t) => !!findGame(t));
    const mm = nl && nl.match(/^!파티\s+(?:(\S+)\s+)??(?:(\d{1,2}:\d{2})\s+)?"([^"]+)"(?:\s+(\d{1,2}))?/);
    const title = mm && findGame(mm[3]) ? mm[3] : name;   // 아는 게임이면 그 이름, 아니면 포스트 제목 그대로
    const cmd = `!파티 ${[mm?.[1], mm?.[2], `"${title}"`, mm?.[4]].filter(Boolean).join(' ')}${body ? ' ' + body : ''}`;
    console.log('[party] 포럼 포스트 →', cmd);
    const proxy = Object.create(starter, {
      content: { value: cmd, writable: true },
      delete: { value: async () => {} },   // 사람 글(포스트 본문)은 지우지 않음
      _partyThread: { value: true },
    });
    await handleCommand(proxy);
  } catch (e) { console.error('[party] 포럼 포스트 처리 실패', e.message); }
});
require('./party-archive')(client, () => ({   // PARTY_ARCHIVE: 끝난 모집글 → '지난 모집' 한 줄 기록 후 삭제
  channels: (process.env.PARTY_CHANNELS || '').split(',').map((x) => x.trim()).filter(Boolean).concat(db.parties.filter((p) => !p.forum).map((p) => p.channelId)).filter((x, i, a) => a.indexOf(x) === i),   // 포럼 포스트는 정리 안 함
  ids: db.parties.map((p) => p.id),
}));
// require('./music')(client); // MUSIC_OFF: 노래 재생은 꺼둠 (2026-12-02, 오라클 IP가 유튜브 봇 판정에 계속 걸려서). music.js는 남겨둠
require('./voice-status')(client); // VOICE_STATUS: 음성 채널 상태에 하는 게임 표시
require('./log')(client); // LOG_MOVE: 서버 로그 (칼봇 대신)
require('./voice-tr')(client, { tRules, tts }); // VOICE_TR: 음성 채팅 실시간 통역 (시험판, `!통역`)
// OVERLAY_TR: 오버레이에서 보낸 글도 평소 글처럼 번역 (웹훅 글이라 messageCreate 에서는 건너뛰므로 중계 모듈이 직접 부름)
client.overlayTranslate = async (msg, content) => {
  const id = msg.channel.id;
  if (TRANSLATE_CHANNELS.length > 0 && !TRANSLATE_CHANNELS.includes(id)) return;
  if (CLIP_ONLY_CHANNELS.includes(id) || BOOTH_ONLY_CHANNELS.includes(id) || TTS_CHANNELS.includes(id)) return;
  if (!content || content.startsWith("!")) return;
  await trPost(msg, content);
};
// MC_TR: 마크 서버(KurumaCore) 채팅 번역 — 중계 WebSocket 으로 들어온 글을 평소 번역 파이프라인(GPT→DeepL)으로
client.mcTranslate = async (text) => {
  const tl = detectTargetLang(text);
  if (!tl) return null;
  return { target: tl, text: await translate(text, tl) };
};
require('./overlay-relay')(client); // OVERLAY: 데스크톱 오버레이 중계 (OVERLAY_PORT 있을 때만)
// ASK_OFF: 주인 요청으로 GPT 질문 기능 끔 (GPT는 번역만). 다시 켜려면 아래 주석 해제
// require('./ask')(client);   // "야 쿠루마 ~" 질문
// POSSESS: 빙의 펫 (possess/ 폴더는 서버에만 있고 저장소엔 없음 — PC의 deploy-possess.bat로 올림). 폴더가 없으면 그냥 건너뜀
try {
  if (fs.existsSync(require('path').join(__dirname, 'possess'))) require('./possess').register(client);
} catch (e) { console.error('[possess] 불러오기 실패:', e.message); }
require('./fullwidth-cmd')(client); // FW_CMD: 전각 '！' 명령어도 인식 (맨 마지막에 등록해야 가장 먼저 실행됨)
