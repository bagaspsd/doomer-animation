"""STUB scorer: python qa_stub.py clip.mp4 --out DIR. Basic sanity numbers only (mean luminance, saturation, cut rate, motion);
exit 0 if sane, 2 if the clip is black/flat. The real judge is scripts/qa/score.py (agent "qa")."""
import json, os, subprocess, sys
import numpy as np
clip = sys.argv[1]
out = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else '.'
os.makedirs(out, exist_ok=True)
W, H = 90, 160
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', clip, '-vf', f'fps=10,scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
F = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).astype(float) / 255
lum = F.mean((1, 2, 3))
sat = (F.max(3) - F.min(3)).mean((1, 2))
d = np.abs(F[1:] - F[:-1]).mean((1, 2, 3))
cuts = int((d > max(0.12, 4 * np.median(d))).sum())
dur = len(F) / 10
rep = dict(engine='STUB qa_stub.py', seconds=dur, mean_luma=round(float(lum.mean()), 3), mean_saturation=round(float(sat.mean()), 3), cuts_per_min=round(cuts / dur * 60, 1), motion=round(float(d.mean()), 4))
json.dump(rep, open(os.path.join(out, 'score.json'), 'w'), indent=2)
print(json.dumps(rep))
sys.exit(2 if rep['mean_luma'] < 0.08 or rep['mean_saturation'] < 0.02 else 0)
