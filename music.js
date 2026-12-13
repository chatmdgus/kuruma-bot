// music.js — 음성 채널에서 유튜브 노래 재생 (MUSIC)
// 필요: 서버 ~/bin/yt-dlp + ~/bin/deno (scripts/install-music.sh 한 번 실행). ffmpeg·@discordjs/voice는 TTS 것 그대로 씀
// 음성 연결은 tts.js와 같이 씀: TTS 읽는 동안 노래는 잠깐 멈췄다가 TTS 끝나면 이어서 재생
// .env(선택): YTDLP_PATH, DENO_PATH, YTDLP_COOKIES(유튜브가 서버를 봇으로 막을 때 쿠키 파일 경로), MUSIC_VOLUME(기본 0.2, `!볼륨`으로 바꾸면 서버별로 ~/.kuruma-music.json에 저장),
//            MUSIC_MAX_QUEUE(기본 100), MUSIC_MAX_SEC(한 곡 최대 길이, 기본 3시간), MUSIC_PLAYLIST_MAX(기본 50)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const {
  createAudioPlayer, createAudioResource, StreamType, AudioPlayerStatus, NoSubscriberBehavior, getVoiceConnection,
  joinVoiceChannel, entersState, VoiceConnectionStatus,
} = require('@discordjs/voice');
const tts = require('./tts');
const { bi } = require('./kuruma-say');

const BIN = path.join(os.homedir(), 'bin');
const YTDLP = process.env.YTDLP_PATH || path.join(BIN, 'yt-dlp');
const DENO = process.env.DENO_PATH || path.join(BIN, 'deno');
const COOKIES = process.env.YTDLP_COOKIES || '';
// MUSIC_VOLSCALE: !볼륨 100 = 실제 배율 VOL_MAX(기본 0.02). 예전 '!볼륨 1'(0.01)이 이제 '!볼륨 50'. 더 크게 하고 싶으면 .env MUSIC_VOL_MAX
const VOL_MAX = Number(process.env.MUSIC_VOL_MAX || 0.02);
const VOLUME = Math.min(Number(process.env.MUSIC_VOLUME || VOL_MAX / 2), VOL_MAX);
// MUSIC_VOL: !볼륨 으로 바꾼 값 (서버별, 재시작해도 유지)
const VOL_FILE = path.join(os.homedir(), '.kuruma-music.json');
let volSaved = {};
try { volSaved = JSON.parse(fs.readFileSync(VOL_FILE, 'utf8')).volume || {}; } catch {}
const saveVol = () => { try { fs.writeFileSync(VOL_FILE, JSON.stringify({ volume: volSaved })); } catch (e) { console.error('[music] 볼륨 저장 실패', e.message); } };
const MAX_QUEUE = Number(process.env.MUSIC_MAX_QUEUE || 100);
const MAX_SEC = Number(process.env.MUSIC_MAX_SEC || 3 * 3600);
const PLAYLIST_MAX = Number(process.env.MUSIC_PLAYLIST_MAX || 50);
// MUSIC_BOT: .env DISCORD_TOKEN_MUSIC 이 있으면 노래는 전용 봇 계정으로 틈 → 차봇(TTS·빙의)과 음성 연결이 완전히 따로 (다른 채널에서 동시에 가능)
//            없으면 지금처럼 차봇이 TTS와 연결을 같이 씀
const MUSIC_TOKEN = process.env.DISCORD_TOKEN_MUSIC || '';
const SOLO = !!MUSIC_TOKEN;
const GROUP = SOLO ? 'music' : 'default';   // @discordjs/voice 연결 묶음 (봇 계정마다 따로)
let mclient = null;
// MUSIC_CH: 노래는 이 채널에서만 (.env MUSIC_CHANNELS, 쉼표로 여러 개, 'all'이면 제한 없음)
//   음성 채널이면 그 음성 채널(과 그 채널 채팅)에서만, 텍스트 채널이면 거기서 친 명령만 받음
const MUSIC_CHANNELS = (process.env.MUSIC_CHANNELS || '1573656319368495154').split(',').map((x) => x.trim()).filter(Boolean);
const ANY_CH = MUSIC_CHANNELS.includes('all');
const conn = (guildId) => getVoiceConnection(guildId, GROUP);

const CMD = {
  play: ['!재생', '!再生', '!play', '!p'],
  skip: ['!스킵', '!スキップ', '!skip'],
  stop: ['!정지', '!停止', '!stop'],
  queue: ['!큐', '!대기열', '!キュー', '!queue'],
  pause: ['!일시정지', '!一時停止', '!pause'],
  resume: ['!재개', '!再開', '!resume'],
  np: ['!지금곡', '!今の曲', '!np'],
  volume: ['!볼륨', '!音量', '!ボリューム', '!volume', '!vol'],
  shuffle: ['!셔플', '!シャッフル', '!shuffle'],
};
const CMD_OF = new Map(Object.entries(CMD).flatMap(([k, v]) => v.map((c) => [c, k])));

