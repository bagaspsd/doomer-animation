#!/usr/bin/env python3
"""Compare a rendered character sheet to the reference sheet.
  compare.py --kind wojak|npc --test render.png [--ref ref.png] --out dir [--thresholds t.json] [--label name]
Writes: metrics.json, report.md, sidebyside.png (ref | test), overlay.png (per-panel fitted: ref red, test blue, both black),
panels/<id>.png (ref | test | overlay | diff per panel), and prints GATE PASS/FAIL + score. Exit code 0 pass, 1 fail."""
import argparse, json, os, sys
import cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cmp_lib import *

def get(d, k):
    v = d.get(k); return None if v is None or (isinstance(v, float) and np.isnan(v)) else float(v)

def checks_for(res, kind, panel_id, is_fig, TH):
    T = TH['fig' if is_fig else 'head']; r, t = res['ref'], res['test']; C = []
    def add(name, val, ok, tol, ref=None, hard=True):
        C.append({'name': name, 'value': val, 'ref': ref, 'ok': bool(ok), 'tol': tol, 'hard': hard})
    if not t.get('ok'):
        add('present', None, False, 'object found'); return C
    add('iou', res['iou'], res['iou'] >= T['iou']['min'], f">= {T['iou']['min']}")
    add('chamfer_rel', res['chamfer_rel'], res['chamfer_rel'] <= T['chamfer_rel']['max'], f"<= {T['chamfer_rel']['max']} (of height)")
    fs = res['fit_scale']; lo, hi = TH['soft']['fit_scale']
    add('fit_scale', fs, lo <= fs <= hi, f"{lo}..{hi} (sheet scale 2.05)", hard=False)
    def rel(name, key, kk=None, scale=1.0):
        a, b = get(r, key), get(t, key)
        if a is None and b is None: return
        if a is None or b is None: add(name, b, False, 'measurable on both', a); return
        b *= scale; d = abs(b / a - 1) if a else 9
        add(name, b, d <= T[kk or name]['rel'], f"+-{int(T[kk or name]['rel'] * 100)}% of ref", a)
    def ab(name, key):
        a, b = get(r, key), get(t, key)
        if a is None and b is None: return
        if a is None or b is None: add(name, b, False, 'detected on both (detector missed one side: soft)', a, hard=False); return
        add(name, b, abs(b - a) <= T[name]['abs'], f"+-{T[name]['abs']}", a)
    # line weight is compared at the fitted scale (the fit rescales the render's strokes too)
    rel('line_px', 'line_px', scale=res['fit_scale'])
    if is_fig:
        rel('head_fig', 'head_fig'); rel('head_aspect', 'head_aspect'); rel('shoulder_w', 'shoulder_w'); rel('hip_w', 'hip_w')
        if panel_id != 'side34': rel('arm_t', 'arm_t')
        ab('hand_bottom', 'hand_bottom')
        if panel_id != 'back': ab('eye_y', 'face_eye_y'); ab('mouth_y', 'face_mouth_y')
    else:
        ab('eye_y', 'face_eye_y'); ab('mouth_y', 'face_mouth_y')
        c = res['face_heat_corr']; add('face_heat_corr', c, c >= T['face_heat_corr']['min'], f">= {T['face_heat_corr']['min']}")
    return C

