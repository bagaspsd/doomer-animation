#!/usr/bin/env bash
# Run every measured gate on a clip: bash scripts/motion/run_gates.sh out/titanic2/mt11.mp4 [name]
# (needs /home/user/ws/r13/venv with opencv; see docs/motion/*.md for what each gate means)
set -u
V=${1:?clip}; N=${2:-$(basename "$V" .mp4)}
PY=/home/user/ws/r13/venv/bin/python; M=$(dirname "$0"); D=$M/../../docs/motion; O=out/gates/$N; mkdir -p "$O"
echo "== frames (black/white/missing)"; node "$M/../check-frames.mjs" "$V" 2>&1 | tail -3
echo "== camera curves (cam_compare)"; $PY "$M/cam_compare.py" "$V" 2>&1 | tee "$O/cam.txt" | tail -45
echo "== shot catalogue vs bands"; $PY "$M/shot_catalogue.py" "$V" --out "$O/shots.json" --strips "$O/strips" --md "$O/shots.md" --name "$N" --bands "$D/ref_bands.json" --check 2>&1 | tee "$O/shots.txt" | tail -30
echo "== look gate (10 s windows)"; $PY "$M/look_gate.py" check "$V" --gate "$D/look_gate.json" --fps 2 --out "$O/look" 2>&1 | tee "$O/look.txt" | tail -30
