# 결정 기록

중요한 결정과 이유. 바뀌면 줄을 지우지 말고 아래에 새 결정을 추가한다.

## 2026-10-19
- 작업 중심: claude.ai 대화에서 기획·수정 → GitHub PR → main 머지 시 GitHub Actions가 서버에 자동 배포. 봇이 안 켜지면 자동 롤백.
- kuruma-dev(PC Claude Code + Discord Channels)는 주인 전용. Anthropic 소비자 약관상 Pro 계정을 다른 사람이 쓰게 하면 안 됨.
- 다른 사람이 쓰는 기능은 API(별도 과금)로만 만든다.
- 번역: 평소 GPT(gpt-6-luna), 월 500엔 한도, OpenAI 크레딧 소진/키 오류 시 DeepL로 고정. OpenAI는 $5 선불, 자동충전 꺼짐.
- 번역 품질 목표: GPT vs DeepL 비교 기록으로 DeepL 규칙/단어장을 개선해서, 크레딧이 끝나도 DeepL만으로 만족할 수준.
- 비교 기록은 테스트 채널(비공개)과 서버 파일에만. 이름/ID 넣지 않음.
- 노래 재생 기능은 하지 않음 (유튜브 약관 문제).
- 데이터 파일(.env, data.json, terms.json, names.json, pronouns.json, llm-usage.json, data/)은 저장소에 올리지 않음.
- 모바일에서 한 변경은 staging 브랜치 PR 하나에 모아두고 한 번에 머지/배포.
- 친구용 질문 기능: 호출어 "야 쿠루마". kuruma-dev(주인 Pro 계정)는 약관상 다른 사람이 못 쓰고 PC 꺼지면 죽으니 안 씀 → 이미 충전한 OpenAI API(GPT)로. 번역과 크레딧·월 한도 공유, 질문 기능은 월 100엔·1인 하루 20회.
- 질문 기능 호출어 변경: 주인 이름이 쿠루마라서 한국어 "야 쿠루마봇", 일본어 카타카나 "クルマ"(+ボット/ねえ 가능). 일본어는 뒤에 띄어쓰기·、가 있어야 반응 ("クルマで" 같은 차 뜻 오인 방지).
- 봇 이름 정리: 번역봇(kuruma bot) → "차봇", kuruma-dev(진짜 Claude, 주인 전용) → "쿠루마봇". 질문 기능은 차봇 안에 있으니 호출어도 "야 차봇" / "チャボット、"로. 질문 메시지는 번역·다른 기능 다 건너뛰고 대답은 한/일 둘 다.
- 차봇 질문 기능(ask.js)은 끔: GPT는 번역에만 씀. 질문은 쿠루마봇(진짜 Claude, 주인 전용)으로.
- 쿠루마봇이 서버에서 직접 고치면 바로 커밋·푸시해야 함 (커밋 안 된 수정이 있으면 자동 배포가 멈춤). 2026-10-19 서버 수정분은 PR #7(server-sync)로 반영.