// ───────── yt-dlp ─────────
function baseArgs() {
  const a = ['--ignore-config', '--no-warnings'];
  if (fs.existsSync(DENO)) a.push('--js-runtimes', `deno:${DENO}`);
  if (COOKIES && fs.existsSync(COOKIES)) {
    // MUSIC_COOKIE_SYNC: 매번 임시 복사본을 넘기고, 끝난 뒤 로그인 쿠키가 살아 있을 때만 원본에 되돌려 씀
    //   (유튜브가 주기적으로 갱신해 주는 쿠키는 이어받고, 봇 판정으로 지워진 쿠키는 원본을 망가뜨리지 않게)
    const tmp = path.join(os.tmpdir(), `yt-cookies-${process.pid}-${++ckSeq}.txt`);
    try { fs.copyFileSync(COOKIES, tmp); fs.chmodSync(tmp, 0o600); a.push('--cookies', tmp); a.cookieTmp = tmp; } catch { a.push('--cookies', COOKIES); }
  }
  return a;
}
let ckSeq = 0;
const AUTH_COOKIE = /\t(__Secure-3PSID|__Secure-1PSID|SAPISID|LOGIN_INFO)\t/;
function syncCookies(tmp, ok = true) {
  if (!tmp) return;
  try {
    if (ok) {
      const nu = fs.readFileSync(tmp, 'utf8'), old = fs.readFileSync(COOKIES, 'utf8');
      if (nu !== old && AUTH_COOKIE.test(nu) && nu.length >= old.length * 0.7) {
        fs.writeFileSync(COOKIES + '.new', nu, { mode: 0o600 }); fs.renameSync(COOKIES + '.new', COOKIES);
      }
    }
  } catch {} finally { fs.unlink(tmp, () => {}); }
}
const FORMAT = 'bestaudio[acodec=opus]/bestaudio/best';
const DIRECT_TTL = 4 * 3600e3;   // 유튜브 음원 주소는 6시간쯤 유효 → 4시간까지만 씀
const freshDirect = (t) => (t.direct && Date.now() - t.direct.at < DIRECT_TTL ? t.direct.url : null);
async function resolveLazy(t) {   // MUSIC_SVC_LIST: 스포티파이 등 목록의 곡은 차례가 올 때 유튜브에서 찾음
  if (t.url || !t.query) return;
  const r = await resolveTracks(t.query);
  if (!r.length) throw new Error('못 찾음');
  t.url = r[0].url; t.direct = r[0].direct; if (!t.duration) t.duration = r[0].duration;
}
async function fetchDirect(t, low = true) {   // 다음 곡 음원 주소 미리 받기
  if (!t || freshDirect(t) || t.fetching) return;   // MUSIC_QGUARD: 5초 사이에 다음 곡이 빠지면 t가 없음
  t.fetching = true;
  try {
    if (!t.url) { await resolveLazy(t); return; }
    const u = (await run(['-f', FORMAT, '-O', 'url', '--no-playlist', t.url], 60e3, low)).trim().split('\n').pop();
    if (/^https?:\/\//.test(u)) t.direct = { url: u, at: Date.now() };
  } catch (e) { console.error('[music] 미리 받기 실패', t.url, (e.stderr || e.message).split('\n').filter(Boolean).pop()); }
  finally { t.fetching = false; }
}
const hasYtdlp = () => { try { fs.accessSync(YTDLP, fs.constants.X_OK); return true; } catch { return false; } };

function run(args, timeout = 40e3, low = false) {
  const [cmd, pre] = low ? ['nice', ['-n', '10', YTDLP]] : [YTDLP, []];   // 미리 받기는 낮은 우선순위로 (재생 중인 곡이 안 끊기게)
  return new Promise((resolve, reject) => {
    const ba = baseArgs();
    execFile(cmd, [...pre, ...ba, ...args], { timeout, maxBuffer: 16 * 1024 * 1024 }, (err, out, errOut) => {
      syncCookies(ba.cookieTmp, !/not a bot|Sign in to confirm/i.test(String(errOut || '')));
      if (err) { err.stderr = String(errOut || ''); return reject(err); }
      resolve(String(out));
    });
  });
}

// MUSIC_YT_ONLY: 링크는 유튜브·유튜브 뮤직만 (다른 주소로 서버가 접속하지 않게)
// MUSIC_WRAP: 유튜브 영상을 감싼 다른 사이트 링크 → 유튜브 주소로 바꿈 (그 사이트에는 접속 안 하고 주소에서 영상 ID만 꺼냄)
//   youplayer.co.kr/s/ytb/<ID>, youtube-nocookie.com/embed/<ID>, youtube.com/shorts·live·embed/<ID>
function toYoutube(u) {
  let url; try { url = new URL(u); } catch { return u; }
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  const id = (re) => (url.pathname.match(re) || [])[1];
  let v = null;
  if (/^youplayer\.co\.kr$/.test(host)) v = id(/\/ytb\/([\w-]{11})(?:\/|$)/);
  else if (/^youtube-nocookie\.com$/.test(host)) v = id(/\/embed\/([\w-]{11})/);
  else if (/^(m\.|music\.)?youtube\.com$/.test(host)) v = id(/^\/(?:shorts|live|embed)\/([\w-]{11})/);
  return v ? `https://www.youtube.com/watch?v=${v}` : u;
}

function isYoutubeUrl(u) {
  try {
    const url = new URL(u);
    return /^https?:$/.test(url.protocol) && /^((www|m|music)\.)?youtube\.com$|^youtu\.be$/i.test(url.hostname);
  } catch { return false; }
}

function isPlaylistUrl(u) {
  try {
    const url = new URL(u);
    if (/soundcloud\.com$/i.test(url.hostname) && /\/sets\//.test(url.pathname)) return true;   // 사클 재생목록
    if (/bandcamp\.com$/i.test(url.hostname) && /^\/album\//.test(url.pathname)) return true;      // 밴드캠프 앨범
    // MUSIC_LIST: 유튜브·유튜브 뮤직은 list= 가 있으면 재생목록·믹스 통째로 (v= 가 있으면 그 곡부터). 나만 보기(비공개) 목록은 못 읽음
    const list = url.searchParams.get('list') || '';
    return !!list && !/^(WL|LL|LM)$/.test(list);
  } catch { return false; }
}

// MUSIC_SITES: 유튜브 말고 yt-dlp로 바로 트는 사이트 (이 주소들만 허용)
const DIRECT_HOSTS = /(^|\.)(soundcloud\.com|nicovideo\.jp|nico\.ms|bandcamp\.com|bilibili\.com|b23\.tv|twitch\.tv)$/i;
const isDirectSite = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && DIRECT_HOSTS.test(x.hostname); } catch { return false; } };

// MUSIC_SVC: 스포티파이·애플 뮤직·멜론 링크 → 페이지에서 곡 제목·가수만 읽어서 유튜브에서 같은 곡 검색 (음원은 DRM이라 직접 못 틂)
const SVC = [
  { name: 'Spotify', host: /(^|\.)(open\.spotify\.com|spotify\.link)$/i },
  { name: 'Apple Music', host: /(^|\.)(music\.apple\.com)$/i },
  { name: 'Melon', host: /(^|\.)(melon\.com|kko\.to|melon\.link)$/i },
];
const svcOf = (u) => { try { const h = new URL(u).hostname; return SVC.find((x) => x.host.test(h)) || null; } catch { return null; } };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
async function fetchSvcPage(u) {   // 리다이렉트는 위 서비스 주소로만 따라감 (다른 곳으로 새지 않게)
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': UA, 'accept-language': 'ko,ja;q=0.8,en;q=0.6' }, signal: AbortSignal.timeout(8000) });
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) {
      const next = new URL(loc, u).href;
      if (!svcOf(next)) throw new Error('다른 사이트로 넘어감');
      u = next; continue;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.text()).slice(0, 500000);
  }
  throw new Error('리다이렉트가 너무 많음');
}
const unent = (x) => String(x || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/[\u200e\u200f\u200b]/g, '').trim();
function metaOf(html, key) {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)`, 'i'))
    || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, 'i'));
  return unent(a?.[1]);
}
function songQuery(svc, html) {
  const title = unent((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1]);
  const ogt = metaOf(html, 'og:title'), ogd = metaOf(html, 'og:description');
  let m;
  if (svc === 'Spotify') {
    if ((m = title.match(/^(.+?) - (?:song|single|ep)(?: and lyrics)? by (.+?) \| Spotify$/i))) return `${m[2]} ${m[1]}`;
    if (ogt && ogd) return `${ogd.split('·')[0].trim()} ${ogt}`;   // og:description = '가수 · 곡 · 2020'
  }
  if (svc === 'Apple Music' && (m = (ogt || title).match(/^(.+?)(?: - Song by | by |\s*-\s*)(.+?)(?: on Apple Music| - Apple Music)?$/i))) return `${m[2]} ${m[1]}`;
  return [ogt, ogd.length < 80 ? ogd : ''].filter(Boolean).join(' ') || title;   // 멜론 등: 제목·설명 그대로
}
function svcIsList(name, u) {
  let x; try { x = new URL(u); } catch { return false; }
  if (name === 'Spotify') return /\/(playlist|album)\//.test(x.pathname);
  if (name === 'Apple Music') return /\/(playlist|album)\//.test(x.pathname) && !x.searchParams.has('i');
  if (name === 'Melon') return /playlist|plylst|album|chart|dj\//i.test(x.pathname + x.search);
  return false;   // 짧은 링크(kko.to·spotify.link)는 한 곡으로 처리
}
async function svcList(name, u) {
  const out = [];
  const add = (title, artist, dur) => { title = unent(title); artist = unent(artist || ''); if (title) out.push({ title: artist ? `${artist} - ${title}` : title, query: cleanQuery(`${artist} ${title}`), duration: Number(dur) || 0 }); };
  if (name === 'Spotify') {   // embed 페이지 안 __NEXT_DATA__ 의 trackList (API 키 없이 최대 100곡)
    const m = new URL(u).pathname.match(/\/(playlist|album)\/([A-Za-z0-9]+)/);
    const html = await fetchSvcPage(`https://open.spotify.com/embed/${m[1]}/${m[2]}`);
    const j = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    let list = [];
    try { list = JSON.parse(j[1]).props.pageProps.state.data.entity.trackList || []; } catch {}
    for (const t of list) add(t.title, t.subtitle, (t.duration || 0) / 1000);
    if (!out.length) for (const mm of html.matchAll(/"title":"((?:[^"\\]|\\.)+)","subtitle":"((?:[^"\\]|\\.)+)"/g)) add(JSON.parse(`"${mm[1]}"`), JSON.parse(`"${mm[2]}"`));
  } else if (name === 'Apple Music') {   // JSON-LD 의 track 목록
    const html = await fetchSvcPage(u);
    for (const sc of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
      let d; try { d = JSON.parse(sc[1]); } catch { continue; }
      const tracks = d.track || d.tracks || d?.mainEntity?.track || [];
      const byAll = d.byArtist?.name || (Array.isArray(d.byArtist) ? d.byArtist[0]?.name : '');
      for (const t of [].concat(tracks)) add(t.name, t.byArtist?.name || (Array.isArray(t.byArtist) ? t.byArtist[0]?.name : '') || byAll);
    }
  } else if (name === 'Melon') {   // 표의 '곡명 재생' / '아티스트 - 페이지 이동' 링크 제목
    const html = await fetchSvcPage(u);
    const titles = [...html.matchAll(/title="([^"]+?) 재생"/g)].map((x) => x[1]).filter((x) => !/^(전체|선택)/.test(x));
    const artists = [...html.matchAll(/goArtistDetail\([^)]*\)[^>]*title="([^"]+?) - 페이지 이동"/g)].map((x) => x[1]);
    titles.forEach((t, i) => add(t, artists[i] || ''));
  }
  return out;
}
const cleanQuery = (q) => q.replace(/\b(Spotify|Apple Music|Melon)\b|멜론|song and lyrics by|on Apple Music|Song by/gi, ' ')
  .replace(/[|·•/\\\-–—]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

// 검색어/링크 → [{ title, url, duration }]
// MUSIC_SEARCH2: 제목 검색은 먼저 유튜브 뮤직 '노래' 탭에서 찾음 → 라이브·직캠 말고 음원(공식 오디오)이 먼저 나옴
//   '라이브·커버·MV·가사' 같은 말이 들어가면 일반 유튜브 검색 (그런 영상을 찾는 거니까). 유튜브 뮤직에서 못 찾으면 일반 검색으로
const WANT_VIDEO = /라이브|live|ライブ|커버|cover|カバー|직캠|fancam|무대|stage|remix|리믹스|\bmv\b|뮤비|뮤직비디오|가사|lyrics|歌詞|\d+\s*시간|hour|플리|playlist|모음|메들리|medley/i;
async function resolveTracks(q) {
  const isUrl = /^https?:\/\//i.test(q);
  if (!isUrl && !WANT_VIDEO.test(q)) {
    try {
      const r = await resolveRaw(`https://music.youtube.com/search?q=${encodeURIComponent(q)}#songs`, false, ['-I', '1']);
      if (r.length) return r;
    } catch (e) {
      const msg = e.stderr || e.message || '';
      if (/not a bot|Sign in to confirm/i.test(msg)) throw e;   // 봇 판정이면 일반 검색도 똑같이 막힘
      console.error('[music] 유튜브 뮤직 검색 실패 → 일반 검색', msg.split('\n').filter(Boolean).pop());
    }
  }
  const pl = isUrl && isPlaylistUrl(q);
  let r = await resolveRaw(isUrl ? q : `ytsearch1:${q}`, pl);
  if (pl) {   // v= 곡부터 시작
    let v = null; try { v = new URL(q).searchParams.get('v'); } catch {}
    const i = v ? r.findIndex((t) => t.url.endsWith(`v=${v}`)) : -1;
    if (i > 0) r = r.slice(i);
  }
  return r;
}
async function resolveRaw(target, playlist, extra = ['--no-playlist']) {
  // MUSIC_FAST: 한 곡(검색·링크)은 여기서 음원 주소까지 한 번에 받아둠 → 재생할 때 유튜브 해독을 또 안 함
  const args = playlist
    ? ['--flat-playlist', '-O', '%(.{id,title,duration,webpage_url,url,ie_key,extractor_key})j', '--playlist-end', String(PLAYLIST_MAX)]
    : ['-f', FORMAT, '-O', '%(.{id,title,duration,webpage_url,url,ie_key,extractor_key})j', ...extra];
  const out = await run([...args, target]);
  const list = [];
  for (const line of out.split('\n')) {
    if (!line.trim()) continue;
    let j; try { j = JSON.parse(line); } catch { continue; }
    const yt = /youtube/i.test(j.ie_key || j.extractor_key || '') || (/^[\w-]{11}$/.test(j.id || '') && !j.webpage_url);
    const url = yt && j.id ? `https://www.youtube.com/watch?v=${j.id}` : (j.webpage_url || j.url);
    if (!url) continue;
    const direct = !playlist && /^https?:\/\//.test(j.url || '') && j.url !== j.webpage_url ? { url: j.url, at: Date.now() } : null;
    list.push({ title: j.title || url, url, duration: Number(j.duration) || 0, direct });
  }
  return list;
}

function errHint(text) {
  const t = String(text || '');
  if (/confirm you.?re not a bot|Sign in to confirm/i.test(t)) return bi('유튜브가 서버를 봇으로 막음 (쿠키 설정 필요)', 'YouTubeにボット判定された（Cookie設定が必要）');
  if (/age|inappropriate/i.test(t) && /sign in/i.test(t)) return bi('연령 제한 영상이라 못 틈', '年齢制限の動画なので再生できない');
  if (/Private video|Video unavailable|not available|removed/i.test(t)) return bi('재생할 수 없는 영상', '再生できない動画');
  if (/timed out|ETIMEDOUT|killed/i.test(t)) return bi('유튜브 응답이 너무 느림', 'YouTubeの応答が遅すぎる');
  const line = t.split('\n').find((l) => /ERROR/.test(l)) || t.split('\n').find(Boolean) || '';
  return bi('재생 실패', '再生失敗') + (line ? `\n-# \`${line.replace(/`/g, "'").slice(0, 150)}\`` : '');
}

