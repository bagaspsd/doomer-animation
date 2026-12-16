#!/usr/bin/env python3
"""QA for from-scratch characters (PNG only, software chromium).
  qa.py --module src/engine/char/scratch_x.ts --out out/char/qa_x [--kinds wojak,npc] [--poses a,b,..] [--skip-bare] [--skip-seam]
Part 1 BARE: renders the turnaround+expression sheet and runs scripts/char/compare/compare.py (IoU, chamfer, head:body, shoulder, hip, arm, hand height,
        line weight, eye/mouth lines) against references/characters. Reuses cmp_lib/layout.json/thresholds.json.
Part 2 SEAMS: costumed renders (captain, lookout = wojak; owner, stoker = npc) x ~12 poses at 2x on transparent canvas; detector finds
        enclosed holes, thin white/light slits crossing garments or outlines, unclosed silhouette outline, jagged (scalloped) edges, detail bleed-through
        (skin/ink islands in garment fill), and line-weight spread. Annotated PNGs + report.md + metrics.json. Exit 0 = all hard checks pass."""
import argparse, json, os, subprocess, sys, shutil, tempfile
import cv2, numpy as np
from scipy import ndimage as ndi
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '../../..'))
CMP = os.path.join(ROOT, 'scripts/char/compare')
sys.path.insert(0, CMP)
S = 2  # render resolution factor (px per unit)
CAST = [('wojak', 'captain'), ('wojak', 'lookout'), ('npc', 'owner'), ('npc', 'stoker')]
POSES = ['front', '34', 'back', 'steer', 'wheel', 'shout', 'hips', 'point', 'shrug', 'walk', 'lean', 'chest']
GARMENT = {'captain': ('#1e2c63', '#1b2756'), 'lookout': ('#7a8a58', '#232a45'), 'owner': ('#1a1a20', '#6d6f78'), 'stoker': ('#b9b3a6', '#3f5f8f')}
SKIN = {'wojak': [(255, 255, 255), (236, 236, 236)], 'npc': [(168, 168, 168), (142, 142, 142)]}

def sh(cmd, **kw):
    return subprocess.run(cmd, check=kw.pop('check', True), **kw)

def hexrgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

# ------------------------------------------------------------------ part 1: bare compare
def bare(module, out, kinds):
    os.makedirs(out, exist_ok=True)
    shim_dir = tempfile.mkdtemp(prefix='qashim-', dir=HERE)
    shim = os.path.join(shim_dir, 'shim.ts')
    open(shim, 'w').write(f"export {{ drawChar as drawWojak }} from '{os.path.abspath(module)[:-3] if module.endswith('.ts') else module}';\nexport {{ wojakSpec }} from '{ROOT}/src/engine/char/pose_adapter';\n")
    res = {}
    try:
        for k in kinds:
            o = os.path.join(out, 'bare_' + k); os.makedirs(o, exist_ok=True)
            sh(['node', os.path.join(CMP, 'render_sheet.mjs'), '--kind', k, '--source', 'rig', '--module', shim, '--out', os.path.join(o, 'render.png')], cwd=ROOT)
            r = sh([sys.executable, os.path.join(CMP, 'compare.py'), '--kind', k, '--test', os.path.join(o, 'render.png'), '--out', o, '--label', os.path.basename(module)], cwd=ROOT, check=False, capture_output=True, text=True)
            mp = os.path.join(o, 'metrics.json')
            res[k] = json.load(open(mp)) if os.path.exists(mp) else {'error': (r.stderr or r.stdout)[-600:]}
    finally:
        shutil.rmtree(shim_dir, ignore_errors=True)
    return res

def summarize_bare(m):
    rows = []; ok = True
    def walk(d, path=''):
        if isinstance(d, dict):
            if 'checks' in d and isinstance(d['checks'], list):
                for c in d['checks']: rows.append((path, c))
            else:
                for k, v in d.items(): walk(v, path + '/' + str(k))
        elif isinstance(d, list):
            for i, v in enumerate(d): walk(v, path + f'[{i}]')
    walk(m)
    return rows

# ------------------------------------------------------------------ part 2: seam detector
def load_rgba(p):
    im = cv2.imread(p, cv2.IMREAD_UNCHANGED)
    a = im[:, :, 3]; rgb = cv2.cvtColor(im[:, :, :3], cv2.COLOR_BGR2RGB)
    return rgb, a

