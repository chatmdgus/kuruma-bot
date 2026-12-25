# kuruma bot (Claude Code on the web 용)

한일 친구 디스코드 서버의 봇. discord.js v14, Node 20, Oracle Cloud VM에서 pm2(translate-bot)로 실행.
주인: チャ (GitHub chatmdgus). 답은 한국어 음슴체로 짧게.

## 작업 방식
- 작업 전에 docs/TODO.md, docs/DECISIONS.md 를 먼저 읽는다. 끝난 일은 TODO에 [x]와 날짜로 표시한다.
- 평소 변경은 `staging` 브랜치에 커밋하고, 열려 있는 PR 하나("모아둔 변경사항")에 계속 쌓는다. 주인이 머지할 때 한 번에 배포된다. 급한 수정만 따로 PR.
- 이 저장소는 코드만 있다. 서버에는 직접 접속할 수 없다. 쿠루마봇(kuruma-dev)이 서버를 직접 고치는 경우가 있으니 작업 전 git fetch 로 main 확인.
- 수정은 브랜치 → PR → main 머지. main에 머지되면 GitHub Actions(deploy.yml)가 서버에서 git pull → node --check → pm2 restart 하고, 봇이 안 켜지면 자동으로 되돌린다.
- 커밋 전에 바꾼 파일마다 `node --check 파일` 통과 확인.
- PR 설명에 무엇을 왜 바꿨는지, 디스코드에서 어떻게 확인하면 되는지 3줄 이내로 적는다.
- 큰 변경이나 동작 방식 변경은 먼저 계획을 말하고 주인 확인을 받는다.

## 절대 금지
- .env, 토큰, API 키, 데이터 파일(data.json, terms.json, names.json, pronouns.json, llm-usage.json, data/ 등)을 커밋하지 않는다. .gitignore를 지운다거나 느슨하게 바꾸지 않는다.
- 키를 코드에 직접 쓰지 않는다. 항상 process.env.* 를 쓴다.
- .github/workflows/deploy.yml 은 주인이 요청할 때만 바꾼다.

