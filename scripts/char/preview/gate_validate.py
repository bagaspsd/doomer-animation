#!/usr/bin/env python3
"""Precision / recall of defect_gate.py.
  gate_validate.py CELLDIR SHEETDIR OUTDIR
Sets:
  CLEAN   reference-sheet figures (sheetw_*, sheetn_*)  -> must PASS (false alarms = precision loss)
  SYNTH   the same sheet figures with injected defects (disc on chest, jagged shard behind neck, thick/thin outline patch,
          skin patch on a garment, gap through the neck)             -> must FAIL with the right check (recall)
  CELLS   every preview cell: labelled by eye? no: reported as 'flagged by check' counts, defects listed in the report
"""
import sys, os, glob, json, types, cv2, numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import defect_gate as dg

cells, sheets, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)


def run(path, **kw):
    a = types.SimpleNamespace(mode='cell', u=None, cx=None, neck_y=None, hatless=False, no_wh=False, no_body=False, pick='big')
    dg.CUR[0] = path
    rgb, flags, g = dg.analyse(path, a)
    return flags, g


def inject(src, kind, g, dst):
    im = cv2.imread(src, cv2.IMREAD_UNCHANGED)
    cx, u = int(g['cx']), g['u']
    ch, sh = g['chin'], g['shoulder']
    if kind == 'disc':      # pasted flat disc on the chest (like the captain's collar bubble)
        cv2.circle(im, (cx, int(sh + 0.45 * u)), int(0.25 * u), (246, 244, 238, 255), -1)
        cv2.circle(im, (cx, int(sh + 0.45 * u)), int(0.25 * u), (17, 17, 17, 255), 3)
    elif kind == 'shard':   # jagged white fragment standing up behind the neck, detached from the head
        x = int(cx - 0.5 * u)
        pts = np.array([[x, ch + 8], [x + 8, ch - int(0.30 * u)], [x + 17, ch - int(0.12 * u)], [x + 26, ch + 8]])
        cv2.fillPoly(im, [pts], (250, 250, 250, 255)); cv2.polylines(im, [pts], True, (17, 17, 17, 255), 3)
    elif kind == 'thick':   # bloated outline along the left silhouette edge of the torso
        a_ = im[..., 3] > 128
        for y in range(int(sh + 0.4 * u), int(sh + 1.3 * u)):
            xs = np.where(a_[y])[0]
            if len(xs): cv2.line(im, (int(xs.min()) + 4, y), (int(xs.min()) + 4, y + 1), (17, 17, 17, 255), 16)
    elif kind == 'gap':     # transparent seam through the neck
        cv2.rectangle(im, (cx - int(0.2 * u), ch), (cx + int(0.2 * u), ch + 7), (0, 0, 0, 0), -1)
    elif kind == 'dust':    # detached speck of skin colour away from the body
        cv2.circle(im, (cx + int(1.6 * u), int(sh + 0.5 * u)), 12, (250, 250, 250, 255), -1)
    cv2.imwrite(dst, im)


res = {'clean': [], 'synth': [], 'cells': []}
want = {'disc': 'b', 'shard': 'a', 'thick': 'c', 'gap': 'd', 'dust': 'a'}
for p in sorted(glob.glob(os.path.join(sheets, '*.png'))):
    f, g = run(p)
    res['clean'].append(dict(name=os.path.basename(p), flags=[x['check'] for x in f]))
    for k in want:
        if k == 'shard' and False: continue
        dst = os.path.join(out, 'syn_%s_%s' % (k, os.path.basename(p)))
        inject(p, k, g, dst)
        f2, _ = run(dst)
        checks = [x['check'] for x in f2]
        res['synth'].append(dict(name=os.path.basename(dst), want=want[k], flags=checks, hit=want[k] in checks))
for p in sorted(glob.glob(os.path.join(cells, '*.png'))):
    f, g = run(p)
    res['cells'].append(dict(name=os.path.basename(p), flags=[x['check'] + ':' + x['region'] for x in f]))

nclean = len(res['clean']); fp = sum(1 for c in res['clean'] if c['flags'])
ns = len(res['synth']); tp = sum(1 for s in res['synth'] if s['hit'])
# clean-flag in synthetic set also counts: flags that are not the injected check on a clean base = false positives
extra = sum(1 for s in res['synth'] for c in s['flags'] if c != s['want'])
summ = dict(clean_cells=nclean, clean_false_alarms=fp, synth_cells=ns, synth_detected=tp, recall=tp / max(1, ns),
            synth_extra_flags=extra,
            precision_synth=tp / max(1, tp + sum(1 for s in res['synth'] if any(c != s['want'] for c in s['flags']))))
res['summary'] = summ
json.dump(res, open(os.path.join(out, 'validate.json'), 'w'), indent=1)
print(json.dumps(summ, indent=1))
for s in res['synth']:
    if not s['hit']: print('MISS', s['name'], s['flags'])
