# 음성 통역 예비 인식기 (VTR_CF)
Groq 무료 한도(모델마다 하루 100번)가 막히면 Cloudflare Workers AI whisper 로 넘김. 말소리가 Groq 말고 Cloudflare 로도 감.

1. Cloudflare 계정이 **Workers Free** 인지 확인. Free 는 하루 1만 뉴런(약 214분)을 넘으면 오류만 나고, Workers Paid 면 넘은 만큼 돈이 나감
2. 이 폴더에서 `npx wrangler login`, `npx wrangler deploy` → 나온 https 주소를 적어 둠
3. `npx wrangler secret put STT_TOKEN` → 16자 이상 아무도 모르는 값
4. 서버 `.env` 에 `CF_STT_URL`(2의 주소), `CF_STT_TOKEN`(3과 같은 값) 넣고 차봇 재시작
5. `!통역 상태` 에 Cloudflare 가 보이면 됨. 끄려면 `CF_STT_URL` 을 지움

봇도 하루 180분(`CF_STT_DAY_SEC`, 초)까지만 보냄. 무료 양은 한국 시간 9시에 다시 참.
