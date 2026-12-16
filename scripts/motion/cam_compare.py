#!/usr/bin/env python3
"""Compare a clip with the reference distribution; PASS/FAIL per metric.
   /home/user/ws/r13/venv/bin/python cam_compare.py clip.mp4 [--signals clip_signals.npz] [--json]
Reference data: docs/motion/ref_signals/{japan,lottery,memory}.npz (per-frame signals from cam_metrics.py --dump) and ref_shots.json.
Tolerances (why they are what they are):
 * Shot-level metrics (tpk, v0, v1, peak speed, peak/mean, net roll, handheld bands, overshoot) and class fractions: the clip has n shots; we
   draw n (<= 10) shots with replacement from the pooled reference shots 4000 times and take their median (fraction for classes).  The tolerance band is
   the p5..p95 of those medians, i.e. "what a clip of n reference-like shots would show 90 % of the time".  Few shots => wide band, as it must be.
 * Frame/rate metrics (cut rate, image-speed percentiles, still/fast fractions, fast events per minute, vignette, sharpness): the band is
   p5..p95 of the same metric over every window of the clip's length (10-20 s, stride 2.5 s; a longer clip is cut into 20 s windows and its median window tested) of the three references, widened by 15 % of the median.
 * Fast-event metrics (peak speed, duration): bootstrap over the pooled reference fast events, as for shots.
"""
import sys, os, json, argparse
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cam_metrics as cm
REF = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs', 'motion', 'ref_signals')
SHOT = [('tpk', 'time of peak speed / shot length'), ('v0', 'speed at shot start / peak'), ('v1', 'speed at shot end / peak'), ('vpk', 'peak image speed %W/frame'),
        ('pom', 'peak / mean speed'), ('roll_net_abs', '|net roll| per shot deg'), ('hh13', 'quiet-window 1-3 Hz px'), ('hh38', 'quiet-window 3-8 Hz px'),
        ('rh13', 'quiet-window roll 1-3 Hz deg'), ('os', 'overshoot of move end (fraction)')]
CLS = ['decay', 'ramp', 'bell', 'drift']
FRAME = ['cuts_per_min', 'vimg_p50', 'vimg_p90', 'vimg_p99', 'zoom_speed_p90', 'pan_speed_p90', 'roll_speed_p90', 'frac_still', 'frac_fast', 'fast_per_min', 'vig_mean', 'sharp_med']
EVENT = [('vpk', 'fast event peak %W/frame'), ('dur50', 'fast event duration above half peak, s'), ('dur_all', 'fast event total duration, s')]


def boot(pool, n, f, B=4000, seed=1):
    r = np.random.default_rng(seed); pool = np.asarray(pool, float); pool = pool[~np.isnan(pool)]
    if len(pool) < 5: return None
    return np.percentile([f(r.choice(pool, n)) for _ in range(B)], [5, 95])


