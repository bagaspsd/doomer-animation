// Camera envelope check: our whip / punch / bell zoom / dash cam vs the measured per-frame numbers of study/cam_mal.json (MAL.md 1.4). Writes out/fx2/cam_envelope.png data via python.
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { execSync } from 'child_process';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ctx = { window: {}, console }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['core.js', 'motion.js']) vm.runInContext(fs.readFileSync(path.join(root, 'engine2', f), 'utf8'), ctx);
const CB2 = ctx.CB2, T0 = 5, F = (k) => T0 + k / 30;
const rows = {};
const series = (cam, n, keyf) => { const out = []; for (let k = -1; k < n; k++) { const a = cam.at(F(k)), b = cam.at(F(k - 1)); out.push(keyf(a, b)); } return out; };
// 1. whip left (MAL f973-981: measured |pan| 25 (f973 start), 60.5, 38.2, 33.8, 25.6, 20.9, 16.9, 11.5, 8.7 px/f)
let cam = CB2.cam.make({ cx: 0, cy: 0, z: 1 }).whip(F(0), { dir: [-1, 0], ...CB2.cam.presets.whip, peak: 60.5 });
rows.whip = { ours: series(cam, 10, (a) => Math.abs(a.vx)).slice(1), ref: [60.5, 38.2, 33.8, 25.6, 20.9, 16.9, 11.5, 8.7] };
// 2. punch (MAL f340-344 zoom %/f 5.0 3.4 2.2 0.9 0.5; pan y -24 -21 -19 at f337-339)
cam = CB2.cam.make({ cx: 0, cy: 0, z: 1 }).punch(F(0), { ...CB2.cam.presets.punch, v: [0, -24] });
rows.punch_zoom = { ours: series(cam, 8, (a, b) => (a.z / b.z - 1) * 100).slice(1), ref: [5.0, 3.4, 2.2, 0.9, 0.5] };
// 3. bell zoom out (MAL f109-120: per-frame zoom % 0.8 1.6 2.8 4.3 5.7 6.0 7.7 6.0 3.4 4.1 2.6 1.4; total -36.6 %)
cam = CB2.cam.make({ cx: 0, cy: 0, z: 1 }).move(F(0), CB2.cam.presets.bell.dur, { z: 0.634 }, { sharp: CB2.cam.presets.bell.sharp });
rows.bell = { ours: series(cam, 13, (a, b) => (b.z / a.z - 1) * 100).slice(1), ref: [0.8, 1.6, 2.8, 4.3, 5.7, 6.0, 7.7, 6.0, 3.4, 4.1, 2.6, 1.4] };
// 4. dash cam (MAL f614-620 zoom %/f 7.0 13.2 13.1 10.0 6.9 3.9 3.3 ; +71 % total)
cam = CB2.cam.make({ cx: 0, cy: 0, z: 1 }).punch(F(0), { ...CB2.cam.presets.dashCam, v: [-56, -46] });
rows.dash = { ours: series(cam, 8, (a, b) => (a.z / b.z - 1) * 100).slice(1), ref: [7.0, 13.2, 13.1, 10.0, 6.9, 3.9, 3.3] };
// 5. follow, no overshoot check
cam = CB2.cam.make({ cx: 0, cy: 0, z: 1 }).follow(F(0), { to: { x: 250, y: 0 }, lag: 1, decay: 0.74 });
const fo = series(cam, 20, (a) => a.cx).slice(1); rows.follow = { ours: fo, ref: [], maxOvershoot: Math.max(0, Math.max(...fo) - 250) };
// peak/mean for bell
const bz = []; for (let i = 0; i <= 100; i++) bz.push(CB2.motion.bell(i / 100, 2.1)); let pk = 0; for (let i = 1; i <= 100; i++) pk = Math.max(pk, (bz[i] - bz[i - 1]) * 100);
rows.bellPeakMean = { sharp2_1: pk, sharp1_5: (() => { let m = 0, p = 0; for (let i = 1; i <= 100; i++) { const v = (CB2.motion.bell(i / 100, 1.5) - CB2.motion.bell((i - 1) / 100, 1.5)) * 100; m = Math.max(m, v); } return m; })() };
fs.writeFileSync(path.join(root, 'out/fx2/cam_rows.json'), JSON.stringify(rows, null, 1));
execSync('python3 ' + path.join(root, 'scripts/cam_plot.py'), { stdio: 'inherit' });
