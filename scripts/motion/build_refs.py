#!/usr/bin/env python3
"""Rebuild docs/motion/ref_signals/ref_shots.json (shots, fast events, moves of every reference) from the dumped signals.
   /home/user/ws/r13/venv/bin/python build_refs.py"""
import os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cam_metrics as cm
REF = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs', 'motion', 'ref_signals')
PRIMARY = ['japan', 'lottery', 'memory']; EXTRA = ['railroads', 'tickets', 'jar']
out = {}
for n in PRIMARY + EXTRA:
    p = os.path.join(REF, n + '.npz')
    if not os.path.exists(p): continue
    sig = dict(np.load(p)); m, sh, ev = cm.metrics_from_signals(sig)
    out[n] = dict(shots=sh, events=ev, metrics=m, moves=cm.moves_from_signals(sig), primary=n in PRIMARY)
json.dump(out, open(os.path.join(REF, 'ref_shots.json'), 'w'))
print({n: (len(v['shots']), len(v['events']), len(v['moves'])) for n, v in out.items()})