def windows(sig, win, stride=2.5):
    fps = float(sig['fps']); n = len(sig['d1']); w = int(win * fps); s = int(stride * fps)
    return [cm.metrics_from_signals(sig, i0, min(n, i0 + w))[0] for i0 in range(0, max(1, n - w + 1), s)]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('--signals'); ap.add_argument('--json', action='store_true'); a = ap.parse_args()
    sig = dict(np.load(a.signals)) if a.signals else cm.compute_signals(a.video)
    m, shots, ev = cm.metrics_from_signals(sig)
    ref = json.load(open(os.path.join(REF, 'ref_shots.json')))
    rs = [s for v in ref.values() for s in v['shots'] if s['cls'] != 'still']; re_ = [e for v in ref.values() for e in v['events']]
    cs = [s for s in shots if s['cls'] != 'still']
    rows = []
    def add(name, desc, v, band, med):
        ok = band is not None and not np.isnan(v) and band[0] <= v <= band[1]
        rows.append(dict(metric=name, desc=desc, clip=None if np.isnan(v) else float(v), lo=None if band is None else float(band[0]), ref_median=float(med), hi=None if band is None else float(band[1]), ok=bool(ok)))
    n = min(10, max(3, len(cs)))   # cap: between-video differences keep long clips from earning an ever narrower band
    for k, d in SHOT:
        pool = [s[k] for s in rs]; cv = np.array([s[k] for s in cs], float); cv = cv[~np.isnan(cv)]
        if len(cv) == 0: continue
        add('shot_' + k, d, np.median(cv), boot(pool, min(10, max(3, len(cv))), np.median), np.nanmedian(pool))
    for c in CLS:
        add('frac_' + c, 'share of moving shots classed ' + c, np.mean([s['cls'] == c for s in cs]) if cs else np.nan,
            boot([float(s['cls'] == c) for s in rs], n, np.mean), np.mean([s['cls'] == c for s in rs]))
    win = min(20.0, max(10.0, len(sig['d1']) / float(sig['fps'])))
    CW = windows(sig, win) if len(sig['d1']) / float(sig['fps']) > 1.5 * win else [m]   # long clip: median over its own windows
    W_ = []
    for k, v in ref.items(): W_ += windows(dict(np.load(os.path.join(REF, k + '.npz'))), win)   # all six references
    for k in FRAME:
        vals = np.array([w.get(k, 0.0) for w in W_ if (k in w or k in ('fast_per_min', 'frac_fast', 'frac_still'))], float)
        p5, p50, p95 = np.percentile(vals, [5, 50, 95])
        cvv = [w.get(k, 0.0 if k in ('fast_per_min', 'frac_fast', 'frac_still') else np.nan) for w in CW]
        add(k, 'window metric', np.nanmedian(cvv), (p5 - 0.15 * abs(p50), p95 + 0.15 * abs(p50)), p50)
    for k, d in EVENT:
        if ev: add('event_' + k, d, np.median([e[k] for e in ev]), boot([e[k] for e in re_], min(10, max(3, len(ev))), np.median), np.median([e[k] for e in re_]))
    # ---- per-move rules (works for a single long shot: every speed bump between two valleys is one move)
    mrows = []
    pool_all = [mv for v in ref.values() for mv in v.get('moves', [])]
    cmoves = cm.moves_from_signals(sig)
    for mv in cmoves:
        grp = (mv['cs'], mv['ce'])
        pool = [p for p in pool_all if (p['cs'], p['ce']) == grp]
        if len(pool) < 12: pool = pool_all; grp = 'all'
        res = {}
        for k in ('dur', 'vpk', 'pom', 'roll_rate', 'hh13', 'hh38', 'os'):
            pv = np.array([p[k] for p in pool], float); pv = pv[~np.isnan(pv)]
            if len(pv) < 8 or np.isnan(mv[k]): continue
            lo, hi = np.percentile(pv, [5, 95]); med = np.median(pv); mar = 0.1 * abs(med)
            res[k] = (bool(lo - mar <= mv[k] <= hi + mar), float(mv[k]), float(lo - mar), float(hi + mar))
        # shape rule: nearest neighbour distance in (tpk, v0, v1) to the pooled reference moves must not exceed the p90 of the pool's own leave-one-out NN distances
        X = np.array([[p['tpk'], p['v0'], p['v1']] for p in pool]); x = np.array([mv['tpk'], mv['v0'], mv['v1']])
        dn = np.sqrt(((X - x) ** 2).sum(1)).min()
        D = np.sqrt(((X[:, None] - X[None]) ** 2).sum(2)); np.fill_diagonal(D, 9); thr = np.percentile(D.min(1), 90)
        res['shape'] = (bool(dn <= thr), float(dn), 0.0, float(thr))
        mrows.append(dict(t0=mv['t0'], dur=mv['dur'], cls=mv['cls'], censored=grp, rules={k: dict(ok=v[0], value=v[1], lo=v[2], hi=v[3]) for k, v in res.items()}))
    for r in mrows:
        for k, v in r['rules'].items(): v['ok'] = bool(v['ok'])
    nshots = len(cs)
    if nshots < 3:   # too few shots for the shot-level bootstrap: judge by moves only
        rows = [r for r in rows if not r['metric'].startswith(('shot_', 'frac_'))]
    nf = sum(not r['ok'] for r in rows)
    if a.json: print(json.dumps(dict(rows=rows, moves=mrows), indent=1)); return
    print(f'clip: {len(cs)} moving shots, {len(ev)} fast events, {len(sig["d1"])/float(sig["fps"]):.1f} s\n')
    print(f'{"metric":22s} {"clip":>9s} {"lo(p5)":>9s} {"ref med":>9s} {"hi(p95)":>9s}  verdict  meaning')
    for r in rows:
        f = lambda x: '   nan' if x is None else f'{x:9.3f}'
        print(f'{r["metric"]:22s} {f(r["clip"])} {f(r["lo"])} {r["ref_median"]:9.3f} {f(r["hi"])}  {"PASS" if r["ok"] else "FAIL"}     {r["desc"]}')
    print(f'\n{len(rows)-nf}/{len(rows)} PASS, {nf} FAIL')
    print('\nPER-MOVE RULES (each speed bump of the clip vs the pooled reference moves of the same kind; rule limits = p5..p95 +-10 %)')
    keys = ['dur', 'vpk', 'pom', 'shape', 'roll_rate', 'hh13', 'hh38', 'os']
    print(f'{"t0":>6s} {"dur":>5s} {"class":>6s} {"kind":>12s} ' + ' '.join(f'{k:>10s}' for k in keys))
    mf = 0
    for r in mrows:
        cells = []
        for k in keys:
            v = r['rules'].get(k)
            if v is None: cells.append(f'{"-":>10s}')
            else: cells.append(f'{("PASS" if v["ok"] else "FAIL")+" "+format(v["value"], ".2f"):>10s}'); mf += (not v['ok'])
        print(f'{r["t0"]:6.2f} {r["dur"]:5.2f} {r["cls"]:>6s} {str(r["censored"]):>12s} ' + ' '.join(cells))
    for r in mrows:
        for k, v in r['rules'].items():
            if not v['ok']: print(f'  move {r["t0"]:.2f}s {k}: {v["value"]:.3f} outside [{v["lo"]:.3f}, {v["hi"]:.3f}]')
    print(f'\n{sum(len(r["rules"]) for r in mrows)-mf}/{sum(len(r["rules"]) for r in mrows)} move rules PASS')
    sys.exit(1 if (nf or mf) else 0)


if __name__ == '__main__':
    main()