## 환경변수 (이름만, 값은 서버 .env에 있음)
DISCORD_TOKEN 계열, HOME_GUILD(우리 서버 ID, 기본 1538865836322988135 — 다른 서버에선 번역만), BOT_OWNER_ID(기본 주인 ID), DEEPL_API_KEY, OPENAI_API_KEY, OPENAI_MODEL, LLM_BUDGET_YEN, LLM_PRICE_IN/OUT, LLM_USDJPY, LLM_CREDIT_USD,
TR_TEST_CHANNEL, TR_LOG, DEFAULT_PRONOUN, STEAM_SALE_CHANNELS, BOOTH_FREE_CHANNELS, BOOTH_FREE_EXEMPT, KEEP_USER_IDS, PARTY_CHANNELS, PARTY_FORUM(모집 포럼 채널 ID, 있으면 모집글을 포럼 포스트로), MEMBER_COUNT_CHANNELS, ASK_DAILY_LIMIT, ASK_BUDGET_YEN, ASK_CHANNELS,
GATE_CHANNEL, ROLE_CHANNEL, MEMBER_ROLE(없으면 이름이 Member인 역할), PRESENCE_INTENT(=1이면 Presence 인텐트, 포털에서 먼저 켜야 함), TSUKKOMI_RATE, TSUKKOMI_REACT_RATE, FUN_CHANNEL, LOG_CHANNEL,
OVERLAY_PORT(없으면 오버레이 중계 꺼짐), MC_TR_TOKEN(마크 서버 KurumaCore 채팅 번역용 비밀값 16자 이상, 중계 WebSocket 으로 mc_tr(채팅)·mc_vtr(가까이 음성 통역) 요청 받음), OVERLAY_GUILD_ID, OVERLAY_CHANNELS(`all`이면 모든 텍스트 채널), OVERLAY_VOICE_CHANNELS(`all`이면 모든 음성 채널), OVERLAY_TOKENS(`유저ID:비밀값`,… 임시 인증), OVERLAY_CLIENT_SECRET(디스코드 로그인용 OAuth2 시크릿, 없으면 로그인 꺼짐), OVERLAY_CLIENT_ID·OVERLAY_REDIRECT_URI(선택, 기본은 봇 앱 ID·http://127.0.0.1:53134/callback), YTDLP_PATH·DENO_PATH(기본 ~/bin), YTDLP_COOKIES(쿠키 파일 경로), DISCORD_TOKEN_MUSIC(있으면 노래는 전용 봇 계정으로, 없으면 차봇이 TTS와 연결 공유), MUSIC_CHANNELS(노래 쓰는 채널, 기본 1573656319368495154, `all`이면 제한 없음), MUSIC_VOLUME(기본 MUSIC_VOL_MAX의 절반), MUSIC_VOL_MAX(!볼륨 100일 때 배율, 기본 0.02), MUSIC_MAX_QUEUE(100), MUSIC_MAX_SEC(10800), MUSIC_PLAYLIST_MAX(50), VTR_USERS(음성 통역 쓸 수 있는 사람 ID 쉼표, `all`이면 누구나, 기본 BOT_OWNER_ID), VTR_MODEL(gpt-4o-mini-transcribe, gpt-4o-transcribe로 바꾸면 더 정확·두 배), VTR_PRICE_MIN(분당 $, 모델 따라 0.006/0.003), VTR_SILENCE_MS(1000), VTR_BUDGET_YEN(유료 음성 인식 월 한도, 기본 300·Soniox 키 있으면 1500), VTR_KEEP_HOURS(자막 남기는 시간, 5), VTR_GPT(=1이면 음성 번역도 GPT 먼저), GROQ_API_KEY(있으면 음성 인식은 Groq 무료 whisper-large-v3 → turbo, 모델마다 하루 100번), CF_STT_URL·CF_STT_TOKEN(16자 이상)·CF_STT_DAY_SEC(6400) (CF_STT_URL 이 있으면 Cloudflare 무료 whisper 먼저, 몫이 끝나거나 실패하면 Groq. 지우면 Groq 만, 올리는 순서는 scripts/cf-whisper/README.md), VTR_GROQ_MODEL, VTR_STT(=openai면 Groq 안 씀), VTR_FALLBACK_OPENAI(=1이면 Groq 한도 넘을 때 OpenAI 유료로), SONIOX_API_KEY(있으면 음성 인식은 Soniox 유료 1순위, 실패·한도 넘으면 Groq), VTR_SONIOX_MODEL(stt-rt-v5), VTR_SONIOX_PRICE_MIN(분당 $, 0.002), VTR_SONIOX_URL

## 파일
- index.js: 메인. 번역 웹훅, 파티 모집(!파티, 자연어 nlParty, 자유채팅 질문), GAME_DB/findGame, 뒤쪽 패치 블록(STEAM_GAMES, GAME_SLANG*, NL_*)
- translate-rules.js: 번역 파이프라인. 단어장/이름/1인칭, 규칙 표(KO_ONLY, JA_ONLY, CHOSEONG), DeepL, GPT 번역(LLM_*), 비교 기록, 주간 리포트
- ask.js: "야 차봇 ~" 질문 기능. 지금 꺼져 있음 (index.js 맨 끝 require 주석, ASK_OFF)
- tsukkomi.js: 자유채팅 키워드 츳코미(쿠루마봇 웹훅). welcome.js: 입장 인사. fun.js: 환율·생일(!생일)·멤버 수 돌파 축하. kuruma-say.js: 쿠루마봇 웹훅 공용
- gate.js: 입장 인사(#안뇽·ようこそ)·국적 리액션 롤(#역할·ロール, `!역할메시지`)·입장 시 Member 역할(`!멤버역할`로 한꺼번에) — 칼봇에서 옮김. voice-status.js: 음성 채널 상태에 하는 게임 표시(PRESENCE_INTENT=1일 때만). log.js: 서버 로그(`!로그채널`로 채널 지정)
- overlay-relay.js: 데스크톱 오버레이 앱(chatmdgus/kuruma-overlay)용 WebSocket 중계. 127.0.0.1:OVERLAY_PORT, `ws` 패키지 필요
- 다른 서버 번역(TR_GUILDS, index.js): 다른 서버에선 번역만 동작, 그 서버 관리자가 채널에서 `!번역채널`로 켜고 끔(목록 ~/.kuruma-tr-guilds.json). 비교 기록엔 안 남김
- 서버 홈(~)의 상태 파일: .kuruma-tr-guilds.json(다른 서버 번역 채널), .tsukkomi-state.json, .kuruma-fun.json(생일), .welcome-state.json, .tr-alive.json, .kuruma-gate.json(역할 메시지 ID), .kuruma-log.json(로그 채널), .kuruma-overlay-sessions.json(오버레이 로그인 세션 해시), .kuruma-vtr-usage.json(음성 통역 월 사용량), .kuruma-vtr-msgs.json(지울 자막 목록) — 저장소 밖
- fullwidth-cmd.js: 일본어 입력기 전각 "！"·전각 숫자·공백 명령어도 인식 (명령어 이름은 소스에서 자동 수집, index.js 맨 끝 등록)
- music.js: (지금 꺼져 있음 — index.js require 주석, MUSIC_OFF) 유튜브 노래 재생(!재생 !스킵 !큐 !정지 !일시정지 !재개 !셔플 !지금곡). yt-dlp+deno는 서버 ~/bin (scripts/install-music.sh). 봇 판정 줄이는 PO 토큰 서버는 scripts/install-pot.sh (pm2 bgutil-pot, 127.0.0.1:4416, deno로 실행). 음성 연결은 tts.js와 공유(tts.hooks)
- booth-free.js, booth-watch.js, steam-sale.js, steam-picks.js, member-count.js, keep-mine.js, tts.js, fetch-games.js
- voice-tr.js: 음성 채팅 실시간 통역 시험판(VOICE_TR). `!통역`(`!通訳`·`!翻訳`) 켠 사람 목소리만 사람별로 받아 1초 무음(VTR_SILENCE_MS)마다 끊어서 음성 인식(SONIOX_API_KEY 있으면 Soniox 유료 → 실패·한도 넘으면 Groq 무료, GROQ만 있으면 Groq, 둘 다 없으면 OpenAI VTR_MODEL) → translate-rules 번역(DeepL만, VTR_GPT=1이면 GPT 먼저) → 음성 채널에 딸린 채팅에 자막(알림 없이), VTR_KEEP_HOURS(5)시간 뒤 자동 삭제(목록 ~/.kuruma-vtr-msgs.json, 10분마다 정리). Groq는 구간별 말 없음 확률로 잡음 구간 버림·혼자 나온 「감사합니다」「아」 같은 Whisper 헛소리 버림(VTR_HALLU2). 인식 프롬프트는 안 씀(무음일 때 프롬프트를 읊음, VTR_NOPROMPT). 한국어·일본어만(다른 언어로 나오면 그 사람 언어로 고정해서 다시 인식, VTR_KOJA). 음성 연결이 끊기면 다시 들어감(VTR_REVIVE, 10분에 3번까지), 구독이 닫혀도 포기 안 함(VTR_KEEP). 녹음 저장 안 함, 음성 연결은 tts.js와 공유, Opus 패킷을 풀지 않고 Ogg로 묶어서 보냄(VTR_OGG, 디코더 패키지 필요 없음). 월 사용량 ~/.kuruma-vtr-usage.json, `!통역 상태`. `!통역`(=`!통역 전체`)이면 그 음성 채널 사람 전원(들어오는 사람 포함, 통역 중에 각자 `!통역`으로 빼기/다시 넣기, 음성 채널 채팅에 안내), `!통역 나만`이면 내 목소리만, 테스트 채널에서 켜면 자막은 테스트 채널로(VTR_TEST)
- possess/: 빙의 펫 모듈. 서버에만 있고 저장소엔 없음(.gitignore). index.js 끝에서 폴더가 있으면 require('./possess').register(client) (POSSESS). 설정은 .env POSSESS_SECRET·POSSESS_OWNER_ID·POSSESS_PORT
- 데이터 파일은 서버에만 있다. 단어장/이름은 디스코드 명령(!단어, !이름, !게임별명)으로 관리한다.

## 디스코드 채널
- 테스트 채널(주인 전용): 1561588267520892948
