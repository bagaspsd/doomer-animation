#!/usr/bin/env python3
"""Cut the three full-body figures out of the reference sheets into cell-style RGBA PNGs (1024x1024, feet at y=1008,
figure height ~900) so the defect gate can be run on the references themselves.  usage: sheet_cells.py OUTDIR"""
import sys, os, numpy as np, cv2
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
BOX = {'front': (290, 15, 500, 495), '34': (575, 15, 760, 495), 'back': (850, 15, 1050, 495)}
GBOX = {'front': (300, 15, 490, 380), '34': (585, 15, 745, 380), 'back': (870, 15, 1040, 380)}
for name, f, boxes in (('sheetw', 'white_wojak_sheet.png', BOX), ('sheetn', 'gray_npc_sheet.png', GBOX)):
    im = cv2.imread(os.path.join(ROOT, 'references/characters', f))
    for view, (x0, y0, x1, y1) in boxes.items():
        c = im[y0:y1, x0:x1]
        g = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY)
        bgm = (g > 235).astype(np.uint8)
        # background = near-white pixels connected to the crop border
        n, lab = cv2.connectedComponents(bgm, connectivity=4)
        border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
        bg = np.isin(lab, list(border))
        a = np.where(bg, 0, 255).astype(np.uint8)
        a = cv2.medianBlur(a, 3)
        ys, xs = np.where(a > 0)
        c = c[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        s = 900.0 / c.shape[0]
        c = cv2.resize(c, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC); a = cv2.resize(a, None, fx=s, fy=s, interpolation=cv2.INTER_LINEAR)
        canvas = np.zeros((1024, 1024, 4), np.uint8)
        h, w = a.shape
        ox = 512 - w // 2; oy = 1008 - h
        canvas[oy:oy + h, ox:ox + w, :3] = c; canvas[oy:oy + h, ox:ox + w, 3] = a
        cv2.imwrite(os.path.join(out, '%s_bare_%s.png' % (name, view)), canvas)
print('ok')