function startStream(url, { volume = VOLUME, seek = 0, direct = null } = {}) {
  const ss = seek > 1 ? ['-ss', String(Math.floor(seek))] : [];
  const out = ['-vn', '-af', `volume=${volume}`, '-f', 'ogg', '-c:a', 'libopus', '-compression_level', String(process.env.MUSIC_OPUS_LEVEL || 3), '-frame_duration', '20', '-ar', '48000', '-ac', '2', '-b:a', '96k', 'pipe:1'];   // MUSIC_CPU: 서버 CPU가 약해서 인코딩 가볍게 (기본 10 → 3)
  if (direct) {   // MUSIC_FAST: 받아둔 음원 주소를 ffmpeg가 바로 읽음 (yt-dlp 안 거침, 끊기면 이어받기)
    const f = spawn('ffmpeg', ['-loglevel', 'error', '-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5', ...ss, '-i', direct, ...out]);
    let err = '', onData = null;
    f.stdout.once('data', () => onData?.());
    f.stderr.on('data', (d) => { err = (err + d).slice(-3000); });
    f.stdout.on('error', () => {});
    f.on('error', (e) => { err += `\nffmpeg: ${e.message}`; });
    return {
      direct: true, stream: f.stdout, err: () => err, onData(fn) { onData = fn; },
      kill() { if (f.exitCode === null && !f.killed) { try { f.kill('SIGKILL'); } catch {} } },
    };
  }
  const ba = baseArgs();
  const y = spawn(YTDLP, [...ba, '-q', '--no-progress', '--no-playlist', '-f', FORMAT, '-o', '-', url]);
  y.on('close', (code) => syncCookies(ba.cookieTmp, code === 0));
  const f = spawn('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', ...ss, ...out]);
  let err = '', onData = null;
  y.stdout.once('data', () => onData?.());
  y.stderr.on('data', (d) => { err = (err + d).slice(-3000); });
  f.stderr.on('data', () => {});
  y.stdout.on('error', () => {});
  f.stdin.on('error', () => {});
  f.stdout.on('error', () => {});
  y.on('error', (e) => { err += `\n${e.message}`; f.stdin.end(); });
  f.on('error', (e) => { err += `\nffmpeg: ${e.message}`; });
  y.stdout.pipe(f.stdin);
  return {
    stream: f.stdout,
    err: () => err,
    onData(fn) { onData = fn; },
    kill() { for (const p of [y, f]) if (p.exitCode === null && !p.killed) { try { p.kill('SIGKILL'); } catch {} } },
  };
}

