#!/usr/bin/env bash
# 공개 세금 계산기를 정해 둔 판으로 받아(처음 한 번) 인터넷 · 환경 변수 없이 돌린다.
set -euo pipefail
export PIP_DISABLE_PIP_VERSION_CHECK=1
here="$(cd "$(dirname "$0")" && pwd)"
home="${TAX_CALC_HOME:-${TMPDIR:-/tmp}/wkly-tax-calc-1.13.0}"
want=a7af7c3b54d5d388b1e805794590466cb273a8593508fbd300d9a08a7734c1a1
if [ ! -x "$home/v/bin/python" ] || [ ! -f "$home/ok" ]; then
  mkdir -p "$home/w"
  python3 -m venv "$home/v"
  "$home/v/bin/pip" -q download --no-deps -d "$home/w" -r "$here/requirements.txt"
  got="$(sha256sum "$home"/w/korean_tax_calc_mcp-1.13.0-*.whl | cut -d' ' -f1)"
  [ "$got" = "$want" ] || { echo "받은 파일이 살펴본 판과 다릅니다: $got" >&2; exit 1; }
  "$home/v/bin/pip" -q install "$home"/w/korean_tax_calc_mcp-1.13.0-*.whl
  touch "$home/ok"
fi
run=(env -i PATH=/usr/bin:/bin HOME="$home" PYTHONIOENCODING=utf-8 "$home/v/bin/python" -I "$here/calc.py" "$@")
# 인터넷을 끊을 수 없으면 돌리지 않음
unshare -rn true 2>/dev/null || { echo "이 컴퓨터에서는 인터넷을 끊고 돌릴 수 없어 멈춥니다." >&2; exit 1; }
exec unshare -rn "${run[@]}"