## 2026-10-21
- 오버레이 중계(overlay-relay.js): 게이트웨이 연결은 차봇 하나만, 오버레이 앱은 차봇에 WebSocket으로 붙음. OVERLAY_PORT 있을 때만 켜짐(opt-in), 127.0.0.1에만 열고 외부 노출은 나중에 Cloudflare Tunnel.
- 오버레이 인증은 마일스톤1 동안 OVERLAY_TOKENS(`유저ID:비밀값`) 임시 방식. Discord OAuth2로 바꿀 예정. 메시지 내용은 로그·저장 안 함.
- 오버레이에서 쓴 글은 채널별 "kuruma-overlay" 웹훅으로 (이름·프사는 보낸 사람 것, 멘션 알림 없음). 삭제 규칙 채널(BOOTH_FREE/BOOTH_ONLY/CLIP_ONLY)은 보기만 되고 보내기 막음.
- 오버레이 음성 표시는 채널 고정 대신 "내가 들어간 음성 채널 자동 따라가기"가 기본 (구독에 voiceChannelIds 없으면 따라가기). OVERLAY_VOICE_CHANNELS=all 이면 모든 음성 채널 허용. 서버 포트는 vrc-relay가 8787을 써서 8790.
- 주의: pm2가 프로세스 환경변수를 저장하고, dotenv는 이미 있는 값을 덮어쓰지 않음. 그래서 .env의 OVERLAY_* 를 고쳐도 `pm2 restart --update-env` 때 쉘에 남아 있던 옛 값이 이김. 바꿀 땐 `set -a; source <(grep '^OVERLAY_' .env); set +a; pm2 restart translate-bot --update-env; pm2 save` 후 쉘 변수 unset.
- 오버레이 로그인은 디스코드 OAuth2(identify)로 함. 앱이 받은 code를 서버가 교환해서 사용자 ID만 확인하고 디스코드 토큰은 바로 폐기. 서버 멤버면 자체 세션 키(90일, 쓸 때마다 연장) 발급, 해시만 ~/.kuruma-overlay-sessions.json에 저장. 클라이언트 시크릿은 서버 .env에만. 서버를 나가면 세션 삭제. OVERLAY_TOKENS는 당분간 같이 받음 (2026-10-22)
- 오버레이 외부 공개는 도메인이 없어서 Cloudflare Tunnel 대신 서버에 Caddy를 깔고 sslip.io 주소(193-123-163-59.sslip.io, 인증서 자동)로 443 → 127.0.0.1:8790 중계. 오라클 보안 목록·iptables에 80·443 열음. 설정 파일 /etc/caddy/Caddyfile (2026-10-22)
- OVERLAY_CHANNELS=all 이면 서버의 모든 텍스트·공지 채널을 사람마다 권한 확인해서 보여줌. 접속할 때 지난 글은 최근 글이 있는 채널 5개만 불러옴 (2026-10-22)
- 오버레이에서 보낸 글은 웹훅 글이라 messageCreate 번역에서 빠짐 → 중계 모듈이 보낸 뒤 client.overlayTranslate(index.js)를 불러 평소 글과 같은 조건(번역 채널·규칙 채널·TTS·! 명령 제외)으로 trPost. 스레드는 제외 (2026-10-23)

## 2026-11-21
- 노래 재생 기능 넣기로 바꿈 (10-19 "안 함" 결정 뒤집음). 주인 판단: 우리끼리만 쓰는 서버라 괜찮음. 유튜브 약관상 회색 지대인 건 알고 감.
- 구현: music.js, yt-dlp 단독 실행 파일 + deno(서버 Node 20은 yt-dlp JS 해독에 못 씀)를 ~/bin에 설치(scripts/install-music.sh), npm 패키지 추가 없음. yt-dlp는 하루 1번 -U 자동 업데이트.
- 음성 연결은 TTS와 같이 씀. TTS 읽는 동안 노래는 멈췄다가 이어서 재생. 노래가 다른 채널에서 나오는 중이면 TTS가 봇을 끌고 가지 않음(🎵 반응).
- 유튜브가 오라클 IP를 봇으로 막으면 쿠키 파일(YTDLP_COOKIES)로 대응. 쿠키는 버려도 되는 구글 계정 것만 씀.
- 봇 계정 하나는 서버에서 음성 채널 하나만 들어갈 수 있음 → 빙의(possess)·TTS가 쓰는 연결을 노래가 다른 채널로 끌고 가지 않게 막음(POSSESS_SAFE). 동시에 따로 쓰고 싶으면 노래 전용 봇 계정을 만들어 .env DISCORD_TOKEN_MUSIC 에 토큰을 넣음(같은 pm2 프로세스 안에서 두 번째 로그인, 인텐트 Guilds·GuildVoiceStates만). 토큰 없으면 예전처럼 공유 (2026-11-21)

## 2026-12-01
- 모집 채널을 포럼으로 완전히 교체하기로 함 (주인 결정). .env PARTY_FORUM 있으면 `!파티`·자유채팅 제안·사람이 직접 올린 포스트 모두 포럼 포스트로. 태그 모집중→마감/취소 자동, 끝나면 보관. 포럼 포스트는 party-archive 정리 대상에서 뺌
- 노래 재생 기능은 다시 끔 (2026-12-02, 주인 결정). 오라클 데이터센터 IP라 유튜브 봇 판정이 쿠키·PO 토큰을 넣어도 몇 시간 만에 계속 걸림. 가정용 IP 경유(집 기기·유료 프록시)는 번거로워서 안 함. music.js·install 스크립트는 남겨둠, 서버의 yt-dlp·deno·bgutil-pot·쿠키는 정리

## 2026-12-13
- 차봇을 다른 서버에도 초대해서 번역만 쓰게 함 (주인 결정, 방법 1: 같은 봇 + 서버별 설정). 다른 서버 이벤트는 client.emit에서 걸러서 번역·수정·삭제 동기화만 처리, 나머지 기능은 우리 서버(HOME_GUILD)만. GPT/DeepL 한도는 같이 씀(상한 따로 안 둠). 다른 서버 대화는 비교 기록에 안 남김
