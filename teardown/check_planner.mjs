// Unit check for src/engine/kit/planner.ts: plans the Titanic words (and, as a control, each reference's own transcript) over many
// seeds and compares the cut/shot-length statistics with the reference bands.   node teardown/check_planner.mjs [--json out.json]
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const out = resolve(root, 'out/.planner.check.mjs');
mkdirSync(dirname(out), { recursive: true });
await build({ entryPoints: [resolve(root, 'src/engine/kit/planner.ts')], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error' });
const P = await import(pathToFileURL(out).href + '?' + Date.now());
const titanic = JSON.parse(readFileSync(resolve(root, 'src/films/titanic/words.json'), 'utf8'));
const refs = {};
for (const k of ['jar', 'japan', 'cashier', 'tickets', 'memory']) {
  const f = `/home/user/ws/ref5/${k}/work/cache/transcript.json`;
  try {
    const t = JSON.parse(readFileSync(f, 'utf8'));
    refs[k] = t.segments.flatMap((s) => s.words.map((w) => ({ w: w.w, s: w.s, e: w.e, p: '' })));
  } catch {}
}
const sets = { titanic, ...refs };
const SEEDS = 40;
let allOk = true;
const report = {};
for (const [name, words] of Object.entries(sets)) {
  const acc = {};
  let okSeeds = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const plan = P.planShots(words, { seed });
    const st = P.planStats(plan, words);
    const rows = P.checkPlan(st);
    if (rows.every((r) => r.ok)) okSeeds++;
    for (const r of rows) (acc[r.name] ||= []).push(r.value);
  }
  console.log(`\n== ${name}: ${words.length} words, ${(words[words.length - 1].e).toFixed(1)} s, ${SEEDS} seeds; seeds passing every band: ${okSeeds}/${SEEDS}`);
  report[name] = { seedsPassing: okSeeds, seeds: SEEDS, metrics: {} };
  const rows0 = P.checkPlan(P.planStats(P.planShots(words, { seed: 1 }), words));
  for (const r of rows0) {
    const v = acc[r.name].sort((a, b) => a - b);
    const med = v[Math.floor(v.length / 2)];
    const inBand = v.filter((x) => x >= r.band[0] && x <= r.band[1]).length;
    console.log(`  ${r.name.padEnd(46)} median ${med.toFixed(2).padStart(6)}  [p5 ${v[Math.floor(v.length * 0.05)].toFixed(2)} .. p95 ${v[Math.floor(v.length * 0.95)].toFixed(2)}]  band ${r.band[0]}..${r.band[1]}  in band ${inBand}/${SEEDS}  ${med >= r.band[0] && med <= r.band[1] ? 'PASS' : 'FAIL'}`);
    report[name].metrics[r.name] = { median: med, band: r.band, inBand, pass: med >= r.band[0] && med <= r.band[1] };
    if (name === 'titanic' && !(med >= r.band[0] && med <= r.band[1])) allOk = false;
  }
  const pb = P.planBest(words, {}); console.log(`  planBest: seed ${pb.seed}, all bands ok = ${pb.ok}`); if (name === 'titanic' && !pb.ok) allOk = false;
  // determinism
  const a = JSON.stringify(P.planShots(words, { seed: 7 }));
  const b = JSON.stringify(P.planShots(words, { seed: 7 }));
  if (a !== b) { console.log('  NOT DETERMINISTIC'); allOk = false; }
  // captions
  const cg = P.groupCaptions(words);
  const cl = cg.map((g) => g.e - g.s).sort((x, y) => x - y);
  const mix = [1, 2, 3].map((n) => (cg.filter((g) => g.words === n).length / cg.length).toFixed(2));
  console.log(`  captions: ${cg.length} groups, words 1/2/3 share ${mix.join('/')} (ref ~0.60/0.33/0.06), median hold ${cl[Math.floor(cl.length / 2)].toFixed(2)} s (ref 0.27-0.37)`);
  report[name].captions = { groups: cg.length, mix, medianHold: cl[Math.floor(cl.length / 2)] };
}
if (process.argv.includes('--json')) writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(report, null, 1));
console.log(allOk ? '\nTITANIC: ALL BANDS PASS (median over seeds), planner deterministic' : '\nTITANIC: SOME BANDS FAIL');
process.exit(allOk ? 0 : 1);
