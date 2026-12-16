// Numeric verification of camera.ts (no renderer): node via esbuild bundle. See teardown/camera_tools/README in camera_spec.md.
import * as THREE from 'three';
import { RECIPES, ShotKind, planShotCamera, handheld, push, camSpeed, EASE, HEAD_FRAC, frameFor, stumbleSubject, apertureFor, DOF, blurRadiusPx, sampleShotLength, nextKind, whip, blurSubframes, hfov } from '../../src/engine/kit/camera';
const S = stumbleSubject(new THREE.Vector3(0, 0, 0), 1.7, 0);
const proj = (c: any, p: THREE.Vector3) => {
  const cam = new THREE.PerspectiveCamera(c.fov, 9 / 16, 0.05, 500); cam.position.copy(c.pos); cam.up.set(0, 1, 0); cam.lookAt(c.tgt); if (c.roll) cam.rotateZ(c.roll); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const v = p.clone().project(cam); return { x: v.x, y: v.y, z: v.z };
};
const out: any = { recipes: {}, handheld: {}, sizes: {} };
// 1. sizes: projected head diameter / frame height and head-centre position from the top, at t=0, handheld off
for (const sz of Object.keys(HEAD_FRAC) as any[]) {
  if (sz === 'INS') continue;
  const r = push(S, sz, { dur: 1, pct: 0, hand: 0, fov: 76 });
  const c = r(0);
  const hc = S.pos.clone().add(new THREE.Vector3(0, S.height * (S.headY ?? 0.9), 0));
  const top = proj(c, hc.clone().add(new THREE.Vector3(0, S.head! / 2, 0))), bot = proj(c, hc.clone().add(new THREE.Vector3(0, -S.head! / 2, 0))), mid = proj(c, hc);
  out.sizes[sz] = { headDiaFracOfFrameH: +((top.y - bot.y) / 2).toFixed(3), target: HEAD_FRAC[sz as keyof typeof HEAD_FRAC], headCentreFromTop: +((1 - mid.y) / 2).toFixed(2) };
}
// 2. each recipe: apparent scale of the subject over time, vs the ease
for (const k of Object.keys(RECIPES) as ShotKind[]) {
  const r = RECIPES[k]; const dur = r.refDur;
  const p = planShotCamera(k, S, dur, { seed: 2 });
  const n = 21, sc: number[] = [], ang: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = p.rig(dur * i / (n - 1));
    const a = proj(c, new THREE.Vector3(0, 0.1, 0)), b = proj(c, new THREE.Vector3(0, 1.6, 0));
    sc.push(Math.abs(b.y - a.y));
    const d = c.pos.clone().sub(c.tgt); ang.push(Math.asin(d.y / d.length()) * 180 / Math.PI);
  }
  const grow = (sc[n - 1] / sc[0] - 1) * 100;
  const sp = camSpeed(p.rig, dur * 0.5);
  out.recipes[k] = { dur, growthPct: +grow.toFixed(1), recipePct: +p.pct.toFixed(1), elStart: +ang[0].toFixed(0), elEnd: +ang[n - 1].toFixed(0), midDegPerSec: +sp.degPerSec.toFixed(1), blurSub: blurSubframes(p.rig, dur * 0.5), fov: p.rig(0).fov, subj0: +sc[0].toFixed(2) };
}
// 3. profile check: normalised growth curve of a whipIn / drift / whipOut push vs the target numbers
for (const e of ['drift', 'whipIn', 'whipOut'] as const) {
  const r = push(S, 'MS', { dur: 1, pct: 100, hand: 0, ease: e });
  const sc = [0, 0.1, 0.2, 0.33, 0.5, 0.67, 0.8, 1].map((u) => { const c = r(u); const a = proj(c, new THREE.Vector3(0, 0.1, 0)), b = proj(c, new THREE.Vector3(0, 1.6, 0)); return Math.abs(b.y - a.y); });
  const lg = sc.map((x) => Math.log(x / sc[0])); out.recipes['curve_' + e] = lg.map((x) => +(x / lg[lg.length - 1]).toFixed(2));
}
// 4. handheld RMS: yaw/pitch/roll in degrees over 60 s sampled at 30 fps, rotation of the view direction
{
  const base = push(S, 'MS', { dur: 100, pct: 0, hand: 0, fov: 76 });
  const h = handheld(base, { amount: 1, seed: 5 });
  const ys: number[] = [], rs: number[] = [], zs: number[] = [];
  const c0 = base(0); const f0 = c0.tgt.clone().sub(c0.pos).normalize();
  for (let i = 0; i < 1800; i++) { const c = h(i / 30); const f = c.tgt.clone().sub(c.pos).normalize(); const d = f.clone().sub(f0); ys.push(d.x); rs.push(c.roll * 180 / Math.PI); zs.push(c.pos.distanceTo(c.tgt)); }
  const rms = (a: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const px = rms(ys) * 0.5 / Math.tan(76 / 2 * Math.PI / 180) / (9 / 16) * 1080 / 2; // approx px at 1080 wide
  out.handheld = { yawRms_px1080: +(rms(ys) / (2 * Math.tan(hfov(76) / 2 * Math.PI / 180)) * 1080).toFixed(2), rollRmsDeg: +rms(rs).toFixed(3), distRmsPct: +(rms(zs) / zs[0] * 100).toFixed(2) };
  void px;
}
// 5. dof
{ const c = { focus: 2, aperture: apertureFor(DOF.shallow) } as any; out.dof = { shallowBg8m_px: +blurRadiusPx(c, 8, Infinity).toFixed(1), mediumBg8m_px: +blurRadiusPx({ focus: 2, aperture: apertureFor(DOF.medium) } as any, 8, Infinity).toFixed(1), coreCap10: +blurRadiusPx(c, 8, 10).toFixed(1) }; }
// 6. shot length sampler vs measured
{ const L: number[] = []; for (let i = 0; i < 2000; i++) L.push(sampleShotLength((i + 0.5) / 2000)); L.sort((a, b) => a - b); const mean = L.reduce((a, b) => a + b, 0) / L.length; out.lengths = { mean: +mean.toFixed(2), median: +L[1000].toFixed(2), p10: +L[200].toFixed(2), p90: +L[1800].toFixed(2) }; }
// 7. determinism: same t twice, any order
{ const p = planShotCamera('ms_orbit', S, 2.5, { seed: 3 }); const a = p.rig(1.234), b = p.rig(0.1), c = p.rig(1.234); out.deterministic = a.pos.equals(c.pos) && a.tgt.equals(c.tgt); void b; }
// 8. grammar walk
{ let prev: ShotKind | null = null; const cnt: any = {}; let st = 12345; const rnd = () => { st = (st + 0x6d2b79f5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; for (let i = 0; i < 4000; i++) { const u = rnd(); const k = nextKind(prev, u); cnt[k] = (cnt[k] || 0) + 1; prev = k; } const sz: any = {}; for (const k in cnt) { const s = RECIPES[k as ShotKind].size; sz[s] = (sz[s] || 0) + cnt[k] / 40; } for (const k in sz) sz[k] = +sz[k].toFixed(1); out.grammarSizes = sz; }
// 9. whip: peak per-frame (30 fps) scale change and pan speed of whip(out) vs the references (zoom dlogscale .077-.18 per frame; pan .046-.074 frame widths per frame)
{
  const base = push(S, 'MS', { dur: 2, pct: 20, hand: 0 });
  const wz = whip(base, { kind: 'zoom', total: 2, out: true });
  const wp = whip(base, { kind: 'pan', total: 2, out: true });
  let mz = 0, mp = 0;
  for (let i = 0; i < 90; i++) {
    const t = i / 30, a = wz(t), b = wz(t + 1 / 30);
    mz = Math.max(mz, Math.abs(Math.log(a.pos.distanceTo(a.tgt) / b.pos.distanceTo(b.tgt))));
    const pa = proj(wp(t), S.pos.clone().add(new THREE.Vector3(0, 1.3, 0))), pb = proj(wp(t + 1 / 30), S.pos.clone().add(new THREE.Vector3(0, 1.3, 0)));
    mp = Math.max(mp, Math.abs(pb.x - pa.x) / 2);
  }
  out.whip = { zoomPeakDLogScalePerFrame: +mz.toFixed(3), panPeakFrameWidthsPerFrame: +mp.toFixed(3), refZoom: '0.077-0.18', refPan: '0.046-0.074' };
}
void EASE;
console.log(JSON.stringify(out, null, 1));
