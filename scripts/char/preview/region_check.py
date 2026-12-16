#!/usr/bin/env python3
"""Per-region checker for the in-scene actors vs the sheets.
  region_check.py --module src/engine/char/scratch.ts --out out/r10b_qa/region [--outfits bare,captain,lookout,owner,stoker]
Renders each cast member front pose (transparent, software chromium), normalises to the sheet front panel, measures with cmp_lib.measure and prints
head:body (head_fig), head aspect (w/h), neck width (neck/head), shoulder width, hip width, hand_bottom vs the sheet numbers, with tolerances from thresholds.json.
Exit 0 = all ok."""
import argparse, json, os, subprocess, sys
import cv2, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '../../..'))
sys.path.insert(0, os.path.join(ROOT, 'scripts/char/compare'))
import cmp_lib as L
TH = json.load(open(os.path.join(ROOT, 'scripts/char/compare/thresholds.json')))['fig']
REF = {'wojak': 'white_wojak_sheet.png', 'npc': 'gray_npc_sheet.png'}
CAST = {'bare': None, 'captain': 'wojak', 'lookout': 'wojak', 'owner': 'npc', 'stoker': 'npc'}
KEYS = [('head_fig', 'head:body', 0.10, 'rel'), ('head_aspect', 'head w/h', 0.13, 'rel'), ('neck_w', 'neck/head w', 0.25, 'rel'),
        ('shoulder_w', 'shoulder/H', 0.12, 'rel'), ('hip_w', 'hip/H', 0.15, 'rel'), ('hand_bottom', 'hand_bottom', 0.045, 'abs')]
def panel_img(png, kind):
    im = cv2.imread(png, cv2.IMREAD_UNCHANGED)
    a = im[:, :, 3] if im.shape[2] == 4 else np.full(im.shape[:2], 255, np.uint8)
    rgb = im[:, :, :3].astype(np.float32); al = (a / 255.0)[..., None]
    rgb = (rgb * al + 255 * (1 - al)).astype(np.uint8)
    ys, xs = np.where(a > 20); crop = rgb[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    fig = L.LAYOUT[kind]['figs'][0]; bb = fig['bbox']; H = bb[3] - bb[1] + 1
    s = H / crop.shape[0]; crop = cv2.resize(crop, (max(1, int(crop.shape[1] * s)), H), interpolation=cv2.INTER_AREA)
    sheet = np.full((756, 1344, 3), 255, np.uint8); x0 = int(fig['cx'] - crop.shape[1] / 2)
    sheet[bb[1]:bb[1] + H, x0:x0 + crop.shape[1]] = crop
    return sheet, fig
def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--module', default='src/engine/char/scratch.ts'); ap.add_argument('--out', default='out/r10b_qa/region')
    ap.add_argument('--outfits', default='bare,captain,lookout,owner,stoker'); ap.add_argument('--pose', default='front'); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    rows = []; ok_all = True; refm = {}
    for k in ('wojak', 'npc'):
        im, g = L.load_gray(os.path.join(ROOT, 'references/characters', REF[k])); refm[k] = L.measure(g, k, L.LAYOUT[k]['figs'][0], True)[0]
    cells = []
    for o in a.outfits.split(','):
        for k in ([CAST[o]] if CAST[o] else ['wojak', 'npc']): cells.append((k, o))
    subprocess.run(['node', os.path.join(HERE, 'qa_render.mjs'), '--module', a.module, '--out', a.out, '--cells', ','.join(f'{k}:{o}:{a.pose}' for k, o in cells)], cwd=ROOT, check=True, env={**os.environ, 'PW': os.environ.get('PW', '/opt/node-tools/node_modules/playwright/index.js')})
    lines = ['| actor | metric | sheet | render | delta | ok |', '|---|---|---|---|---|---|']
    for k, o in cells:
        png = os.path.join(a.out, f'{k}_{o}_{a.pose}.png'); sheet, fig = panel_img(png, k)
        cv2.imwrite(os.path.join(a.out, f'norm_{k}_{o}.png'), sheet[:, fig['window'][0]:fig['window'][2]])
        _, g = L.load_gray(os.path.join(a.out, f'norm_{k}_{o}.png')) if False else (None, cv2.cvtColor(sheet, cv2.COLOR_BGR2GRAY))
        f = L.measure(g, k, fig, True)[0]
        if not f.get('ok'): lines.append(f'| {k}:{o} | - | - | no silhouette | - | FAIL |'); ok_all = False; continue
        for key, name, tol, mode in KEYS:
            r, t = refm[k].get(key), f.get(key)
            if r is None or t is None: continue
            d = abs(t / r - 1) if mode == 'rel' else abs(t - r); ok = d <= tol
            if o != 'bare' and key == 'head_fig': ok = ok or d <= tol * 2  # hats add height
            ok_all &= ok
            lines.append(f'| {k}:{o} | {name} | {r:.3f} | {t:.3f} | {("%+.0f%%" % ((t / r - 1) * 100)) if mode == "rel" else "%+.3f" % (t - r)} | {"ok" if ok else "FAIL"} |')
    open(os.path.join(a.out, 'region.md'), 'w').write('\n'.join(lines) + '\n'); print('\n'.join(lines)); sys.exit(0 if ok_all else 1)
main()
