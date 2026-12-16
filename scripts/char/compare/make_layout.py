"""Builds layout.json: panel windows + reference anchors (figure feet / centre / top) measured from the two reference sheets."""
import cv2, json, numpy as np, sys, os
from scipy import ndimage as ndi
REF = os.environ.get('REFS', '/home/user/ws/refs9')
WIN = {
 'wojak': {'figs': [('front', [250, 0, 545, 500]), ('side34', [545, 0, 820, 500]), ('back', [820, 0, 1100, 500])],
           'heads': [('smirk', [0, 495, 270, 756]), ('angry', [270, 495, 540, 756]), ('shock', [540, 495, 805, 756]), ('worried', [805, 495, 1075, 756]), ('sad', [1075, 495, 1344, 756])]},
 'npc':   {'figs': [('front', [250, 0, 545, 400]), ('side34', [545, 0, 820, 400]), ('back', [820, 0, 1100, 400])],
           'heads': [('angry', [150, 395, 505, 756]), ('shock', [490, 395, 830, 756]), ('smirk', [830, 395, 1180, 756])]},
}
def sil(g, win):
    x0, y0, x1, y1 = win
    c = g[y0:y1, x0:x1]
    ink = (c < 240).astype(np.uint8)
    ink = cv2.dilate(ink, np.ones((3, 3), np.uint8))
    free = (ink == 0)
    lab, n = ndi.label(free)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    bg = np.isin(lab, [b for b in border if b])
    return ~bg
out = {'scale': 2.05, 'sheet': [1344, 756], 'zoomHead': {'wojak': 1.6, 'npc': 2.4}}
for kind, nm in [('wojak', 'white_wojak'), ('npc', 'gray_npc')]:
    g = cv2.cvtColor(cv2.imread(f'{REF}/{nm}_sheet.png'), cv2.COLOR_BGR2GRAY)
    k = {'figs': [], 'heads': []}
    for pid, w in WIN[kind]['figs'] + WIN[kind]['heads']:
        s = sil(g, w)
        # keep the largest component only
        lab, n = ndi.label(s)
        if n > 1:
            sizes = ndi.sum(s, lab, range(1, n + 1)); s = lab == (1 + int(np.argmax(sizes)))
        ys, xs = np.where(s)
        x0, y0 = w[0], w[1]
        d = {'id': pid, 'window': w, 'bbox': [int(xs.min() + x0), int(ys.min() + y0), int(xs.max() + x0), int(ys.max() + y0)]}
        d['cx'] = (d['bbox'][0] + d['bbox'][2]) / 2; d['feet'] = d['bbox'][3]; d['top'] = d['bbox'][1]
        (k['figs'] if (pid, w) in WIN[kind]['figs'] else k['heads']).append(d)
    out[kind] = k
    for d in k['figs'] + k['heads']: print(kind, d['id'], d['bbox'])
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'layout.json'), 'w'), indent=1)