// ───────── 상태 ─────────
const states = new Map();
const fmt = (s) => {
  s = Math.round(s || 0); if (!s) return 'LIVE';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
const label = (t) => `**${t.title.replace(/([*_`~|])/g, '\\$1').slice(0, 90)}** (${fmt(t.duration)})`;

function getState(guildId) {
  if (states.has(guildId)) return states.get(guildId);
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
  const st = { player, queue: [], current: null, proc: null, text: null, fails: 0, seek: 0, volume: Math.min(volSaved[guildId] ?? VOLUME, VOL_MAX) };
  player.on(AudioPlayerStatus.Idle, (old) => {
    const played = old?.resource?.playbackDuration || 0;
    const t = st.current;
    const proc = st.proc;
    st.current = null; st.proc = null;
    if (proc) proc.kill();
    if (states.get(guildId) !== st) return;   // !정지 / 퇴장으로 정리된 상태
    if (t && !t.skipped && played < 2000 && proc?.direct && !t.retried) {   // 받아둔 주소가 안 되면 yt-dlp로 한 번 더
      console.error('[music] 음원 주소 재생 실패 → yt-dlp로 다시', (proc.err() || '').split('\n').filter(Boolean).pop());
      t.retried = true; t.direct = null; st.queue.unshift(t);
      return playNext(guildId);
    }
    if (t && !t.skipped && played < 2000) {
      st.fails++;
      say(st, `⚠️ ${label(t)}\n${errHint(proc?.err())}`);
      console.error('[music] 재생 실패', t.url, (proc?.err() || '').split('\n').filter(Boolean).slice(-2).join(' | '));
      if (st.fails >= 3) { st.queue = []; say(st, bi('연속 3곡 실패해서 대기열 비움', '3曲連続で失敗したのでキューを空にした')); return; }
    } else st.fails = 0;
    playNext(guildId);
  });
  // MUSIC_SYNC: '🎵 재생' 알림은 실제로 소리가 나가기 시작할 때(Playing) 보냄. 일시정지에서 돌아오거나 볼륨 바꿔서 다시 틀 때는 안 보냄
  player.on('stateChange', (o, n) => {
    if (n.status !== AudioPlayerStatus.Playing || o.status === AudioPlayerStatus.Paused || o.status === AudioPlayerStatus.AutoPaused) return;
    const t = n.resource?.metadata;
    if (!t || t !== st.current || t.announced) return;
    t.announced = true;
    const text = `🎵 ${label(t)}\n-# ${t.by}`;
    if (t.msg) t.msg.edit({ content: text, allowedMentions: { parse: [] } }).catch(() => say(st, text));
    else say(st, text);
    if (st.queue[0]) setTimeout(() => fetchDirect(st.queue[0]), 5000);   // MUSIC_FAST: 다음 곡 음원 주소 미리 받기
  });
  player.on('error', (e) => console.error('[music] 플레이어 오류:', e.message));
  states.set(guildId, st);
  return st;
}