def comps(mask, min_area=1):
    lab, n = ndi.label(mask, structure=np.ones((3, 3)))
    out = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        m = lab[sl] == i; a = int(m.sum())
        if a >= min_area: out.append((sl, a, m))
    return out

def disc(r): return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))

def detect(rgb, a, kind, outfit):
    fg = a > 128
    H, W = fg.shape
    f = {'holes': [], 'slits': [], 'unclosed': [], 'jag': [], 'bleed': []}
    ys, xs = np.where(fg)
    if len(ys) == 0: return f, {'empty': True}
    bb = (xs.min(), ys.min(), xs.max(), ys.max())
    neck_y = ys.min() + int((ys.max() - ys.min()) * 0.30)  # head region above this row is skipped for slit / bleed tests (faces legitimately have thin white lines)
    # 1 enclosed transparent holes (gaps through the figure). Big ones are legit loops (arm akimbo), small are defects.
    bg = ~fg
    lab, n = ndi.label(bg)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        if i in border: continue
        m = lab[sl] == i; area = int(m.sum())
        dt = cv2.distanceTransform(np.pad(m, 1).astype(np.uint8), cv2.DIST_L2, 3).max()
        if area >= 6 and dt < 3.5 * S:  # slit / pinhole (< 7 units wide): a defect; wider enclosed loops (arm akimbo, finger gaps) are legit negative space
            f['holes'].append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop, area))
    # 2 thin light slits (white / pale lines inside garments & across outlines, below the head).  light = near-white or transparent-ish pale
    lum = rgb.astype(np.float32).mean(2)
    sat = rgb.max(2).astype(np.int16) - rgb.min(2)
    light = fg & (lum > 248) & (sat < 8)  # pure white only (skin white): cream stripes / cap / shirt are designed pale shapes
    thin = light & ~cv2.morphologyEx(light.astype(np.uint8), cv2.MORPH_OPEN, disc(3 * S // 2 + 1)).astype(bool)
    thin[:neck_y] = False
    # keep only slits whose surroundings are not skin-white regions: ring around it must be mostly dark ink / garment colour
    lightD = cv2.dilate(light.astype(np.uint8), disc(5 * S)).astype(bool)
    bigLight = cv2.morphologyEx(light.astype(np.uint8), cv2.MORPH_OPEN, disc(6 * S)).astype(bool)  # hands, white shirt bits, cuffs
    near_big = cv2.dilate(bigLight.astype(np.uint8), disc(2 * S)).astype(bool)
    for sl, area, m in comps(thin & ~near_big, 10 * S):
        h, w = m.shape
        if max(h, w) >= 8 * S:  # a line, not a dot
            x0, y0 = sl[1].start, sl[0].start
            mm = np.zeros_like(fg); mm[sl][m] = True
            ringm = cv2.dilate(mm.astype(np.uint8), disc(4 * S)).astype(bool) & ~mm & fg
            cl = [np.array(hexrgb(g), np.int16) for g in GARMENT[outfit]]
            gar = np.zeros_like(fg)
            for gcol in cl: gar |= np.abs(rgb.astype(np.int16) - gcol).sum(2) < 60
            if ringm.sum() == 0 or (ringm & gar).sum() / ringm.sum() < 0.35: continue  # must sit inside a garment (not a hand / face / collar detail)
            f['slits'].append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop, area))
    # 3 unclosed outline: silhouette ring (2.5 units inside the edge) must be ink. Pale runs = outline broken.
    er = cv2.erode(fg.astype(np.uint8), disc(int(1.0 * S))).astype(bool)
    er2 = cv2.erode(fg.astype(np.uint8), disc(int(3.0 * S))).astype(bool)
    ring = er & ~er2
    pale = ring & ((lum > 110) | (sat > 70))
    pale = cv2.morphologyEx(pale.astype(np.uint8), cv2.MORPH_CLOSE, disc(1)).astype(bool)
    for sl, area, m in comps(pale, 14 * S):
        f['unclosed'].append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop, area))
    # 4 jagged edges: silhouette contour high-frequency deviation
    cs, _ = cv2.findContours(fg.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    jagpts = 0; tot = 0
    for ct in cs:
        pts = ct[:, 0, :].astype(np.float32)
        if len(pts) < 60: continue
        sig = 2.5 * S
        sm = np.stack([ndi.gaussian_filter1d(pts[:, 0], sig, mode='wrap'), ndi.gaussian_filter1d(pts[:, 1], sig, mode='wrap')], 1)
        sm2 = np.stack([ndi.gaussian_filter1d(pts[:, 0], sig * 3, mode='wrap'), ndi.gaussian_filter1d(pts[:, 1], sig * 3, mode='wrap')], 1)
        d = np.linalg.norm(sm - sm2, axis=1)  # band-pass: wiggles between 2.5 and 7.5 units of arc
        bad = d > 0.55 * S
        # real corners also create band-pass energy; real jags alternate sign (oscillate). Use sign changes of the normal-projected deviation
        dv = sm - sm2
        t = np.gradient(sm2, axis=0); t /= (np.linalg.norm(t, axis=1, keepdims=True) + 1e-6)
        nsd = dv[:, 0] * -t[:, 1] + dv[:, 1] * t[:, 0]
        sg = np.sign(nsd) * (np.abs(nsd) > 0.25 * S)
        run = 0
        for i in range(len(pts)):
            win = sg[max(0, i - 12 * S):i + 12 * S]
            nz = win[win != 0]; flips = int(np.sum(nz[1:] * nz[:-1] < 0))
            if flips >= 3 and bad[i]: jagpts += 1; f['jag'].append((int(pts[i, 0]), int(pts[i, 1])))
        tot += len(pts)
    # 5 detail bleed-through: islands of skin colour or ink inside the torso garment fill (nipples, belly lines)
    gc = np.array(hexrgb(GARMENT[outfit][0]), np.int16)
    gm = fg & (np.abs(rgb.astype(np.int16) - gc).sum(2) < 60)
    gm[:ys.min() + int((ys.max() - ys.min()) * 0.40)] = False  # torso region only (collar / neck corners are designed)
    if gm.sum() > 2000:
        body = ndi.binary_fill_holes(cv2.morphologyEx(gm.astype(np.uint8), cv2.MORPH_CLOSE, disc(10 * S)).astype(bool))
        body = cv2.erode(body.astype(np.uint8), disc(5 * S)).astype(bool)
        foreign = body & ~gm
        skin_all = np.zeros_like(fg)
        for s_ in SKIN[kind]: skin_all |= (np.abs(rgb.astype(np.int16) - np.array(s_, np.int16)).sum(2) < 30)
        bigskin = cv2.dilate(cv2.morphologyEx(skin_all.astype(np.uint8), cv2.MORPH_OPEN, disc(10 * S)), disc(4 * S)).astype(bool)
        foreign &= ~bigskin  # hands / head / neck are skin by design; only SMALL islands (nipple sized) count
        skinm = np.zeros_like(fg)
        for s in SKIN[kind]: skinm |= (np.abs(rgb.astype(np.int16) - np.array(s, np.int16)).sum(2) < 30)
        ink = lum < 60
        for lbl, msk in (('skin', skinm), ('ink', ink)):
            for sl, area, m in comps(foreign & msk, 25 * S * S):
                h, w = m.shape
                circ = 4 * np.pi * area / (max(1.0, cv2.arcLength(cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0][0], True)) ** 2)
                if circ < 0.6 or area > 1400 * S * S / 4: continue  # nipple / belly-button sized round islands only; lines, collars, fingers are not
                isl = np.zeros_like(fg); isl[sl][m] = True
                ring = cv2.dilate(isl.astype(np.uint8), disc(7 * S)).astype(bool) & ~cv2.dilate(isl.astype(np.uint8), disc(5 * S)).astype(bool)
                if ring.sum() == 0 or (ring & gm).sum() / ring.sum() < 0.7: continue  # must be surrounded by plain garment fill
                f['bleed'].append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop, area, lbl))
    return f, {'bbox': [int(v) for v in bb], 'jag_frac': jagpts / max(1, tot)}

