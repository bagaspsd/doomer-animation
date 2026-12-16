#!/usr/bin/env python3
"""measure_ink.py DIR_OR_MP4 [...] --out ink.json [--fps 1]
Per frame: head-outline width (radial run, p10/p50/p90 per frame), midline wobble rms (px), limb thickness, straight-stroke thickness, other-stroke thickness,
ink RGB. Aggregates mean/p10/p90 over frames. Frames are processed at 1080 wide. Uses 4 processes."""
import sys, os, glob, json, argparse, subprocess
import numpy as np, cv2
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(__file__))
import inkmod

def one(path):
    img = cv2.imread(path)
    if img is None: return None
    if img.shape[1] != 1080: img = cv2.resize(img, (1080, int(img.shape[0] * 1080 / img.shape[1])), interpolation=cv2.INTER_AREA)
    S, C = inkmod.classify(img)
    r = dict(frame=os.path.basename(path))
    if C is None: return r
    for c in ('limb', 'straight', 'other'):
        m = C['cls'] == c
        if m.sum() > 30:
            r[c + '_med'] = float(np.median(C['th'][m])); r[c + '_n'] = int(m.sum())
    m = (C['cls'] == 'straight')
    ok = m & ~np.isnan(C['res'])
    if ok.sum() > 30: r['straight_wobble_rms'] = float(np.sqrt(np.mean(C['res'][ok] ** 2)))
    ok = (C['cls'] == 'other') & ~np.isnan(C['res'])
    if ok.sum() > 30: r['curve_resid_rms'] = float(np.sqrt(np.mean(C['res'][ok] ** 2)))
    r['ink_rgb'] = inkmod.ink_colour(img, S)
    runs, wob = [], []
    for sh in C['shapes']:
        h = inkmod.head_outline(img, sh)
        if h: runs += list(h['run']); wob += list(h['wobble'])
    if len(runs) >= 30:
        runs = np.array(runs); wob = np.array(wob)
        r.update(head_n=len(runs), head_p10=float(np.percentile(runs, 10)), head_p50=float(np.median(runs)), head_p90=float(np.percentile(runs, 90)), head_wobble_rms=float(np.sqrt((wob ** 2).mean())), head_shapes=len(C['shapes']))
    return r

def agg(rows):
    out = {}
    keys = set(k for r in rows for k, v in r.items() if isinstance(v, float))
    for k in sorted(keys):
        v = np.array([r[k] for r in rows if k in r]); out[k] = dict(n=len(v), mean=float(v.mean()), p10=float(np.percentile(v, 10)), p90=float(np.percentile(v, 90)))
    cols = np.array([r['ink_rgb'] for r in rows if r.get('ink_rgb')])
    if len(cols): out['ink_rgb'] = dict(n=len(cols), mean=cols.mean(0).tolist(), p10=np.percentile(cols, 10, axis=0).tolist(), p90=np.percentile(cols, 90, axis=0).tolist())
    return out

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('inputs', nargs='+'); ap.add_argument('--out'); ap.add_argument('--fps', type=float, default=1)
    a = ap.parse_args(); res = {}
    for p in a.inputs:
        if os.path.isdir(p): fs = sorted(glob.glob(p + '/*.png'))
        elif p.lower().endswith('.png'): fs = [p]
        else:
            d = '/tmp/mi_' + os.path.basename(p); os.makedirs(d, exist_ok=True)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-vf', f'fps={a.fps}', d + '/t%04d.png']); fs = sorted(glob.glob(d + '/*.png'))
        with Pool(4) as pool: rows = [r for r in pool.map(one, fs) if r]
        res[os.path.basename(p.rstrip('/'))] = dict(frames=rows, agg=agg(rows))
        print('==', p, len(rows), 'frames')
        for k, v in res[os.path.basename(p.rstrip('/'))]['agg'].items():
            print(f'  {k:20s}', {kk: (np.round(vv, 2).tolist() if not isinstance(vv, int) else vv) for kk, vv in v.items()})
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)