function say(st, content) {
  st.text?.send({ content, allowedMentions: { parse: [] } }).catch(() => {});
}

function attach(guildId) {
  const st = states.get(guildId);
  const c = conn(guildId);
  if (st?.current && c && (SOLO || !tts.isPlaying(guildId))) c.subscribe(st.player);
}

// 전용 봇으로 음성 채널 들어가기 (SOLO)
async function joinMusic(vc) {
  const g = vc.guild.id;
  const guild = mclient?.guilds.cache.get(g);
  if (!guild || !mclient.isReady()) { const e = new Error('music_bot_not_ready'); e.code = 'no_music_bot'; throw e; }
  let c = conn(g);
  if (c && c.joinConfig.channelId !== vc.id) { c.destroy(); clear(g); c = null; }
  if (!c) {
    c = joinVoiceChannel({ channelId: vc.id, guildId: g, adapterCreator: guild.voiceAdapterCreator, selfDeaf: true, group: GROUP });
    c.on('error', (e) => console.error('[music] voice error:', e.message));
    try { await entersState(c, VoiceConnectionStatus.Ready, 30e3); } catch (e) {
      if (c.state.status !== VoiceConnectionStatus.Destroyed) c.destroy();
      throw e;
    }
    c.on(VoiceConnectionStatus.Disconnected, () => { try { c.destroy(); } catch {} clear(g); });
  }
  return c;
}

