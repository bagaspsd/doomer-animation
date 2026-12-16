#!/usr/bin/env python3
"""Frame-diff pop scan + speck + shimmer check on a clip.
usage: pop_scan.py clip.mp4 [--start FRAME0] [--out dir]
 - pop: luma mean-abs-diff between consecutive frames > 3.5 x the running median (window 61) and > 2.0 grey levels
 - speck: isolated near-black pixels (luma < 14 whose 7x7 ring median > 90) per frame; flags frames with > 12 isolated blobs of <= 9 px
 - shimmer: second temporal difference energy of the 3 px-blurred luma; flags frames > 4x the running median (and > 1.2)
Prints flagged frames (absolute frame = start + index) and saves full-res PNGs of them."""
import sys, os, cv2, numpy as np
clip = sys.argv[1]; start = 0; out = None
if '--start' in sys.argv: start = int(sys.argv[sys.argv.index('--start') + 1])
if '--out' in sys.argv: out = sys.argv[sys.argv.index('--out') + 1]
cap = cv2.VideoCapture(clip)
n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
prev = prev2 = None; D = []; S = []; SP = []; frames_small = []
idx = 0
keep = {}
while True:
    ok, fr = cap.read()
    if not ok: break
    g = cv2.cvtColor(fr, cv2.COLOR_BGR2GRAY)
    sm = cv2.resize(g, (270, 480), interpolation=cv2.INTER_AREA).astype(np.float32)
    bl = cv2.GaussianBlur(sm, (0, 0), 1.5)
    D.append(0.0 if prev is None else float(np.abs(sm - prev).mean()))
    S.append(0.0 if prev2 is None or prev is None else float(np.abs(bl - 2 * prevbl + prev2bl).mean()))
    # specks at full res downscaled by 2
    h = cv2.resize(g, (540, 960), interpolation=cv2.INTER_AREA)
    dark = (h < 14).astype(np.uint8)
    med = cv2.medianBlur(h, 7)
    nc, lab, st, _ = cv2.connectedComponentsWithStats(dark, connectivity=8)
    sp = 0
    for k in range(1, nc):
        a = st[k, cv2.CC_STAT_AREA]
        if a <= 4:
            x, y = st[k, 0], st[k, 1]
            box = dark[max(0, y - 6):y + 7, max(0, x - 6):x + 7]
            if int(box.sum()) == a and med[min(y, 959), min(x, 539)] > 90: sp += 1
    SP.append(sp)
    if len(keep) < 4000: keep[idx] = None
    prev2, prev = prev, sm
    prev2bl = prevbl if idx > 0 else bl
    prevbl = bl
    idx += 1
D = np.array(D); S = np.array(S); SP = np.array(SP)
def runmed(a, w=61):
    p = np.pad(a, (w // 2, w // 2), mode='edge'); return np.array([np.median(p[i:i + w]) for i in range(len(a))])
md = np.maximum(runmed(D), 0.3); ms = np.maximum(runmed(S), 0.15)
pops = [i for i in range(len(D)) if D[i] > 3.5 * md[i] and D[i] > 2.0]
shim = [i for i in range(len(S)) if S[i] > 4 * ms[i] and S[i] > 1.2]
specks = [i for i in range(len(SP)) if SP[i] > 8]
print(f'{clip}: {len(D)} frames; diff median {np.median(D):.2f} max {D.max():.2f}; pops {len(pops)}; shimmer {len(shim)}; specks {len(specks)}')
for name, L in (('POP', pops), ('SHIMMER', shim), ('SPECK', specks)):
    print(name, [start + i for i in L][:60])
if out:
    os.makedirs(out, exist_ok=True)
    want = sorted(set(pops + shim + specks))[:40]
    cap = cv2.VideoCapture(clip); i = 0
    while True:
        ok, fr = cap.read()
        if not ok: break
        if i in want: cv2.imwrite(os.path.join(out, f'f{start + i:05d}.png'), fr)
        i += 1
np.save((out or '/tmp') + '/diff.npy', D) if out else None
