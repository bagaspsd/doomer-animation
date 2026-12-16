"""Collect the reference pacing numbers from the measure.py output of the reference shorts into template/looks/pacing_targets.json.

python scripts/pipeline/ref_targets.py [/home/user/ws/ref5]    (default dir: ../ref5 next to the project, or $REF5)
The story pipeline's `plan` step compares the plan's cut statistics with these ranges (min..max over the references).
"""
import glob, json, os, sys

root = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('REF5', '/home/user/ws/ref5')
out = {}
for p in sorted(glob.glob(os.path.join(root, '*', 'work', 'measures.json'))):
    d = json.load(open(p))
    name = p.split(os.sep)[-3]
    s = d.get('shots') or {}
    sp = d.get('speech') or {}
    dur = (d.get('format') or {}).get('duration')
    if not s:
        continue
    out[name] = dict(duration=dur, shots=s.get('count'), cuts_per_min=s.get('cuts_per_min'), mean=s.get('mean'), median=s.get('median'),
                     p10=s.get('p10'), p90=s.get('p90'), under_1s_pct=s.get('under_1s_pct'), over_4s_pct=s.get('over_4s_pct'),
                     words=sp.get('words'), wpm=round(sp.get('words', 0) / dur * 60, 1) if dur and sp.get('words') else None)
rng = {}
for k in ['cuts_per_min', 'mean', 'median', 'p10', 'p90', 'under_1s_pct', 'over_4s_pct', 'wpm']:
    v = [x[k] for x in out.values() if x.get(k) is not None]
    if v:
        rng[k] = [min(v), max(v)]
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'template', 'looks', 'pacing_targets.json')
json.dump(dict(source=root, videos=out, range=rng), open(dst, 'w'), indent=2)
print(f'{len(out)} references -> {os.path.normpath(dst)}')
print(json.dumps(rng))