def tojson(o):
    if isinstance(o, dict): return {k: tojson(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [tojson(v) for v in o]
    if isinstance(o, (np.floating,)): return float(o)
    if isinstance(o, (np.integer,)): return int(o)
    if isinstance(o, (np.bool_,)): return bool(o)
    return o

def label(img, text):
    out = img.copy(); cv2.rectangle(out, (0, 0), (out.shape[1], 16), (255, 255, 255), -1)
    cv2.putText(out, text, (3, 12), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 0), 1, cv2.LINE_AA); return out

def run(kind, ref_path, test_path, out, TH, name=''):
    os.makedirs(os.path.join(out, 'panels'), exist_ok=True)
    imr, gr = load_gray(ref_path); imt, gt = load_gray(test_path)
    thr = INK_THR[kind]
    overlay = np.full(imr.shape, 255, np.uint8)
    panels = {}; allchecks = []
    for is_fig, lst in ((True, LAYOUT[kind]['figs']), (False, LAYOUT[kind]['heads'])):
        for p in lst:
            res, mr, mt, w = compare_panel(gr, gt, kind, p, is_fig)
            C = checks_for(res, kind, p['id'], is_fig, TH); res['checks'] = C; res['is_fig'] = is_fig
            panels[p['id']] = res; allchecks += [(p['id'], c) for c in C]
            x0, y0, x1, y1 = p['window']
            if res['test'].get('ok'):
                M = np.array(res['M'], np.float32)
                tw = cv2.warpAffine(imt, M, (imt.shape[1], imt.shape[0]), flags=cv2.INTER_LINEAR, borderValue=(255, 255, 255))
                tg = cv2.cvtColor(tw, cv2.COLOR_BGR2GRAY)
            else:
                tg = np.full_like(gt, 255)
            ir = (gr[y0:y1, x0:x1] < thr + 40); it = (tg[y0:y1, x0:x1] < thr + 40)
            ov = np.full((y1 - y0, x1 - x0, 3), 255, np.uint8)
            ov[ir & ~it] = (40, 40, 230); ov[it & ~ir] = (230, 120, 20); ov[ir & it] = (0, 0, 0)  # BGR: ref red, test blue
            overlay[y0:y1, x0:x1] = ov
            # panel strip: ref | test (raw) | overlay | silhouette diff
            sd = np.full((y1 - y0, x1 - x0, 3), 255, np.uint8)
            fm = w if res['test'].get('ok') else np.zeros_like(mr)
            a = mr[y0:y1, x0:x1]; b = fm[y0:y1, x0:x1]
            sd[a & b] = (200, 200, 200); sd[a & ~b] = (60, 200, 60); sd[b & ~a] = (60, 60, 230)  # green = reference only (missed), red = render only (extra)
            def marks(img, f):
                img = img.copy()
                if not f.get('ok'): return img
                hb = f['head_bbox']; Wd = hb[2] - hb[0] + 1; Hd = hb[3] - hb[1] + 1
                if 'face_eye_y' in f:
                    for xf in (f['face_eye_xl'], f['face_eye_xr']): cv2.circle(img, (int(hb[0] + xf * Wd), int(hb[1] + f['face_eye_y'] * Hd)), 6, (0, 160, 0), 1)
                if 'face_mouth_y' in f: cv2.drawMarker(img, (int(hb[0] + f['face_mouth_x'] * Wd), int(hb[1] + f['face_mouth_y'] * Hd)), (200, 0, 200), cv2.MARKER_CROSS, 10, 1)
                cv2.rectangle(img, (hb[0], hb[1]), (hb[2], hb[3]), (200, 160, 0), 1)
                return img
            strip = np.hstack([label(marks(imr, res['ref'])[y0:y1, x0:x1], 'REF (o=eyes +=mouth box=head)'), label(marks(imt, res['test'])[y0:y1, x0:x1], 'RENDER'), label(ov, 'OVERLAY ref=red render=blue'),
                               label(sd, f"SIL iou {res.get('iou', 0):.2f} (green=missed red=extra)")])
            cv2.imwrite(os.path.join(out, 'panels', f'{kind}_{p["id"]}.png'), strip)
    # score: fraction of hard checks passed, plus the gate
    hard = [c for _, c in allchecks if c['hard']]
    passed = sum(c['ok'] for c in hard)
    score = 100.0 * passed / max(1, len(hard))
    gate = all(c['ok'] for c in hard)
    sb = np.hstack([imr, imt]); sb = np.vstack([np.full((18, sb.shape[1], 3), 255, np.uint8), sb])
    cv2.putText(sb, 'REFERENCE', (10, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1); cv2.putText(sb, f'RENDER {name}', (imr.shape[1] + 10, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1)
    cv2.imwrite(os.path.join(out, 'sidebyside.png'), sb); cv2.imwrite(os.path.join(out, 'overlay.png'), overlay)
    summary = {'kind': kind, 'name': name, 'score': score, 'gate': 'PASS' if gate else 'FAIL', 'n_hard': len(hard), 'n_pass': passed, 'panels': panels}
    json.dump(tojson(summary), open(os.path.join(out, 'metrics.json'), 'w'), indent=1)
    L = [f'# compare {kind} {name}: GATE {summary["gate"]}  score {score:.1f}/100  ({passed}/{len(hard)} hard checks)\n']
    for pid, res in panels.items():
        L.append(f'## {pid}  iou={res.get("iou", 0):.3f} chamfer={res.get("chamfer_rel", 0):.4f} scale={res.get("fit_scale", 0):.3f}')
        for c in res['checks']:
            v = 'n/a' if c['value'] is None else f"{c['value']:.4f}"; r = '' if c['ref'] is None else f" (ref {c['ref']:.4f})"
            L.append(f"- {'ok  ' if c['ok'] else ('FAIL' if c['hard'] else 'warn')} {c['name']}: {v}{r}  need {c['tol']}")
    open(os.path.join(out, 'report.md'), 'w').write('\n'.join(L) + '\n')
    return summary

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--kind', required=True); ap.add_argument('--test', required=True); ap.add_argument('--ref'); ap.add_argument('--out', required=True)
    ap.add_argument('--thresholds', default=os.path.join(HERE, 'thresholds.json')); ap.add_argument('--label', default='')
    a = ap.parse_args()
    ref = a.ref or f"/home/user/ws/refs9/{'white_wojak' if a.kind == 'wojak' else 'gray_npc'}_sheet.png"
    s = run(a.kind, ref, a.test, a.out, json.load(open(a.thresholds)), a.label)
    fails = [(pid, c['name']) for pid, r in s['panels'].items() for c in r['checks'] if c['hard'] and not c['ok']]
    print(f"{a.kind} {a.label}: GATE {s['gate']}  score {s['score']:.1f}/100  failed: {fails[:14]}{'...' if len(fails) > 14 else ''}")
    sys.exit(0 if s['gate'] == 'PASS' else 1)
