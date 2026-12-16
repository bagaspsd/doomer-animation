// The rig gate: node tools/measure_rig.mjs [--md out.md]. Bundles tools/gate_entry.ts, runs it in the preinstalled headless
// Chromium, and prints a PASS/FAIL table (measured vs tolerance). Exit code 1 if anything fails.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = path.join(root, 'scratch');
fs.mkdirSync(tmp, { recursive: true });
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [path.join(root, 'tools/gate_entry.ts'), '--bundle', '--format=iife', `--outfile=${tmp}/gate.js`, '--log-level=error'], { stdio: 'inherit' });
fs.writeFileSync(`${tmp}/gate.html`, '<html><body><script src="gate.js"></script></body></html>');
const chrome = process.env.REMOTION_BROWSER || '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
const dom = execFileSync(chrome, ['--no-sandbox', '--disable-gpu', '--virtual-time-budget=60000', '--dump-dom', `file://${tmp}/gate.html`], { maxBuffer: 1 << 28, timeout: 300000 }).toString();
const m = dom.match(/<pre id="out">([\s\S]*?)<\/pre>/);
if (!m) { console.error('gate produced no output (a script error?)\n' + dom.slice(0, 600)); process.exit(2); }
const res = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
let fails = 0;
const f3 = (v) => (Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(3));
const lines = ['| group | who | view | case | metric | measured | tolerance | |', '|---|---|---|---|---|---|---|---|'];
for (const r of res.rows) {
  if (!r.ok) fails++;
  lines.push(`| ${r.group} | ${r.who} | ${r.view} | ${r.name} | ${r.metric} | ${f3(r.v)}${r.unit ? ' ' + r.unit : ''} | ${f3(r.lo)} .. ${f3(r.hi)} | ${r.ok ? 'PASS' : 'FAIL'} |`);
}
const table = lines.join('\n');
const arg = process.argv.indexOf('--md');
if (arg > 0) fs.writeFileSync(process.argv[arg + 1], `# Rig gate\n\n${res.rows.length - fails}/${res.rows.length} PASS, ${fails} FAIL\n\n${table}\n\nNotes:\n${res.notes.map((n) => '- ' + n).join('\n')}\n`);
console.log(fails ? lines.filter((l, i) => i < 2 || l.endsWith('FAIL |')).join('\n') : `ALL ${res.rows.length} CHECKS PASS`);
console.log(res.notes.join('\n'));
console.log(`${res.rows.length - fails}/${res.rows.length} pass`);
process.exit(fails ? 1 : 0);
