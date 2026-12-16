"""Leave-one-out calibration: score each reference against bands built from the other four; also score extra videos (e.g. titanic).
  calibrate.py [--pad-pass 0.2 --pad-warn 0.75] [extra_id=pkl ...]   -> prints table, writes teardown/calibration.json"""
import sys, os, json, pickle, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import build_reference as br, score as sc, qa_profile as pf, audiometrics as am

ap = argparse.ArgumentParser()
ap.add_argument('--pad-pass', type=float, default=0.40); ap.add_argument('--pad-warn', type=float, default=0.60)
ap.add_argument('--spec', default=sc.DEFAULT_SPEC)
ap.add_argument('--extra', nargs='*', default=[])      # id=cachepkl[:audio_json]
a = ap.parse_args()
spec = json.load(open(a.spec))
refs = spec['refs']
res = {}
def run(name, vals, others):
    bo = {}
    for m, info in spec['metrics'].items():
        bo[m] = br.bands([spec['metrics'][m]['values'][o] for o in others], a.pad_pass, a.pad_warn)
    rows = sc.judge(vals, spec, bands_override=bo)
    S = sc.summarise(rows)
    res[name] = dict(summary=S, fails=[r['metric'] for r in rows if r['status'] == 'FAIL'], warns=[r['metric'] for r in rows if r['status'] == 'WARN'],
                     failsA=[r['metric'] for r in rows if r['status'] == 'FAIL' and r['tier'] == 'A'])
    print(f"{name:<9} {S['verdict']:<5} score {S['score']:5.1f}  A-fail {S['tierA_fail']}  FAIL: {','.join(res[name]['fails'])}")
for k in refs:
    run(k, spec['per_ref'][k], [o for o in refs if o != k])
for e in a.extra:
    n, rest = e.split('=', 1)
    aj = None
    if ':' in rest: rest, aj = rest.split(':', 1)
    P, _ = pf.video_profile('x', cache=rest)
    if aj: P.update({k: v for k, v in json.load(open(aj)).items() if v is not None})
    run(n, P, refs)          # candidates are scored against all five
json.dump(res, open(os.path.join(os.path.dirname(a.spec), 'calibration.json'), 'w'), indent=1)
