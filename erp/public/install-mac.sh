#!/bin/bash
# WKLY DESK PC 프로그램 — 맥 한 줄 설치 (터미널로 받으면 '손상되었습니다 · 확인되지 않은 개발자' 창이 뜨지 않음)
# 쓰는 법: 터미널에 붙여 넣기 →  curl -fsSL https://wkly-erp.pages.dev/install-mac.sh | bash
set -e
URL="https://hophgcpszenrvchvbkav.supabase.co/storage/v1/object/public/desktop-releases/latest/WKLY-Intranet.dmg"
TMP="$(mktemp -d)"
echo "1/3 설치 파일을 받는 중입니다 (약 180MB)…"
curl -fL --progress-bar "$URL" -o "$TMP/wkly.dmg"
echo "2/3 설치하는 중입니다…"
MNT="$TMP/mnt"; mkdir -p "$MNT"
hdiutil attach "$TMP/wkly.dmg" -nobrowse -readonly -quiet -mountpoint "$MNT"
APP="$(ls -d "$MNT"/*.app | head -1)"
NAME="$(basename "$APP")"
DEST="/Applications"
[ -w "$DEST" ] || { DEST="$HOME/Applications"; mkdir -p "$DEST"; }
osascript -e "quit app \"${NAME%.app}\"" >/dev/null 2>&1 || true
sleep 1
rm -rf "$DEST/$NAME"
ditto "$APP" "$DEST/$NAME"
hdiutil detach "$MNT" -quiet || true
xattr -cr "$DEST/$NAME" 2>/dev/null || true
rm -rf "$TMP"
echo "3/3 끝났습니다. 프로그램을 엽니다: $DEST/$NAME"
open "$DEST/$NAME"
