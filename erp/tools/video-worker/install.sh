#!/bin/zsh
# 영상 편집 작업 처리기 설치 · 업데이트 (맥)
#   zsh install.sh                 → ~/.wkly-video-worker 에 설치 (설정 · 열쇠 파일은 그대로 둠)
#   zsh install.sh <다른 폴더>       → 시험용으로 따로 설치
# 하는 일: 코드와 글꼴 복사 · 파이썬 도구 설치. 예전 worker.mjs 는 worker.mjs.old 로 남긴다.
set -eu
cd "$(dirname "$0")"
DEST="${1:-$HOME/.wkly-video-worker}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
mkdir -p "$DEST/reel/fonts"
[[ -f "$DEST/worker.mjs" ]] && ! cmp -s worker.mjs "$DEST/worker.mjs" && cp "$DEST/worker.mjs" "$DEST/worker.mjs.old"
cp worker.mjs "$DEST/worker.mjs"
cp reel/*.py reel/requirements.txt "$DEST/reel/"
cp reel/D2Coding-Bold.woff2 reel/D2Coding-LICENSE.txt ../../public/fonts/board/Pretendard-ExtraBold.woff2 ../../public/fonts/board/Pretendard-LICENSE.txt "$DEST/reel/fonts/"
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
(cd "$DEST" && venv/bin/python -c "from reel import make, shots; shots.FaceBlur(); print('설치 완료')")
