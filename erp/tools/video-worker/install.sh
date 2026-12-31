#!/bin/zsh
# 영상 편집 작업 처리기 설치 · 업데이트 (맥)
#   zsh install.sh                 → ~/.wkly-video-worker 에 설치 (설정 · 열쇠 파일은 그대로 둠)
#   zsh install.sh <다른 폴더>       → 시험용으로 따로 설치
#   VOICE_HOME=<편집실 W_Automation 폴더> 를 앞에 붙이면 그 폴더의 목소리를 쓰도록 설정에 적는다
# 하는 일: 코드와 글꼴 복사 · 파이썬 도구 설치. 예전 worker.mjs 는 worker.mjs.old 로 남긴다.
set -eu
cd "$(dirname "$0")"
DEST="${1:-$HOME/.wkly-video-worker}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
mkdir -p "$DEST/reel/fonts" "$DEST/portfolio"
[[ -f "$DEST/worker.mjs" ]] && ! cmp -s worker.mjs "$DEST/worker.mjs" && cp "$DEST/worker.mjs" "$DEST/worker.mjs.old"
cp worker.mjs reel-plan.mjs "$DEST/"
cp reel/*.py reel/lockup.png reel/cover.png reel/music-arpent.mp3 reel/music-arpent-LICENSE.txt reel/requirements.txt reel/icons.json "$DEST/reel/"
cp portfolio/*.py portfolio/*.mjs "$DEST/portfolio/"
cp ../../public/fonts/board/Pretendard-Black.woff2 reel/D2Coding-Bold.woff2 reel/D2Coding-LICENSE.txt ../../public/fonts/board/Pretendard-ExtraBold.woff2 ../../public/fonts/board/Pretendard-Bold.woff2 ../../public/fonts/board/Pretendard-Regular.woff2 ../../public/fonts/board/Pretendard-LICENSE.txt ../../public/studio/reel/BlackHanSans.woff2 ../../public/studio/reel/BlackHanSans-LICENSE.txt "$DEST/reel/fonts/"
if [[ ! -x "$DEST/venv/bin/python" ]]; then
  if command -v uv >/dev/null; then uv venv --python 3.12 "$DEST/venv"; else python3 -m venv "$DEST/venv"; fi
fi
if command -v uv >/dev/null; then
  uv pip install -q --python "$DEST/venv/bin/python" -r reel/requirements.txt
  uv pip install -q --python "$DEST/venv/bin/python" --no-deps deface==1.5.0
else
  "$DEST/venv/bin/python" -m pip install -q -r reel/requirements.txt
  "$DEST/venv/bin/python" -m pip install -q --no-deps deface==1.5.0
fi
(cd "$DEST" && venv/bin/python -c "import brotli, pikepdf; from fontTools import subset; from portfolio import build; from reel import cover, hooks, look, make, shots, two; shots.FaceBlur(); look.end_card(); cover.draw(look.end_card(), '가', ['나'], ['다']); two.title('가', '나'); hooks.draw('ask', [look.end_card()], [None], dict(name='가', lines=['나', '다'])); print('설치 완료')")

if [[ -n "${VOICE_HOME:-}" && -f "$DEST/config.json" ]]; then
  node -e 'const fs=require("fs"),[f,v]=process.argv.slice(1),c=JSON.parse(fs.readFileSync(f,"utf8"));c.voice_home=v;fs.writeFileSync(f,JSON.stringify(c,null,2))' "$DEST/config.json" "$VOICE_HOME"
fi

# 자동 실행 설정: 드라이브의 '온라인 전용' 파일을 내려받을 수 있게 한다.
# 이 값이 없으면 launchd 가 켠 프로그램은 온라인 전용 파일을 열지 못해(Resource deadlock avoided) 영상이 몇 개만 쓰인다.
PLIST="$HOME/Library/LaunchAgents/com.thewklyn.video-worker.plist"
if [[ "$DEST" == "$HOME/.wkly-video-worker" && -f "$PLIST" ]]; then
  /usr/libexec/PlistBuddy -c "Set :MaterializeDatalessFiles true" "$PLIST" 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :MaterializeDatalessFiles bool true" "$PLIST"
  launchctl bootout "gui/$(id -u)/com.thewklyn.video-worker" 2>/dev/null || true
  sleep 2
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "작업 처리기를 새 코드로 다시 켰습니다."
fi