function playNext(guildId) {
  const st = states.get(guildId);
  if (!st || st.current) return;
  const t = st.queue.shift();
  if (!t) return;
  st.current = t;
  if (!t.url) {   // 아직 유튜브에서 안 찾은 곡 (스포티파이 등 목록)
    resolveLazy(t).then(() => {
      if (states.get(guildId) !== st || st.current !== t) return;
      if (t.skipped) { st.current = null; return playNext(guildId); }
      startTrack(guildId, st, t);
    }).catch((e) => {
      if (states.get(guildId) !== st || st.current !== t) return;
      console.error('[music] 목록 곡 못 찾음', t.query, e.message);
      say(st, `⚠️ ${label(t)} — 유튜브에서 못 찾아서 넘김 / YouTubeで見つからずスキップ`);
      st.current = null; playNext(guildId);
    });
    return;
  }
  startTrack(guildId, st, t);
}
function startTrack(guildId, st, t) {
  st.seek = 0;
  st.proc = startStream(t.url, { volume: st.volume, direct: freshDirect(t) });
  st.player.play(createAudioResource(st.proc.stream, { inputType: StreamType.OggOpus, metadata: t }));
  attach(guildId);
}

// 볼륨 바꾸면 지금 곡을 같은 위치부터 새 볼륨으로 다시 받음 (몇 초 끊김). 실시간 볼륨은 opus 인코더 패키지가 필요해서 안 씀
function restartCurrent(guildId) {
  const st = states.get(guildId);
  if (!st?.current) return false;
  const t = st.current;
  const pos = t.duration ? (st.player.state.resource?.playbackDuration || 0) / 1000 + (st.seek || 0) : 0;
  const old = st.proc;
  st.seek = pos;
  st.proc = startStream(t.url, { volume: st.volume, seek: pos, direct: freshDirect(t) });
  st.player.play(createAudioResource(st.proc.stream, { inputType: StreamType.OggOpus, metadata: t }));
  old?.kill();
  attach(guildId);
  return true;
}

function clear(guildId) {
  const st = states.get(guildId);
  if (!st) return;
  states.delete(guildId);
  st.queue = [];
  if (st.current) st.current.skipped = true;
  st.proc?.kill();
  st.player.stop(true);
}

const busyIn = (guildId) => (states.get(guildId)?.current ? conn(guildId)?.joinConfig.channelId : null);
// tts.js 쪽에서 부르는 연결 고리 (같은 연결을 쓸 때만. 전용 봇이면 TTS와 따로 놂)
if (!SOLO) {
  tts.hooks.busyIn = busyIn;
  tts.hooks.onIdle = (guildId) => attach(guildId);
  tts.hooks.onLeave = (guildId) => clear(guildId);
}

