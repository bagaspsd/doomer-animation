#!/usr/bin/env python3
"""costume_sheet.py --kind wojak --cells dir --out sheet.png : grid (costume x view) of transparent cells, each with the bare reference silhouette
(red line, scaled x2.05 to char units, feet y=1000) as the fit guide: a costume that is far outside the red line is off the traced body."""
import argparse, json, os, sys
import cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cmp_lib import *
ap = argparse.ArgumentParser(); ap.add_argument('--kind', default='wojak'); ap.add_argument('--cells', required=True); ap.add_argument('--out', required=True); ap.add_argument('--cell', type=int, default=360)
a = ap.parse_args()
ref = {'wojak': '/home/user/ws/refs9/white_wojak_sheet.png', 'npc': '/home/user/ws/refs9/gray_npc_sheet.png'}[a.kind]
im, g = load_gray(ref); keys = json.load(open(os.path.join(a.cells, 'keys.json'))); views = ['front', 'side34', 'back']
guides = {}
for p in LAYOUT[a.kind]['figs']:
    m = silhouette(g, p['window']); cnt, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    guides[p['id']] = (cnt, p)
C = a.cell; rows = []
for k in keys:
    cells = []
    for v in views:
        fp = os.path.join(a.cells, f'cell_{k}_{v}.png')
        c = cv2.imread(fp, cv2.IMREAD_UNCHANGED); bg = np.full((1024, 1024, 3), 255, np.uint8)
        al = c[:, :, 3:4] / 255.0; bg = (c[:, :, :3] * al + bg * (1 - al)).astype(np.uint8)
        cnt, p = guides[v]
        pts = [((q[0][0] - p['cx']) * 2.05 + 512, (q[0][1] - p['feet']) * 2.05 + 1000) for cn in cnt for q in cn]
        cv2.polylines(bg, [np.array(pts, np.int32).reshape(-1, 1, 2)], True, (40, 40, 230), 2, cv2.LINE_AA)
        cells.append(cv2.resize(bg[40:1024, 100:924], (int(C * 824 / 984), C), interpolation=cv2.INTER_AREA))
    row = np.hstack(cells); cv2.putText(row, k, (6, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 0, 0), 1, cv2.LINE_AA); rows.append(row)
cv2.imwrite(a.out, np.vstack(rows)); print('wrote', a.out, len(rows), 'costumes')
