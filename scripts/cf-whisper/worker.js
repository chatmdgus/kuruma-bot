// VTR_CF: 차봇 음성 통역용 Cloudflare Worker. 말소리 한 마디(base64 Ogg Opus)를 Workers AI whisper 로 받아 적어 돌려줌.
// 소리·글은 저장도 로그도 안 함. 비밀 값 STT_TOKEN 은 `wrangler secret put STT_TOKEN` 으로만 넣음 (코드에 쓰지 않기)
const MODEL = '@cf/openai/whisper-large-v3-turbo';
const MAX = 1024 * 1024;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

async function sameToken(a, b) {
  const h = (s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return crypto.subtle.timingSafeEqual(x, y);
}

export default {
  async fetch(req, env) {
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
    if ((env.STT_TOKEN || '').length < 16 || !(await sameToken(token, env.STT_TOKEN))) return json({ error: 'auth' }, 401);
    if (!(+req.headers.get('content-length') <= MAX)) return json({ error: 'too_big' }, 413);
    let b; try { b = await req.json(); } catch { return json({ error: 'json' }, 400); }
    if (typeof b?.audio !== 'string' || !b.audio) return json({ error: 'audio' }, 400);
    const input = { audio: b.audio, vad_filter: true, condition_on_previous_text: false };
    if (b.language === 'ko' || b.language === 'ja') input.language = b.language;
    try {
      const r = await env.AI.run(MODEL, input);
      return json({ text: r.text || '', segments: (r.segments || []).map(({ text, no_speech_prob, avg_logprob, compression_ratio }) => ({ text, no_speech_prob, avg_logprob, compression_ratio })) });
    } catch (e) {
      const msg = String(e?.message || e).slice(0, 300);
      const daily = /\b(3036|4006)\b|daily free allocation/i.test(msg);   // 하루 무료 양을 다 씀
      return json({ error: msg, daily }, daily ? 429 : 502);
    }
  },
};
