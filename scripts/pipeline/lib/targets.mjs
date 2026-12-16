// Reference pacing targets for the plan check: teardown/pacing_spec.json (agent "pacing") if it has numbers we can read,
// else template/looks/pacing_targets.json (collected from the references' measure.py output by ref_targets.py).
import { P, exists, readJson } from './common.mjs';

function dig(o, names, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 5) return undefined;
  for (const n of names) if (typeof o[n] === 'number') return o[n];
  for (const v of Object.values(o)) {
    const r = dig(v, names, depth + 1);
    if (r !== undefined) return r;
  }
  return undefined;
}

export function pacingTargets() {
  const out = { source: 'none', cutsPerMin: null, median: null, mean: null, under1s: null, over4s: null, prior: { mean: [1.3, 2.0], note: 'the brief: "a cut every ~1.3-2 s"' } };
  const spec = P('teardown/pacing_spec.json');
  if (exists(spec)) {
    const j = readJson(spec, {});
    const cpm = dig(j, ['cuts_per_min', 'cutsPerMin', 'cut_rate_per_min']);
    const med = dig(j, ['median_shot_len', 'shot_len_median', 'median']);
    if (cpm !== undefined || med !== undefined) {
      out.source = 'teardown/pacing_spec.json';
      out.cutsPerMin = cpm !== undefined ? [cpm * 0.75, cpm * 1.25] : null;
      out.median = med !== undefined ? [med * 0.7, med * 1.3] : null;
      return out;
    }
  }
  const t = P('template/looks/pacing_targets.json');
  if (exists(t)) {
    const r = readJson(t, {}).range ?? {};
    out.source = 'template/looks/pacing_targets.json (measure.py of the references)';
    const w = (x, f = 0.3) => (x ? [x[0] * (1 - f), x[1] * (1 + f)] : null);
    out.cutsPerMin = w(r.cuts_per_min);
    out.median = w(r.median);
    out.mean = w(r.mean);
    out.under1s = w(r.under_1s_pct, 0.6);
    out.over4s = w(r.over_4s_pct, 0.6);
  }
  return out;
}
