#!/bin/bash
# One-shot gate.  run_compare.sh <kind> <source: old|rig|lib> [outdir] [extra render_sheet args, e.g. --module path.ts]
#   source old = src/engine/wojakdraw.ts (or --module), rig = src/engine/char/pose_adapter.ts, lib = traced elements in /home/user/ws/shared_char
# Exit 0 = GATE PASS (every hard check on every panel).  Outputs in outdir: render.png sidebyside.png overlay.png panels/*.png metrics.json report.md
set -e
HERE=$(cd "$(dirname "$0")" && pwd); PY=${PY:-/root/.claude/skills/reverse-video/.venv/bin/python}
K=$1; SRC=$2; OUT=${3:-out/compare/${K}_${SRC}}; shift 3 || true; mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
node "$HERE/render_sheet.mjs" --kind "$K" --source "$SRC" --out "$OUT/render.png" "$@"
$PY "$HERE/compare.py" --kind "$K" --test "$OUT/render.png" --out "$OUT" --label "$SRC"
