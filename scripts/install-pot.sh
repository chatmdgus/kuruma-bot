#!/usr/bin/env bash
# install-pot.sh — 유튜브 봇 판정 줄이는 PO 토큰 도구(bgutil-ytdlp-pot-provider) 설치 (MUSIC_POT)
#  - 서버 Node가 20이라(bgutil은 22 이상 필요) install-music.sh로 깐 ~/bin/deno로 돌림
#  - 토큰 서버: pm2 프로세스 bgutil-pot, 127.0.0.1:4416 에만 열림 (바깥에선 접속 불가)
#  - yt-dlp 플러그인: ~/.config/yt-dlp/plugins/bgutil-ytdlp-pot-provider.zip → yt-dlp가 알아서 씀 (music.js 수정 필요 없음)
#  다시 실행하면 최신 버전으로 다시 깜. 버전 지정: bash scripts/install-pot.sh 2.0.2
set -euo pipefail
DENO="$HOME/bin/deno"; YTDLP="$HOME/bin/yt-dlp"
[ -x "$DENO" ] && [ -x "$YTDLP" ] || { echo "!! ~/bin/deno·yt-dlp 없음 → 먼저 bash scripts/install-music.sh"; exit 1; }
command -v pm2 >/dev/null || { [ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"; }
command -v pm2 >/dev/null || { echo "!! pm2를 못 찾음"; exit 1; }

REPO=Brainicism/bgutil-ytdlp-pot-provider
TAG="${1:-$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | grep -m1 '"tag_name"' | cut -d'"' -f4)}"
[ -n "$TAG" ] || { echo "!! 최신 버전을 못 알아냄 (버전을 직접 넣어서 다시: bash scripts/install-pot.sh 2.0.2)"; exit 1; }
echo "== bgutil $TAG"

DIR="$HOME/bgutil-ytdlp-pot-provider"
rm -rf "$DIR"
git clone -q --depth 1 --single-branch --branch "$TAG" "https://github.com/$REPO.git" "$DIR"
cd "$DIR/server"
"$DENO" install --allow-scripts=npm:canvas --frozen

echo "== yt-dlp 플러그인"
mkdir -p "$HOME/.config/yt-dlp/plugins"
curl -fL --retry 3 -o "$HOME/.config/yt-dlp/plugins/bgutil-ytdlp-pot-provider.zip" \
  "https://github.com/$REPO/releases/download/$TAG/bgutil-ytdlp-pot-provider.zip"

echo "== 토큰 서버 (pm2: bgutil-pot)"
pm2 delete bgutil-pot >/dev/null 2>&1 || true
pm2 start "$DENO" --name bgutil-pot --interpreter none --cwd "$DIR/server/node_modules" \
  -- run --allow-env --allow-net --allow-ffi=. --allow-read=. ../src/main.ts
pm2 save >/dev/null

set +e +o pipefail
echo "== 확인 (20초 정도 걸림)"
sleep 12
curl -fsS http://127.0.0.1:4416/ping && echo "  ← 토큰 서버 응답 OK" || echo "!! 토큰 서버 응답 없음 → pm2 logs bgutil-pot --lines 30"
CK=""; [ -f "$HOME/yt-cookies.txt" ] && { cp "$HOME/yt-cookies.txt" /tmp/ytc-test.txt; CK="--cookies /tmp/ytc-test.txt"; }   # 원본 쿠키는 안 건드림
"$YTDLP" -v --ignore-config --js-runtimes "deno:$DENO" $CK --no-playlist -O title 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' 2>&1 \
  | grep -E "PO Token Providers|not a bot|^ERROR|^Never Gonna" | head -5
rm -f /tmp/ytc-test.txt
free -m | head -2