def annotate(rgb, a, f, path):
    bg = np.full_like(rgb, 255); al = (a.astype(np.float32) / 255)[..., None]
    im = (rgb * al + bg * (1 - al)).astype(np.uint8)
    im = cv2.cvtColor(im, cv2.COLOR_RGB2BGR)
    col = {'holes': (0, 0, 255), 'slits': (255, 0, 255), 'unclosed': (0, 140, 255), 'bleed': (0, 200, 0)}
    for k, c in col.items():
        for r in f[k]:
            x0, y0, x1, y1 = r[:4]; cv2.rectangle(im, (x0 - 8, y0 - 8), (x1 + 8, y1 + 8), c, 3)
            cv2.putText(im, k, (x0 - 8, max(14, y0 - 12)), cv2.FONT_HERSHEY_SIMPLEX, 0.7, c, 2, cv2.LINE_AA)
    for x, y in f['jag'][::3]: cv2.circle(im, (x, y), 9, (255, 0, 0), 2)
    cv2.imwrite(path, im)

LIM = {'holes': 0, 'slits': 0, 'unclosed': 0, 'jag': 25, 'bleed': 0}  # hard limits per render (jag counts contour points)

def seam(module, out, poses, cast):
    os.makedirs(out, exist_ok=True); raw = os.path.join(out, 'raw'); os.makedirs(raw, exist_ok=True)
    cells = ','.join(f'{k}:{o}:{p}' for k, o in cast for p in poses)
    sh(['node', os.path.join(HERE, 'qa_render.mjs'), '--module', module, '--out', raw, '--cells', cells, '--res', str(S)], cwd=ROOT)
    rows = []; ann = os.path.join(out, 'annotated'); os.makedirs(ann, exist_ok=True)
    for k, o in cast:
        for p in poses:
            rgb, a = load_rgba(os.path.join(raw, f'{k}_{o}_{p}.png'))
            f, info = detect(rgb, a, k, o)
            cnt = {n: len(v) for n, v in f.items()}
            ok = all(cnt[n] <= LIM[n] for n in LIM)
            if not ok or any(cnt.values()): annotate(rgb, a, f, os.path.join(ann, f'{k}_{o}_{p}.png'))
            rows.append({'kind': k, 'outfit': o, 'pose': p, 'counts': cnt, 'ok': ok, 'jag_frac': info.get('jag_frac'), 'boxes': {n: v[:6] for n, v in f.items() if n != 'jag'}})
    # contact sheet of everything (annotated where defective)
    tiles = []
    for r in rows:
        pth = os.path.join(ann, f"{r['kind']}_{r['outfit']}_{r['pose']}.png")
        if not os.path.exists(pth):
            rgb, a = load_rgba(os.path.join(raw, f"{r['kind']}_{r['outfit']}_{r['pose']}.png")); annotate(rgb, a, {n: [] for n in LIM}, pth)
        im = cv2.imread(pth); im = cv2.resize(im, (256, 256), interpolation=cv2.INTER_AREA)
        cv2.rectangle(im, (0, 0), (255, 255), (0, 160, 0) if r['ok'] else (0, 0, 255), 3)
        cv2.putText(im, f"{r['outfit']}/{r['pose']}", (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1, cv2.LINE_AA)
        tiles.append(im)
    per = len(poses); sheet_rows = [np.hstack(tiles[i:i + per]) for i in range(0, len(tiles), per)]
    cv2.imwrite(os.path.join(out, 'seam_contact.png'), np.vstack(sheet_rows))
    return rows

def selftest(module, out):
    """inject known defects into a clean render and require the detector to find every one (proves the detector is not blind)"""
    raw = os.path.join(out, 'selftest'); os.makedirs(raw, exist_ok=True)
    sh(['node', os.path.join(HERE, 'qa_render.mjs'), '--module', module, '--out', raw, '--cells', 'wojak:captain:front', '--res', str(S)], cwd=ROOT)
    rgb, a = load_rgba(os.path.join(raw, 'wojak_captain_front.png')); base, _ = detect(rgb, a, 'wojak', 'captain')
    tests = {}
    def mk(fn):
        r2, a2 = rgb.copy(), a.copy(); fn(r2, a2); f, _ = detect(r2, a2, 'wojak', 'captain'); return f
    ys, xs = np.where(a > 128); cx = int(np.median(xs)); y0, y1 = ys.min(), ys.max(); H = y1 - y0
    def white_slit(r, al): cv2.line(r, (cx - 150, y0 + int(H * .68)), (cx - 60, y0 + int(H * .68)), (255, 255, 255), 3)   # thigh/trouser white seam
    def hole(r, al): cv2.line(al, (cx - 135, y0 + int(H * .75)), (cx - 95, y0 + int(H * .75)), 0, 4)           # transparent slit through the leg
    def nipples(r, al):
        for dx in (-55, 55): cv2.circle(r, (cx + dx, y0 + int(H * .48)), 14, (255, 255, 255), -1)
    def unclosed(r, al):
        # break the left leg outline: paint a pale run over the outer edge at thigh height
        row = y0 + int(H * .80); xx = np.where(al[row] > 128)[0]; x = xx.min(); r[row - 12:row + 12, x:x + 8] = (240, 240, 240)
    def jag(r, al):
        # saw-tooth the right leg silhouette
        for k, row in enumerate(range(y0 + int(H * .62), y0 + int(H * .62) + 160, 8)):
            xx = np.where(al[row] > 128)[0]; xe = xx.max()
            if k % 2: al[row:row + 6, xe - 8:xe + 1] = 0
    for name, fn, key in (('white_slit', white_slit, 'slits'), ('hole', hole, 'holes'), ('nipples', nipples, 'bleed'), ('unclosed_outline', unclosed, 'unclosed'), ('jagged_edge', jag, 'jag')):
        f = mk(fn); tests[name] = (len(f[key]) > len(base[key]), len(base[key]), len(f[key]))
    return tests

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--module', default='src/engine/char/scratch.ts'); ap.add_argument('--out', default='out/char/qa')
    ap.add_argument('--kinds', default='wojak,npc'); ap.add_argument('--poses', default=','.join(POSES))
    ap.add_argument('--selftest', action='store_true', help='inject known defects and verify the detector finds them'); ap.add_argument('--skip-bare', action='store_true'); ap.add_argument('--skip-seam', action='store_true')
    ap.add_argument('--outfits', default=','.join(o for _, o in CAST))
    a = ap.parse_args()
    out = os.path.abspath(a.out); os.makedirs(out, exist_ok=True)
    mod = a.module if os.path.isabs(a.module) else os.path.join(ROOT, a.module)
    kinds = a.kinds.split(','); cast = [(k, o) for k, o in CAST if o in a.outfits.split(',')]
    if a.selftest:
        t = selftest(mod, out); [print(f'selftest {k}: {"DETECTED" if v[0] else "MISSED"} (clean {v[1]} -> injected {v[2]})') for k, v in t.items()]
        sys.exit(0 if all(v[0] for v in t.values()) else 1)
    L = [f'# QA report: {a.module}\n']; allok = True; metrics = {}
    if not a.skip_bare:
        b = bare(mod, out, kinds); metrics['bare'] = b
        L.append('## Part 1: bare turnaround vs reference sheets (compare.py hard checks)\n')
        for k in kinds:
            rows = summarize_bare(b[k]) if 'error' not in b[k] else []
            if 'error' in b[k]: L.append(f'- {k}: ERROR {b[k]["error"]}'); allok = False; continue
            bad = [(p, c) for p, c in rows if c.get('hard', True) and not c['ok']]
            L.append(f'### {k}: {"PASS" if not bad else "FAIL"} ({len(rows) - len(bad)}/{len(rows)} checks ok)  see bare_{k}/sidebyside.png, overlay.png, report.md\n')
            for p, c in bad: L.append(f"- FAIL {p} {c['name']}: value {c['value']} ref {c.get('ref')} tol {c['tol']}")
            allok &= not bad
            L.append('')
    if not a.skip_seam:
        rows = seam(mod, out, a.poses.split(','), cast); metrics['seam'] = rows
        L.append('## Part 2: seam detector on costumed renders (limits per render: ' + json.dumps(LIM) + ')\n')
        L.append('| outfit | pose | holes | slits | unclosed | jag pts | bleed | result |\n|---|---|---|---|---|---|---|---|')
        for r in rows:
            c = r['counts']; L.append(f"| {r['outfit']} | {r['pose']} | {c['holes']} | {c['slits']} | {c['unclosed']} | {c['jag']} | {c['bleed']} | {'PASS' if r['ok'] else 'FAIL'} |")
        nbad = sum(not r['ok'] for r in rows); allok &= nbad == 0
        L.append(f'\n{len(rows) - nbad}/{len(rows)} renders clean. Annotated defect PNGs: annotated/ (magenta=slit, red=hole, orange=unclosed outline, green=bleed-through, blue ring=jagged). Overview: seam_contact.png')
    L.insert(1, f'**OVERALL: {"PASS" if allok else "FAIL"}**\n')
    open(os.path.join(out, 'report.md'), 'w').write('\n'.join(L)); json.dump(metrics, open(os.path.join(out, 'metrics.json'), 'w'), default=str, indent=1)
    print('\n'.join(L[:2])); print('report:', os.path.join(out, 'report.md'))
    sys.exit(0 if allok else 1)
main()