// ───────── 명령어 ─────────
async function handle(m, kind, arg) {
  const g = m.guild.id;
  const vc = m.member?.voice?.channel;
  if (!ANY_CH) {   // MUSIC_CH
    const voiceIds = MUSIC_CHANNELS.filter((id) => m.guild.channels.cache.get(id)?.isVoiceBased?.());
    const okText = MUSIC_CHANNELS.includes(m.channelId) || (vc && voiceIds.includes(vc.id) && m.channelId === vc.id);
    if (!okText) {
      if (kind === 'play') m.reply(bi(`노래는 <#${MUSIC_CHANNELS[0]}>에서만 됨`, `音楽は <#${MUSIC_CHANNELS[0]}> だけ`)).catch(() => {});
      return;
    }
    if (kind === 'play' && voiceIds.length && vc && !voiceIds.includes(vc.id)) return m.reply(bi(`<#${voiceIds[0]}> 음성 채널에 들어가서 틀어줘`, `<#${voiceIds[0]}> のボイスチャンネルに入ってから再生して`));
  }
  const st = states.get(g);
  const busy = busyIn(g);
  const sameVc = () => vc && (!busy || busy === vc.id);

  if (kind === 'play') {
    if (!arg) return m.reply(bi('사용법: `!재생 노래 제목` 또는 `!재생 유튜브 링크`', '使い方: `!再生 曲名` か `!再生 YouTubeリンク`'));
    if (!vc) return m.reply(bi('음성 채널에 먼저 들어가 줘', '先にボイスチャンネルに入って'));
    if (busy && busy !== vc.id) return m.reply(bi(`지금 <#${busy}>에서 틀고 있음`, `今 <#${busy}> で再生中`));
    if (!hasYtdlp()) return m.reply(bi('서버에 yt-dlp가 없음 (설치 필요)', 'サーバーにyt-dlpがない（要インストール）'));
    let q = toYoutube(arg.replace(/^<(https?:\/\/[^>]+)>$/, '$1'));
    const svc = /^https?:\/\//i.test(q) ? svcOf(q) : null;
    if (/^https?:\/\//i.test(q) && !svc && !isYoutubeUrl(q) && !isDirectSite(q)) {
      return m.reply(bi('유튜브·스포티파이·애플 뮤직·멜론·사운드클라우드·니코동·밴드캠프 링크만 됨 (아니면 제목으로 검색)', 'YouTube・Spotify・Apple Music・Melon・SoundCloud・ニコ動・Bandcampのリンクだけ（それ以外は曲名で検索）'));
    }
    const looking = m.react('🔍').catch(() => null);
    let via = '';
    let lazy = null;
    if (svc && svcIsList(svc.name, q)) {   // MUSIC_SVC_LIST: 스포티파이·애플 뮤직·멜론 플레이리스트/앨범 → 곡 목록만 읽고, 곡마다 차례가 오면 유튜브에서 찾음
      try {
        lazy = (await svcList(svc.name, q)).slice(0, PLAYLIST_MAX);
        if (!lazy.length) throw new Error('곡 목록 없음');
        console.log(`[music] ${svc.name} 목록 ${lazy.length}곡`);
        via = `\n-# 🔁 ${svc.name} ${bi('목록 → 곡마다 YouTube에서 찾아서 재생', 'リスト → 1曲ずつYouTubeで探して再生').replace('\n-# ', ' / ')}`;
      } catch (e) {
        console.error('[music]', svc.name, '목록 읽기 실패', e.message);
        looking.then((r) => r?.users.remove(m.client.user.id)).catch(() => {});
        return m.reply(bi(`${svc.name} 목록을 못 읽음 — 공개 목록인지 확인해줘`, `${svc.name}のリストを読めなかった — 公開リストか確認して`));
      }
    } else if (svc) {   // MUSIC_SVC: 곡 정보만 읽고 유튜브에서 검색
      try {
        const sq = cleanQuery(songQuery(svc.name, await fetchSvcPage(q)));
        if (!sq) throw new Error('곡 정보 없음');
        console.log(`[music] ${svc.name} → 검색:`, sq);
        via = `\n-# 🔁 ${svc.name} → YouTube: ${sq}`;
        q = sq;
      } catch (e) {
        console.error('[music]', svc.name, '읽기 실패', e.message);
        looking.then((r) => r?.users.remove(m.client.user.id)).catch(() => {});
        return m.reply(bi(`${svc.name} 링크에서 곡 정보를 못 읽음 — 곡 제목으로 쳐줘`, `${svc.name}のリンクから曲情報を読めなかった — 曲名で検索して`));
      }
    }
    let tracks;
    if (lazy) tracks = lazy;
    else try { tracks = await resolveTracks(q); } catch (e) {
      console.error('[music] 검색 실패', q, (e.stderr || e.message).split('\n').filter(Boolean).slice(-2).join(' | '));
      return m.reply(errHint(e.stderr || e.message));
    } finally { looking.then((r) => r?.users.remove(m.client.user.id)).catch(() => {}); }
    const tooLong = tracks.filter((t) => t.duration > MAX_SEC).length;
    tracks = tracks.filter((t) => t.duration <= MAX_SEC);
    if (!tracks.length) return m.reply(tooLong ? bi('너무 긴 영상이라 못 넣음', '長すぎる動画なので追加できない') : bi('못 찾음', '見つからなかった'));
    if (!m.member.voice.channel) return;
    try {
      if (SOLO) await joinMusic(m.member.voice.channel);
      else await tts.ensureConnection(m.member.voice.channel, { subscribe: false });
    } catch (e) {   // 음성 접속 실패도 답장
      if (e.code === 'no_music_bot') return m.reply(bi('노래 봇이 서버에 없거나 아직 안 켜짐', '音楽ボットがサーバーにいないか、まだ起動してない'));
      if (e.code === 'bot_busy') return m.reply(bi(`지금 <#${e.channelId}>에서 빙의 중이라 못 감`, `今 <#${e.channelId}> で憑依中なので行けない`));   // POSSESS_SAFE
      console.error('[music] 음성 접속 실패', e.message);
      return m.reply(bi('음성 채널 접속 실패, 잠시 후 다시 해줘', 'ボイスチャンネルに接続できなかった。少ししてからもう一度'));
    }
    const s = getState(g);
    s.text = m.channel;
    const room = MAX_QUEUE - s.queue.length;
    if (room <= 0) return m.reply(bi(`대기열이 꽉 참 (${MAX_QUEUE}곡)`, `キューがいっぱい（${MAX_QUEUE}曲）`));
    const by = m.member.displayName;
    tracks = tracks.slice(0, room).map((t) => ({ ...t, by }));
    s.queue.push(...tracks);
    const wasIdle = !s.current;
    if (!wasIdle && s.queue[0]) fetchDirect(s.queue[0]);   // 바로 다음 곡이면 미리 받아둠
    const pos = s.queue.length - tracks.length + 1;
    const head = wasIdle ? `⏳ ${label(tracks[0])} — 불러오는 중 / 読み込み中` : `➕ ${label(tracks[0])} — 대기 ${pos}번 / ${pos}番目`;
    const more = tracks.length > 1 ? `\n${bi(`외 ${tracks.length - 1}곡 추가`, `ほか${tracks.length - 1}曲追加`)}` : '';
    const sent = await m.reply({ content: head + more + via + (tooLong ? `\n-# ${tooLong}곡은 너무 길어서 뺌 / ${tooLong}曲は長すぎて除外` : ''), allowedMentions: { parse: [] } }).catch(() => null);
    if (wasIdle) {   // MUSIC_SYNC: 답장 먼저 → 소리 나오면 그 답장을 '🎵'로 바꿈 (more·via 줄은 유지)
      if (sent) tracks[0].msg = { edit: ({ content, ...rest }) => sent.edit({ content: content + more + via, ...rest }) };
      playNext(g);
    }
    return sent;
  }

  if (kind === 'volume') {   // MUSIC_VOL: !볼륨 / !볼륨 30 (1~100)
    const cur = Math.round((Math.min(st?.volume ?? volSaved[g] ?? VOLUME, VOL_MAX) / VOL_MAX) * 100);
    if (!arg) return m.reply(bi(`🔊 지금 볼륨 ${cur} (바꾸기: \`!볼륨 1~100\`)`, `🔊 今の音量 ${cur}（変更: \`!音量 1~100\`）`));
    const n = Number(String(arg).replace(/[%％]/g, '').normalize('NFKC'));
    if (!Number.isFinite(n) || n < 1 || n > 100) return m.reply(bi('`!볼륨 1~100` 숫자로 써줘', '`!音量 1~100` の数字で'));
    if (st?.current && !sameVc()) return m.reply(bi('같은 음성 채널에 있어야 함', '同じボイスチャンネルにいる必要がある'));
    const v = (Math.round(n) / 100) * VOL_MAX;
    volSaved[g] = v; saveVol();
    if (st) st.volume = v;
    const paused = st?.player.state.status === AudioPlayerStatus.Paused;
    const now = st?.current && !paused && restartCurrent(g);
    if (paused) st.needRestart = true;
    return m.reply(bi(`🔊 볼륨 ${cur} → ${Math.round(n)}${now ? ' (잠깐 끊겼다 이어짐)' : ''}`, `🔊 音量 ${cur} → ${Math.round(n)}${now ? '（少し途切れてから続きます）' : ''}`));
  }

  if (!st?.current && !st?.queue.length) return m.reply(bi('지금 트는 노래 없음', '今は何も再生してない'));
  if (kind !== 'queue' && kind !== 'np' && !sameVc()) return m.reply(bi('같은 음성 채널에 있어야 함', '同じボイスチャンネルにいる必要がある'));

  if (kind === 'skip') {
    if (st.current) st.current.skipped = true;
    if (st.current && !st.proc) { st.current = null; playNext(g); return m.react('⏭️').catch(() => {}); }   // 아직 찾는 중이던 곡
    st.player.stop(true);
    return m.react('⏭️').catch(() => {});
  }
  if (kind === 'stop') {
    clear(g);
    return m.react('⏹️').catch(() => {});
  }
  if (kind === 'pause') { st.player.pause(); return m.react('⏸️').catch(() => {}); }
  if (kind === 'resume') {
    if (st.needRestart) { st.needRestart = false; restartCurrent(g); }   // 멈춘 동안 볼륨 바꿨으면 새 볼륨으로
    else st.player.unpause();
    attach(g); return m.react('▶️').catch(() => {});
  }
  if (kind === 'shuffle') {
    for (let i = st.queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [st.queue[i], st.queue[j]] = [st.queue[j], st.queue[i]]; }
    return m.react('🔀').catch(() => {});
  }
  if (kind === 'np') {
    const t = st.current;
    if (!t) return m.reply(bi('지금 트는 노래 없음', '今は何も再生してない'));
    const pos = (st.player.state.resource?.playbackDuration / 1000 || 0) + (st.seek || 0);
    return m.reply({ content: `🎵 ${label(t)}\n${fmt(pos)} / ${fmt(t.duration)} · ${t.by}\n<${t.url}>`, allowedMentions: { parse: [] } });
  }
  if (kind === 'queue') {
    const lines = [];
    if (st.current) lines.push(`🎵 ${label(st.current)}`);
    st.queue.slice(0, 10).forEach((t, i) => lines.push(`${i + 1}. ${label(t)}`));
    if (st.queue.length > 10) lines.push(`-# … +${st.queue.length - 10}`);
    const total = st.queue.reduce((a, t) => a + (t.duration || 0), 0);
    if (st.queue.length) lines.push(`-# 대기 ${st.queue.length}곡 · ${fmt(total)} / 待ち${st.queue.length}曲`);
    return m.reply({ content: lines.join('\n'), allowedMentions: { parse: [] } });
  }
}

