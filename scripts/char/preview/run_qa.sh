#!/bin/bash
# One-shot QA of a scratch module.  scripts/char/preview/run_qa.sh <module.ts> [outdir] [extra qa.py args]
# e.g. scripts/char/preview/run_qa.sh src/engine/char/scratch_head.ts out/char/qa_head   (exit 0 = PASS)
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../../.." && pwd); cd "$ROOT"
export PW=${PW:-/opt/node-tools/node_modules/playwright/index.js}
PY=${PY:-/root/.claude/skills/reverse-video/.venv/bin/python}
M=${1:-src/engine/char/scratch.ts}; O=${2:-out/char/qa}; shift 2 2>/dev/null
exec $PY "$HERE/qa.py" --module "$M" --out "$O" "$@"