function updateYtdlp() {
  if (!hasYtdlp()) return;
  execFile(YTDLP, ['-U'], { timeout: 120e3 }, (err, out) => {
    const msg = String(out || err?.message || '').split('\n').filter(Boolean).pop();
    if (msg) console.log('[music] yt-dlp 업데이트:', msg);
  });
}

module.exports = function (client) {
  console.log(`[music] ${hasYtdlp() ? 'yt-dlp 있음' : 'yt-dlp 없음 (scripts/install-music.sh 필요)'}, deno ${fs.existsSync(DENO) ? '있음' : '없음'}`);
  client.on('messageCreate', (m) => {
    if (m.author?.bot || m.webhookId || !m.guild || !m.content?.startsWith('!')) return;
    const [c, ...rest] = m.content.trim().split(/\s+/);
    const kind = CMD_OF.get(c.toLowerCase());
    if (!kind) return;
    handle(m, kind, rest.join(' ').trim()).catch((e) => console.error('[music]', kind, e.message));
  });
  if (SOLO) {   // MUSIC_BOT: 노래 전용 봇 로그인 (음성만 쓰니 인텐트 최소)
    const { Client, GatewayIntentBits, Options } = require('discord.js');
    mclient = new Client({
      intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
      makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, MessageManager: 0, GuildMemberManager: 0, UserManager: 0, PresenceManager: 0, ReactionManager: 0 }),
    });
    mclient.once('clientReady', () => console.log(`[music] 노래 봇 로그인: ${mclient.user.tag}`));
    mclient.on('error', (e) => console.error('[music] 노래 봇 오류:', e.message));
    mclient.login(MUSIC_TOKEN).catch((e) => console.error('[music] 노래 봇 로그인 실패:', e.message));
    // 채널에 사람이 없으면 노래 봇도 나감 (차봇 쪽 이벤트로 사람 수 확인)
    client.on('voiceStateUpdate', (oldState) => {
      const ch = oldState.channel; const c = ch && conn(oldState.guild.id);
      if (!c || c.joinConfig.channelId !== ch.id) return;
      if (ch.members.filter((x) => !x.user.bot).size === 0) { c.destroy(); clear(oldState.guild.id); }
    });
  }
  console.log(`[music] 모드: ${SOLO ? '전용 봇 (DISCORD_TOKEN_MUSIC)' : '차봇과 음성 연결 공유'}`);
  setTimeout(updateYtdlp, 60e3);
  setInterval(updateYtdlp, 24 * 3600e3);
};
module.exports._test = { svcIsList, svcList, resolveTracks, isPlaylistUrl, isYoutubeUrl, toYoutube, svcOf, songQuery, cleanQuery, isDirectSite, errHint, fmt, states, getState, playNext, clear };
