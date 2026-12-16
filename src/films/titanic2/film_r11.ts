// TitanicR11: the 64 s episode rebuilt on the measured recipe of MotionTest10 (docs/motion/*.md):
//  - every camera is a list of eased moves of the measured classes (decay / ramp / bell / drift), no handheld, no shake, no zoom punches, no directional blur
//  - every edit is a 0.28 s dissolve (both layers moving), about a third of them with a whip pan inside it
//  - characters are held still (only face/eyes move), drawn at 30 fps; 1-frame expression swaps; hard 2-frame blinks; no contact shadows
//  - no floating symbols: every sign, number, headline is on a physical prop in the world
// The script and the narration sync of TitanicR10 are unchanged (same word times); consecutive beats in the same room are one take.
import * as THREE from 'three';
import { Film, OFF, Shot } from './film_scratch';
import { perform, lookAt as gaze } from '../../engine/kit/chars';
import { CamState } from '../../engine/kit/camera';
import { V } from '../../engine/kit/interiors';
import { WHEEL } from '../../engine/kit/interiors_sets';
import { clamp01, lag, lerp, outCubic, smooth } from '../../engine/kit/motion';
import { at, T } from '../titanic/times';
import { D_API, R11_FLAGS } from './parts/partD';
import { q30, F30, sineIO, rampOut, blinkAt, still, makeRig, Seg, P, RigOpts, PROF } from './r11_motion';
import { registerR11Cut, cutShotsR11 } from './r11_cut';
import { registerR11Pay, payShotsR11 } from './r11_pay';
import { placeCrewR11, crewPath } from './r11_people';

const PXM = 900 / 1.8;
type N3 = [number, number, number];
/** camera pose from an aim point and the lens offset (dx, dy, dz) from it */
export const pp = (aim: P['aim'], off: N3, fov: number, roll = 0): P => ({ aim, d: Math.hypot(off[0], off[2]), az: (Math.atan2(off[0], off[2]) * 180) / Math.PI, dy: off[1], fov, roll });
const RM = (x: number, y: number, z: number) => V(x + OFF.bridge.x, y, z + OFF.bridge.z);
const ICE = V(4.0 + OFF.bridge.x, 2.6, -14);
const REW = 0.9;
const film_pa = (s: Shot | null) => (s as (Shot & { pa?: { night?: boolean; slide?: (t: number) => number } }) | null)?.pa;
/** the moonlit sea and sky behind the wheelhouse windows: the iceberg is a small far shape on the horizon (R10's drawing made it a 30 m wall that read as stained glass) */
function nightPano() {
  const W = 2048, H = 1024, hy = H * 0.7;
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; // drawn at 2x: a pano seen through a window is magnified, 1x was a soft smear
  const g = c.getContext('2d')!; g.scale(2, 2);
  const sky = g.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, '#060b26'); sky.addColorStop(0.55, '#16245e'); sky.addColorStop(1, '#3a52a0');
  g.fillStyle = sky; g.fillRect(0, 0, W, hy + 2);
  for (let i = 0; i < 420; i++) { // stars: a soft halo and a bright core, a few bigger ones
    const x = Math.abs(Math.sin(i * 78.2) * W), y = hy * (0.28 + 0.68 * Math.abs(Math.sin(i * 37.7))), big = i % 9 === 0, a = 0.45 + 0.5 * Math.abs(Math.sin(i * 12.9));
    const r = big ? 5.5 : 3.4;
    const sg = g.createRadialGradient(x, y, 0, x, y, r * 2.6); sg.addColorStop(0, `rgba(255,255,255,${a})`); sg.addColorStop(0.35, `rgba(215,228,255,${a * 0.45})`); sg.addColorStop(1, 'rgba(200,215,255,0)');
    g.fillStyle = sg; g.fillRect(x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
  }
  for (let i = 0; i < 16; i++) { const cx = (i * 389 % W), cy = hy - 30 - (i * 53 % 230), rw = 80 + (i * 37 % 160); const cg = g.createLinearGradient(0, cy - 6, 0, cy + 6); cg.addColorStop(0, 'rgba(170,190,245,0.0)'); cg.addColorStop(0.5, 'rgba(170,190,245,0.4)'); cg.addColorStop(1, 'rgba(70,90,170,0.3)'); g.fillStyle = cg; g.beginPath(); g.ellipse(cx, cy, rw, 6 + (i % 3) * 2, 0, 0, 6.283); g.fill(); } // thin pale cloud strips under the moon
  const mx = W * 0.6, my = hy - H * 0.15;
  const mg = g.createRadialGradient(mx, my, 0, mx, my, 300);
  mg.addColorStop(0, 'rgba(225,235,255,0.85)'); mg.addColorStop(0.25, 'rgba(140,170,240,0.35)'); mg.addColorStop(1, 'rgba(120,150,230,0)');
  g.fillStyle = mg; g.fillRect(mx - 300, my - 300, 600, 600);
  { const dg = g.createRadialGradient(mx, my, 0, mx, my, 26); dg.addColorStop(0, '#fbfdff'); dg.addColorStop(0.8, '#e6edff'); dg.addColorStop(1, 'rgba(210,225,255,0)'); g.fillStyle = dg; g.beginPath(); g.arc(mx, my, 26, 0, 6.283); g.fill(); } // a soft-edged disc, not a punched hole
  const sea = g.createLinearGradient(0, hy, 0, H);
  sea.addColorStop(0, '#2a3f86'); sea.addColorStop(0.35, '#12205c'); sea.addColorStop(1, '#050a26');
  g.fillStyle = sea; g.fillRect(0, hy, W, H - hy);
  for (let i = 0; i < 700; i++) { const t = Math.pow(Math.abs(Math.sin(i * 3.3)), 1.3), y = hy + 4 + t * (H - hy), sp = 20 + t * 240; g.fillStyle = `rgba(210,225,255,${0.25 + 0.45 * Math.abs(Math.sin(i * 9.1))})`; g.fillRect(mx + Math.sin(i * 5.7) * sp, y, 8 + 70 * Math.abs(Math.sin(i * 2.9)) * t + 6, 1.5 + t * 3.5); }
  // the iceberg: far (about 17 deg wide), a lit face, a shadow face and a snow cap, one ink outline, a haze at its foot and a pale waterline
  const cx = 1010, b = hy + 6, K = 0.32;
  const Y = hy + 14;
  const pt = (x: number, y: number): [number, number] => [cx + (x - 1010) * K, b + (y - (hy + 14)) * K];
  const poly = (pts: [number, number][], fill: string | CanvasGradient, line = true) => { const q = pts.map(([x, y]) => pt(x, y)); g.beginPath(); g.moveTo(q[0][0], q[0][1]); for (const p of q.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); g.fillStyle = fill; g.fill(); if (line) { g.lineWidth = 3.2; g.strokeStyle = '#0b1230'; g.lineJoin = 'round'; g.stroke(); } };
  const lit = g.createLinearGradient(0, pt(0, hy - 250)[1], 0, b); lit.addColorStop(0, '#f2f8ff'); lit.addColorStop(0.6, '#cfe3ff'); lit.addColorStop(1, '#8fb0ea');
  const shd = g.createLinearGradient(0, pt(0, hy - 250)[1], 0, b); shd.addColorStop(0, '#7f9be0'); shd.addColorStop(1, '#3d56a8');
  poly([[760, Y], [820, hy - 70], [900, hy - 150], [970, hy - 250], [1020, hy - 90], [990, Y]], lit);
  poly([[970, hy - 250], [1080, hy - 170], [1140, hy - 210], [1200, hy - 120], [1260, hy - 70], [1280, Y], [990, Y], [1020, hy - 90]], shd);
  poly([[900, hy - 150], [970, hy - 250], [1020, hy - 90], [950, hy - 60]], '#f7fbff');
  poly([[1080, hy - 170], [1140, hy - 210], [1200, hy - 120], [1130, hy - 110]], '#a9c0f0'); // a lit ledge on the shadow face
  const foot = g.createLinearGradient(0, b - 40, 0, b + 14); foot.addColorStop(0, 'rgba(120,150,230,0)'); foot.addColorStop(1, 'rgba(120,150,230,0.55)');
  g.fillStyle = foot; g.fillRect(pt(740, 0)[0], b - 40, (1300 - 740) * K, 54);
  g.fillStyle = 'rgba(225,238,255,0.8)'; g.fillRect(pt(740, 0)[0], b + 2, (1300 - 740) * K, 2.2); // waterline foam
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** the dusk behind the wheelhouse windows: a low sun on the horizon, long painted cloud streaks, glittering sea and the berg far ahead (the kit's sunset backdrop was a bare gradient: a slab of colour) */
function duskPano() {
  const W = 2048, H = 1024, hy = H * 0.7;
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
  const g = c.getContext('2d')!; g.scale(2, 2);
  const sky = g.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, '#3a2a78'); sky.addColorStop(0.42, '#7c4698'); sky.addColorStop(0.7, '#e0577f'); sky.addColorStop(0.88, '#ff9a5c'); sky.addColorStop(1, '#ffc888');
  g.fillStyle = sky; g.fillRect(0, 0, W, hy + 2);
  const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  // the low sun: a hard disc with a wide warm glow
  const sx = W * 0.36, sy = hy - 52;
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, 520);
  glow.addColorStop(0, 'rgba(255,236,170,0.95)'); glow.addColorStop(0.12, 'rgba(255,196,120,0.6)'); glow.addColorStop(0.45, 'rgba(255,140,100,0.22)'); glow.addColorStop(1, 'rgba(255,120,100,0)');
  g.fillStyle = glow; g.fillRect(sx - 520, sy - 520, 1040, 1040);
  // long painted cloud streaks (three tones: lit top, rose body, violet underside)
  for (let i = 0; i < 26; i++) {
    const cx = rnd(i + 1) * W, cy = hy - 40 - rnd(i + 40) * 300, rw = 90 + rnd(i + 9) * 230, rh = 5 + rnd(i + 21) * 14;
    const feather = (x: number, y: number, w: number, h: number, c0: string, c1: string) => { g.save(); g.translate(x, y); g.scale(1, h / w); const fg = g.createRadialGradient(0, 0, 0, 0, 0, w); fg.addColorStop(0, c0); fg.addColorStop(0.55, c1); fg.addColorStop(1, 'rgba(255,170,150,0)'); g.fillStyle = fg; g.beginPath(); g.arc(0, 0, w, 0, 6.283); g.fill(); g.restore(); };
    feather(cx, cy + rh * 0.4, rw, rh * 1.5, 'rgba(150,80,150,0.85)', 'rgba(210,110,140,0.6)'); // violet underside
    feather(cx - rw * 0.05, cy - rh * 0.2, rw * 0.9, rh * 1.2, 'rgba(255,200,170,0.95)', 'rgba(240,130,140,0.7)'); // rose body
    feather(cx - rw * 0.15, cy - rh * 0.6, rw * 0.6, rh * 0.7, 'rgba(255,238,210,0.8)', 'rgba(255,214,180,0.35)'); // sun-lit top
  }
  // sea: warm at the horizon, violet below, the glitter path under the sun
  const sea = g.createLinearGradient(0, hy, 0, H);
  sea.addColorStop(0, '#f08a52'); sea.addColorStop(0.25, '#b04e7c'); sea.addColorStop(1, '#3c2468');
  g.fillStyle = sea; g.fillRect(0, hy, W, H - hy);
  for (let i = 0; i < 520; i++) { const t = Math.pow(rnd(i + 5), 1.4), y = hy + 3 + t * (H - hy), sp = 30 + t * 300; const w = 12 + 50 * rnd(i + 11) * t, h = 1.6 + t * 3.2, x = sx + (rnd(i + 7) - 0.5) * 2 * sp; g.save(); g.translate(x, y); g.scale(1, h / w); const gg = g.createRadialGradient(0, 0, 0, 0, 0, w); gg.addColorStop(0, `rgba(255,${210 + rnd(i) * 40 | 0},160,${0.3 + 0.45 * rnd(i + 3)})`); gg.addColorStop(1, 'rgba(255,210,160,0)'); g.fillStyle = gg; g.beginPath(); g.arc(0, 0, w, 0, 6.283); g.fill(); g.restore(); } // soft glints, not hard-edged dashes
  // the berg: far ahead (about 15 deg wide), a sunlit face, a violet shadow face, a snow cap, one ink outline
  const cx = 1060, b = hy + 6, K = 0.3;
  const Y = hy + 14;
  const pt = (x: number, y: number): [number, number] => [cx + (x - 1010) * K, b + (y - (hy + 14)) * K];
  const poly = (pts: [number, number][], fill: string | CanvasGradient) => { const q = pts.map(([x, y]) => pt(x, y)); g.beginPath(); g.moveTo(q[0][0], q[0][1]); for (const p of q.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = 3.2; g.strokeStyle = '#3a2040'; g.lineJoin = 'round'; g.stroke(); };
  const lit = g.createLinearGradient(0, pt(0, hy - 250)[1], 0, b); lit.addColorStop(0, '#fff2e4'); lit.addColorStop(0.6, '#ffd6c4'); lit.addColorStop(1, '#e8a0b0');
  const shd = g.createLinearGradient(0, pt(0, hy - 250)[1], 0, b); shd.addColorStop(0, '#a78ad0'); shd.addColorStop(1, '#6a52a4');
  poly([[760, Y], [820, hy - 70], [900, hy - 150], [970, hy - 250], [1020, hy - 90], [990, Y]], lit);
  poly([[970, hy - 250], [1080, hy - 170], [1140, hy - 210], [1200, hy - 120], [1260, hy - 70], [1280, Y], [990, Y], [1020, hy - 90]], shd);
  poly([[900, hy - 150], [970, hy - 250], [1020, hy - 90], [950, hy - 60]], '#fff8f0');
  poly([[1080, hy - 170], [1140, hy - 210], [1200, hy - 120], [1130, hy - 110]], '#c8aee0');
  const foot = g.createLinearGradient(0, b - 40, 0, b + 14); foot.addColorStop(0, 'rgba(240,150,150,0)'); foot.addColorStop(1, 'rgba(240,150,150,0.5)');
  g.fillStyle = foot; g.fillRect(pt(740, 0)[0], b - 40, (1300 - 740) * K, 54);
  g.fillStyle = 'rgba(255,236,220,0.85)'; g.fillRect(pt(740, 0)[0], b + 2, (1300 - 740) * K, 2.2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

export class R11Film extends Film {
  private tk: Shot[] = [];
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    super(canvas, o);
    this.dissolveLen = 0.28;
    const self = this;
    // ---------------------------------------------------------------- global clean-ups
    const room = this.set.room.group;
    room.traverse((m) => { if ((m as THREE.Points).isPoints) m.visible = false; }); // dust motes draw as black specks
    room.traverse((m) => { const me = m as THREE.Mesh, mt = me.material as THREE.MeshBasicMaterial | undefined; if (me.isMesh && me.geometry.type === 'SphereGeometry' && mt?.transparent && mt.opacity < 0.3) m.visible = false; }); // the binnacle's glass dome (layer 1, no depth test) drew as a pale disc over the telegraph and the lookout's hand
    room.traverse((m) => { if (m.userData.round) m.visible = false; }); // porthole panes (layer 1) drew as pale discs over the telegraph and the lookout's hand
    this.shafts = [];
    room.traverse((m) => { const mt = (m as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (mt && mt.isShaderMaterial && mt.uniforms?.uSeed && mt.uniforms.uColor) { m.visible = false; this.shafts.push(m); } }); // no light-shaft panels crossing the billboards
    this.backPlanes = []; room.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh && me.userData.backdrop) this.backPlanes.push(me); });
    this.nightPano = nightPano();
    this.duskPano = duskPano();
    this.scenes.under!.group.traverse((o) => { const pt = o as THREE.Points; if (pt.isPoints && (pt.material as THREE.PointsMaterial).color.getHexString() === 'ffb347') (pt.material as THREE.PointsMaterial).size = 0.16; }); // sparks: small bright flecks of the scrape, not big orange discs
    room.traverse((m) => { // the alarm beacon sits on the back wall above the left window, not behind the lookout's head
      const me = m as THREE.Mesh, gg = me.geometry as THREE.BufferGeometry & { parameters?: Record<string, number> };
      if (!me.isMesh || !gg?.parameters) return;
      if (gg.type === 'SphereGeometry' && Math.abs(gg.parameters.radius - 0.17) < 1e-3) me.position.set(-3.5, 2.95, -3.5);
      if (gg.type === 'CylinderGeometry' && Math.abs(gg.parameters.radiusTop - 0.2) < 1e-3 && Math.abs(gg.parameters.height - 0.08) < 1e-3) me.position.set(-3.5, 2.78, -3.5);
    });
    for (const a of [...Object.values(this.cast), ...this.crowd]) {
      a.mesh.castShadow = false;
      const obr = a.mesh.onBeforeRender;
      a.mesh.onBeforeRender = ((...args: Parameters<typeof obr>) => { obr.apply(a.mesh, args); if (film_pa(this.curShot)?.night) this.neutral(a); }) as typeof obr;
      const dr = a.draw.bind(a); // no squash/stretch, no dizzy stars: the references' bodies keep their proportions
      a.draw = (p: never) => { const q = p as unknown as Record<string, unknown>; delete q.squash; delete q.mark; dr(p); };
    }
    { // the stair-stepped shadow edges on the desk model were a 2k shadow map stretched over the room: sharper map, soft radius, normal bias
      const sh = (this as unknown as { rig: { key: THREE.DirectionalLight } }).rig.key.shadow;
      sh.radius = 10; sh.mapSize.set(4096, 4096); sh.normalBias = 0.03; sh.bias = -0.0004;
    }
    { // no bloom blowout in the bridge: the low sun burns out the lit floor and the bloom bled it over the shoes
      const br = this.scenes.bridge!, base = br.light;
      br.light = (...a: Parameters<typeof base>) => { const L = base(...a); return { ...L, bloom: Math.min(L.bloom, 0.08), bloomThr: Math.max(L.bloomThr, 1.3) }; };
      const upd = br.update;
      br.update = (t, cam, cs) => {
        upd(t, cam, cs);
        room.traverse((m) => { if ((m as THREE.Points).isPoints) m.visible = false; });
        for (const sh of this.shafts) sh.visible = false;
        const isNight = !!film_pa(this.curShot)?.night, pano = isNight ? this.nightPano : this.duskPano;
        for (const pl of this.backPlanes) { const m = pl.material as THREE.MeshBasicMaterial; if (m.map !== pano) { m.map = pano; m.needsUpdate = true; } m.color.setScalar(isNight ? 0.5 : 1.0); }
        if (isNight) this.nightPano.offset.x = (film_pa(this.curShot)?.slide ?? (() => 0))(t);
        // the alarm beacon pulses but never burns the frame out (the pulsing red wash on the actors is gone)
        let nR = 0; const ints: number[] = [];
        room.traverse((m) => { const pl = m as THREE.PointLight; if (pl.isPointLight && pl.color.r > 0.9 && pl.color.g < 0.3) { ints.push(pl.intensity); pl.intensity = Math.min(pl.intensity, 0.1); nR++; } });
        if (false) console.log('ALARMDBG', nR, ints.join(','), this.scene.children.filter((c) => (c as THREE.Light).isLight).map((c) => (c as THREE.Light).type + ':' + (c as THREE.Light).color.getHexString() + ':' + (c as THREE.Light).intensity).join(' '));
      };
      const lgt = br.light;
      br.light = (shot, t, cam, cs) => { const L = lgt(shot, t, cam, cs); if ((shot as Shot & { pa?: { night?: boolean } }).pa?.night) return { ...L, tint: [1.22, 1.0, 0.78], tintStrength: 0.8 }; return L; }; // the split-tone LUT turns the night's mid greys violet: a warm tint on the sprites keeps the Gray NPC skin grey
    }
    // the wheel: still unless the crew slams it ("slammed the wheel hard") - an eased 4-frame spin, no tremble, no overshoot
    this.wheelAngle = (t: number) => {
      if (t < T.slammed || t > T.the1 + 0.2) return 0;
      const u = t - T.slammed;
      return -0.35 * outCubic(u / (8 * F30)) - 0.08 * smooth((u - 0.35) / 1.6);
    };
    R11_FLAGS.smoothFold = true; // the bow crumple is an eased deformation (no hit-stop, no 0.16 s snaps)
    this.core.setGlitch = () => {}; // no VHS scan lines / tearing: the rewind is an eased reversal inside one take
    registerR11Cut(this);
    registerR11Pay(this);
    for (const [nm, sc] of Object.entries(this.scenes)) { // the cutaway runs its own tight shadow box (r11_cut); every other scene gets the room-sized one back
      if (nm === 'cut' || !sc) continue;
      const u = sc.update;
      sc.update = (...a: Parameters<typeof u>) => {
        const cm = a[1]; if (cm && cm.near !== 0.05) { cm.near = 0.05; cm.far = 600; cm.updateProjectionMatrix(); }
        u(...a);
        const sh = this.rig.key.shadow;
        sh.radius = 10; sh.normalBias = 0.03; sh.bias = -0.0004;
        if (sh.camera.near !== 1) { sh.camera.near = 1; sh.camera.far = 140; sh.camera.updateProjectionMatrix(); }
      };
    }
    this.buildDesk();
    this.core.collect(this.scene);
    // ---------------------------------------------------------------- the takes
    const base = this.shots;
    const pick = (scene: string, a: number) => base.find((s) => s.scene === scene && Math.abs(s.a - a) < 1e-6)!;
    const S: Shot[] = [];
    const add = (s: Shot) => { S.push(s); return s; };
    const bridgeTake = (a: number, b: number, segs: Seg[], act: Shot['act'], o: RigOpts & { pa?: unknown } = {}) => {
      const rig = makeRig(segs, a, b, { off: OFF.bridge, aperture: 0.1, clampY: 0.6, ...o });
      return Object.assign({ a, b, scene: 'bridge' as const, dissolve: true, rig: (_f: Film, t: number) => rig(t), act }, o.pa ? { pa: o.pa } : {});
    };
    const shipAt = (t: number) => this.shipPose(t);
    // ===== A  "He saw a mountain of ice dead ahead": the liner under way toward the berg, seen from the port quarter (the ship is the subject). Decay push.
    {
      const base1 = pick('ext', 0);
      const a = 0, b = at('and');
      const zs = (t: number) => 8 + 24 * t;
      const aim = (t: number): N3 => [0, 9, zs(t) + 8];
      const rig = makeRig([{ t0: a, t1: 1.6, cls: 'decay', a: pp(aim, [-36, -3.5, -34], 62), b: pp(aim, [-29, -4, -25], 57) }, { t0: 1.6, t1: b, cls: 'drift', a: pp(aim, [-29, -4, -25], 57), b: pp(aim, [-27, -4, -22], 55, -1) }], a, b, { aperture: 0.1, focus: 45 });
      add({ ...base1, grade: { sat: 0.8 }, a, b, dissolve: false, rig: (_f, t) => rig(t) });
    }
    // ===== B  "and instead of turning, he steered straight into it.": the captain at the wheel, the lookout worrying at the left
    {
      const a = at('and'), b = at('Wait');
      add(bridgeTake(a, b, [
        { t0: a, t1: 3.2, cls: 'decay', a: pp([-0.2, 1.15, -1.4], [0.5, 0.0, 4.5], 64), b: pp([-0.2, 1.15, -1.4], [0.4, 0.0, 3.6], 58) },
        { t0: 3.2, t1: 4.4, cls: 'bell', a: pp([-0.2, 1.15, -1.4], [0.4, 0.0, 3.6], 58), b: pp([0.0, 1.3, -1.9], [1.0, 0.05, 2.6], 54) },
        { t0: 4.4, t1: 5.1, cls: 'drift', a: pp([0.0, 1.3, -1.9], [1.0, 0.05, 2.6], 54), b: pp([0.2, 1.4, -1.95], [0.5, 0.1, 1.9], 50) },
        { t0: 5.1, t1: b, cls: 'ramp', a: pp([0.2, 1.4, -1.95], [0.5, 0.1, 1.9], 50), b: pp([0.2, 1.42, -1.95], [0.35, 0.1, 1.7], 48, 2) },
      ], (f, t) => this.actBridge(t, { cap: { face: t >= 4.86 ? 'smug' : 'cold', mouth: t >= 4.86 ? 'smirk' : 'flat', looks: [[0, [ICE.x, ICE.y, ICE.z]], [4.86, 'cam']] }, lookout: { pose: 'nervous', t0: a }, wheel: true }), { whipOut: -1 }));
    }
    // ===== C  "Wait, in our timeline, the Titanic did the exact opposite.": the liner from behind-left, an arc round the stern to the starboard side during the swerve
    {
      const a = at('Wait'), b = at('In');
      const aimS = (t: number): N3 => { const p = shipAt(t); const k = smooth((t - 7.2) / 1.4); return [p.x + 2 - 3 * k, 9 - 1.5 * k, p.z + 28 - 22 * k]; };
      const bp = base.find((s) => s.scene === 'ext' && Math.abs(s.a - at('Wait')) < 1e-6)!;
      const rig = makeRig([
        { t0: a, t1: 6.5, cls: 'decay', a: pp(aimS, [-38, -2, -56], 60), b: pp(aimS, [-30, -2.4, -46], 56) },
        { t0: 6.5, t1: 8.8, cls: 'bell', a: pp(aimS, [-30, -2.4, -46], 56), b: pp(aimS, [-17, -2.8, -48], 58, -0.5) },
        { t0: 8.8, t1: b, cls: 'drift', a: pp(aimS, [-17, -2.8, -48], 58, -0.5), b: pp(aimS, [-19, -2.8, -44], 56, -1) },
      ], a, b, { whipIn: -1, aperture: 0.12, focus: 50 });
      add({ ...bp, grade: { sat: 0.8 }, a, b, dissolve: true, rig: (_f, t) => rig(t) });
    }
    // ===== D  night bridge: "In 1912, the crew spotted the iceberg and slammed the wheel hard to swerve": one take pushing through the beats
    {
      const a = at('In'), b = T.the1;
      const pa = { night: true, alarm: true, slide: (t: number) => 0.012 * smooth((t - T.slammed) / 1.4) + 0.07 * smooth((t - T.swerve) / (T.the1 + 0.3 - T.swerve)) };
      add(bridgeTake(a, b, [
        { t0: a, t1: 10.4, cls: 'decay', a: pp([-0.3, 1.15, -1.4], [0.65, -0.1, 6.2], 50), b: pp([-0.3, 1.15, -1.4], [0.55, -0.1, 5.2], 47) },
        { t0: 10.4, t1: 12.0, cls: 'bell', a: pp([-0.3, 1.15, -1.4], [0.55, -0.1, 5.2], 47), b: pp([-0.4, 1.2, -1.4], [1.3, -0.05, 3.9], 52) },
        { t0: 12.0, t1: 13.4, cls: 'drift', a: pp([-0.4, 1.2, -1.4], [1.3, -0.05, 3.9], 52), b: pp([0.0, 1.05, -1.7], [0.3, -0.1, 3.2], 46) },
        { t0: 13.4, t1: b, cls: 'bell', a: pp([0.0, 1.05, -1.7], [0.3, -0.1, 3.2], 46), b: pp([0.1, 1.2, -1.7], [-0.2, 0.0, 4.9], 50, -5) },
      ], (f, t) => this.actBridge(t, { night: true, cap: { face: t < T.spotted ? 'cold' : t < T.slammed ? 'panic' : t - T.slammed < 0.4 ? 'yell' : 'angry', mouth: t < T.spotted ? 'flat' : 'teeth', looks: [[0, [ICE.x, ICE.y, ICE.z]], [T.slammed, [WHEEL.x + OFF.bridge.x, WHEEL.cy, WHEEL.z + 0.2]], [T.swerve, [ICE.x, ICE.y, ICE.z]]] }, lookout: { pose: t < T.spotted ? 'binoc' : t < T.swerve ? 'point' : 'stagger', t0: t < T.spotted ? a : t < T.swerve ? T.spotted : T.swerve }, wheel: true }), { pa, whipOut: 1 }));
    }
    // ===== E  "The ice sliced open the side of the ship": underwater, the camera rides along with the scrape (drift) after a short push (decay)
    {
      const bp = pick('under', T.the1);
      const zc = (t: number) => 24 - 40 * clamp01((t - T.the1) / (T.later - T.the1));
      const aim = (t: number): N3 => [OFF.under.x - 0.6, 0.2, zc(t) - 3];
      const a = T.the1, b = T.later;
      const rig = makeRig([
        { t0: a, t1: 15.0, cls: 'decay', a: pp(aim, [-3.0, 1.1, 16.4], 66), b: pp(aim, [-3.0, 1.3, 15.4], 60) },
        { t0: 15.0, t1: b, cls: 'drift', a: pp(aim, [-3.0, 1.3, 15.4], 60), b: pp(aim, [-3.2, 1.6, 14.8], 58) },
      ], a, b, { whipIn: 1, aperture: 0.1, focus: 14 });
      add({ ...bp, a, b, dissolve: true, rig: (_f, t) => rig(t) });
    }
    // ===== F  "three hours later, the unsinkable giant was gone. Now flip the clock": the night sinking, then the SAME take runs the story clock backwards (eased reversal, the camera keeps gliding): no cut, no glitch
    {
      const b2 = base.find((s) => s.scene === 'ext' && Math.abs(s.a - T.later) < 1e-6)!;
      const b3 = base.find((s) => s.scene === 'ext' && Math.abs(s.a - T.now) < 1e-6)!;
      const a = T.later, b = at('What', 0);
      const K = (T.now - T.later) / (REW * 0.8);
      const aimB: N3 = [0, 2.5, 62];
      const rig = makeRig([
        { t0: a, t1: 18.4, cls: 'decay', a: pp([0, 8, 66], [108, -0.5, -16], 48), b: pp([0, 6.5, 65], [88, 0, -26], 45) },
        { t0: 18.4, t1: 19.6, cls: 'drift', a: pp([0, 6.5, 65], [88, 0, -26], 45), b: pp(aimB, [58, 2.5, -24], 40) },
        { t0: 19.6, t1: b, cls: 'bell', a: pp(aimB, [58, 2.5, -24], 40), b: pp([0, 5, 62], [66, 2, -22], 44, 1.5) },
      ], a, b, { aperture: 0.12, focus: 90 });
      const st = (t: number) => (t < T.now ? t : T.now - (T.now - T.later) * smooth((t - T.now) / 1.3));
      add({ ...b2, grade: { sat: 0.8 }, a, b, dissolve: true, rig: (_f, t) => rig(t), act: (fl, t) => (t < T.now ? b2.act(fl, t) : b3.act(fl, T.now + (T.now - st(t)) / K)) });
    }
    // ===== G  "What if the captain never turned? What if he ordered full speed": the captain at the telegraph, the lookout worrying; the lever is thrown on "full speed"
    {
      const a = at('What', 0), b = T.speed;
      const full = at('full');
      add(bridgeTake(a, b, [
        { t0: a, t1: 21.9, cls: 'decay', a: pp([0.6, 1.1, -1.7], [0.45, -0.15, 4.8], 62), b: pp([0.6, 1.1, -1.7], [0.3, -0.1, 3.8], 57) },
        { t0: 21.9, t1: 23.0, cls: 'bell', a: pp([0.6, 1.1, -1.7], [0.3, -0.1, 3.8], 57), b: pp([0.8, 1.1, -1.7], [1.3, -0.05, 2.6], 50, 2) },
        { t0: 23.0, t1: b, cls: 'ramp', a: pp([0.8, 1.1, -1.7], [1.3, -0.05, 2.6], 50, 2), b: pp([0.8, 1.1, -1.7], [1.5, -0.05, 2.4], 48, 2.5) },
      ], (f, t) => this.actBridge(t, { telegraph: { full, speed: at('speed') }, wheel: false }), { whipOut: 1 }));
    }
    // ===== H  "speed straight into the ice?": the liner accelerating toward the berg, seen from the starboard bow quarter; ramp
    {
      const a = T.speed, b = T.here;
      const zs = (t: number) => { const u = t - T.straight2; return 36 + 24 * u + (u > 0 ? 11 * u * u : 0); };
      const aim = (t: number): N3 => [0, 9, zs(t) + 8];
      const bp = base.find((s) => s.scene === 'ext' && Math.abs(s.a - T.straight2) < 1e-6)!;
      const rig = makeRig([{ t0: a, t1: b, cls: 'ramp', a: pp(aim, [34, -3, -20], 60), b: pp(aim, [22, -4, -4], 56, 1.5) }], a, b, { whipIn: 1, aperture: 0.1, focus: 40 });
      add({
        ...bp, grade: { sat: 0.8 }, a, b, dissolve: true, rig: (_f, t) => rig(t), pa: {},
        act: (fl, t) => { fl.berg.group.position.set(0, 0, 140); fl.shipRoot.position.set(0, 0, zs(t)); fl.shipRoot.rotation.set(0, 0, 0); fl.ship.setFold(0); fl.ship.update(t); fl.foam.update(t, 1.5 + 0.8 * clamp01((t - T.straight2) / (b - T.straight2))); },
      } as Shot);
    }
    // ===== 15-18  the cutaway (r11_cut.ts): a physical model on a workshop table
    for (const s of cutShotsR11(this)) add(s);
    // ===== 19-22  the crash and the deck
    for (const s of this.deckTakes(base)) add(s);
    // ===== 23-26  the payoff
    for (const s of payShotsR11(this, base)) add(s);
    S.sort((x, y) => x.a - y.a);
    this.tk = S;
    this.shots = S;
    void self;
  }
  shafts: THREE.Object3D[] = [];
  backPlanes: THREE.Mesh[] = [];
  nightPano!: THREE.CanvasTexture;
  duskPano!: THREE.CanvasTexture;

  // ------------------------------------------------------------------ frame: no directional blur, VHS glitch only through the rewind
  frame(t: number, fps: number, q: number) {
    const c = this.core;
    c.finalFx.whip = 0; c.finalFx.whipDir = [1, 0];
    { const wl = (this as unknown as { __wl?: THREE.Plane }).__wl; if (wl) wl.constant = 1e5; } // the payoff's waterline clip is off in every other shot
    { const sk = (this as unknown as { __skirt?: THREE.Group }).__skirt; if (sk) sk.visible = false; }
    { const w2 = (this as unknown as { __wl2?: { grp: THREE.Group } }).__wl2; if (w2) w2.grp.visible = false; this.kit.ocean!.mat.uniforms.uHullOn.value = 0; } // the waterline dressing belongs to the payoff shots only
    this.foam.group.position.y = 0; // a shot that sinks the liner moves it; every other shot starts from the waterline
    super.frame(t, fps, q);
    c.finalFx.whip = 0;
  }

  // ------------------------------------------------------------------ the desk (payoff beats in the wheelhouse)
  desk = new THREE.Group();
  private buildDesk() { /* built by r11_pay (needs the room) */ }

  // ------------------------------------------------------------------ the bridge actors
  /** a head target blended over 5 frames (inOutSine) from the previous look to the next one */
  private lookBlend(head: number[], looks: [number, N3 | 'cam'][], t: number, mirror: boolean) {
    const camP = this.core.camera.position;
    let i = 0;
    for (let k = 0; k < looks.length; k++) if (t >= looks[k][0]) i = k;
    const Z = { turn: 0, look: 0, lookY: 0, tilt: 0 };
    const gz = (x: N3 | 'cam') => (x === 'cam' ? Z : gaze({ head, target: x, cam: [camP.x, camP.y, camP.z], mirror }));
    const cur = gz(looks[i][1]);
    if (i === 0) return cur;
    const prev = gz(looks[i - 1][1]);
    const w = sineIO((t - looks[i][0]) / (5 * F30));
    return { turn: lerp(prev.turn, cur.turn, w), look: lerp(prev.look, cur.look, w), lookY: lerp(prev.lookY, cur.lookY, w), tilt: lerp(prev.tilt, cur.tilt, w) };
  }
  /** moonlit but not violet: the Gray NPCs keep a grey skin under the night light */
  private neutral(a: { colorMat: THREE.ShaderMaterial }) {
    const u = a.colorMat.uniforms;
    u.uLit.value.lerp(new THREE.Color(0.84, 0.85, 0.88), 0.8);
    u.uShade.value.lerp(new THREE.Color(0.5, 0.52, 0.6), 0.8);
  }
  private nbase(who: string, t: number, seed: number) {
    const p = still(perform(who, 'idle', 0, q30(t), { autoBlink: false, autoBreath: false, overlap: 0 }) as Record<string, unknown>);
    p.lid = blinkAt(t, seed);
    return p;
  }
  /** the captain with both hands on the real wheel rim (same maths as R10's placeFabio, held still) */
  private captainWheel(t: number, o: { face: string; mouth?: string; looks: [number, N3 | 'cam'][]; yaw?: number }, night = false) {
    const a = this.cast.fabio, cam = this.core.camera;
    const fabioAt = V(WHEEL.x + 0.26, 0, WHEEL.z - 0.07);
    const w = fabioAt.clone().add(OFF.bridge);
    const yaw = o.yaw ?? -0.42;
    a.place(w.x, w.y, w.z, cam, false, { yaw });
    if (night) this.neutral(a);
    const r = this.wheelAngle(t);
    const pose = this.nbase('fabio', t, 8);
    const R = WHEEL.R * PXM, cy = WHEEL.cy * PXM;
    const fw = cam.getWorldDirection(new THREE.Vector3());
    const rx = -fw.z, rz = fw.x, rl = Math.hypot(rx, rz) || 1;
    const axisPx = -(((fabioAt.x - WHEEL.x) * rx + (fabioAt.z - WHEEL.z) * rz) / rl) * PXM;
    const th = 1.18, hr = R * 0.97;
    pose.handL = [axisPx + hr * Math.sin(-th - r), -(cy + hr * Math.cos(-th - r) + 2)];
    pose.handR = [axisPx + hr * Math.sin(th - r), -(cy + hr * Math.cos(th - r) + 2)];
    pose.holdL = 'wheel'; pose.holdR = 'wheel'; pose.stretch = 0.9; pose.hatLift = 0;
    pose.face = o.face; if (o.mouth) pose.mouth = o.mouth;
    pose.headDy = o.face === 'smug' ? 0 : 10;
    const g = this.lookBlend([w.x, 1.55, w.z], o.looks, t, false);
    pose.turn = Math.max(-0.78, Math.min(0.78, g.turn)); pose.look = g.look; pose.lookY = g.lookY; pose.tilt = g.tilt;
    pose.eyeScale = o.face === 'panic' || o.face === 'yell' ? 1.2 : 1;
    a.draw(pose as never);
    const hb = this.cast.fabioHands;
    hb.place(w.x, w.y, w.z, cam, false, { yaw });
    (hb.mesh.material as THREE.Material).depthTest = true;
    hb.mesh.position.addScaledVector(cam.position.clone().sub(hb.mesh.position).normalize(), 0.14); // in front of the rim: the wheel's ink never shows through the hands
    if (night) this.neutral(hb);
    hb.draw({ ...(pose as object), onlyArms: true } as never);
  }
  private actBridge(t: number, o: {
    night?: boolean;
    cap?: { face: string; mouth?: string; looks: [number, N3 | 'cam'][] };
    lookout?: { pose: 'shout' | 'point' | 'binoc' | 'stagger' | 'nervous'; t0: number };
    officer?: { face: string };
    helm?: { face: string };
    wheel?: boolean;
    tele?: boolean;
    telegraph?: { full: number; speed: number };
    fg?: { x: number; z: number; yaw: number; sc: number };
  }) {
    const cam = this.core.camera;
    const camP = cam.position;
    const tq = q30(t);
    for (const f of this.fgProps) f.visible = false;
    this.desk.visible = false;
    // ---- the real wheelhouse props near the lens (a physical foreground)
    if (o.fg) { this.fgProps[0].visible = true; this.fgProps[0].position.set(o.fg.x, 0, o.fg.z); this.fgProps[0].rotation.y = o.fg.yaw; this.fgProps[0].scale.setScalar(o.fg.sc); }
    const feet = (x: number, z: number) => RM(x, 0, z);
    const head = (x: number, z: number, h = 1.5) => [x + OFF.bridge.x, h, z + OFF.bridge.z];
    // ---- captain
    if (o.cap && o.wheel) this.captainWheel(t, { face: o.cap.face, mouth: o.cap.mouth, looks: o.cap.looks }, !!o.night);
    // ---- the lookout (Gray NPC) at the window, left
    if (o.lookout) {
      const lk = o.lookout, a = this.cast.lookout;
      const P0 = lk.pose === 'stagger' ? [-0.9, -0.5] : lk.pose === 'nervous' ? [-0.38, -1.3] : lk.pose === 'binoc' ? [-0.95, -0.95] : [-0.68, -0.95];
      const w = feet(P0[0], P0[1]);
      a.place(w.x, w.y, w.z, cam, false, { yaw: lk.pose === 'shout' ? 0.42 : 0.3 });
      if (o.night) this.neutral(a);
      const pose = this.nbase('lookout', t, 3);
      const iceT = [ICE.x, ICE.y, ICE.z] as N3;
      if (lk.pose === 'shout') {
        pose.face = 'panic'; pose.eyeScale = tq >= lk.t0 && tq < lk.t0 + 18 * F30 ? 1.25 : 1; // a 1-frame swap, held
        pose.talk = t < at('and') ? (Math.floor(tq * 15) % 2 === 0 ? 0.9 : 0.25) : 0; // the mouth flaps while he shouts "ice dead ahead"
        const up = rampOut(t, lk.t0 + 0.1, 0.3, 2.55, 4); // both arms up and out of the window (4 frames, outCubic)
        pose.armL = [up, 0.3]; pose.armR = [up, 0.3];
      } else if (lk.pose === 'point') {
        pose.face = 'yell'; pose.eyeScale = 1.2; pose.talk = Math.floor(tq * 15) % 2 === 0 ? 0.9 : 0.25;
        pose.armR = [rampOut(t, lk.t0, 1.0, 2.2, 4), 0.05]; pose.armL = [0.3, 0.3]; pose.gestR = 'point';
      } else if (lk.pose === 'stagger') {
        pose.face = 'panic'; pose.armL = [0.9, 0.3]; pose.armR = [0.9, 0.3];
      } else if (lk.pose === 'nervous') {
        pose.face = 'worried'; pose.armL = [0.3, 0.3]; pose.armR = [0.35, 0.4];
      } else {
        const b = still(perform('lookout', 'binoculars', 0, 1.0, { autoBlink: false, autoBreath: false, overlap: 0 }) as Record<string, unknown>);
        for (const k of Object.keys(b)) if (!['face', 'lid', 'talk'].includes(k)) pose[k] = b[k];
        pose.lid = blinkAt(t, 3);
      }
      const hd = head(P0[0], P0[1], 1.45);
      const g = this.lookBlend(hd, [[0, lk.pose === 'nervous' ? [0.2 + OFF.bridge.x, 1.6, -1.9 + OFF.bridge.z] : iceT]], t, false);
      pose.turn = g.turn; pose.look = g.look; pose.lookY = g.lookY;
      a.draw(pose as never);
    }
    // ---- the officer (Gray NPC) behind
    if (o.officer) {
      const a = this.crowd[6], w = feet(1.7, -0.9);
      a.place(w.x, w.y, w.z, cam, false, { yaw: -0.3 });
      if (o.night) this.neutral(a);
      const pose = this.nbase('boss', t, 5); pose.face = o.officer.face; pose.armL = [0.3, 0.3]; pose.armR = [0.3, 0.3];
      const g = this.lookBlend(head(1.7, -0.9, 1.5), [[0, [ICE.x, ICE.y, ICE.z]]], t, false);
      pose.turn = g.turn; pose.look = g.look; pose.lookY = g.lookY;
      a.draw(pose as never);
    }
    // ---- the helmsman (Gray NPC) at the wheel, hands on the rim
    if (o.helm) {
      const a = this.crowd[2], fe = [WHEEL.x - 0.42, WHEEL.z - 0.14], w = feet(fe[0], fe[1]);
      a.place(w.x, w.y, w.z, cam, true, { yaw: -0.4 });
      const pose = this.nbase('crew', t, 6);
      pose.face = o.helm.face;
      const r = this.wheelAngle(t), R = WHEEL.R * PXM, cy = WHEEL.cy * PXM;
      const fw = cam.getWorldDirection(new THREE.Vector3());
      const rx = -fw.z, rz = fw.x, rl = Math.hypot(rx, rz) || 1;
      const axis = (((WHEEL.x - fe[0]) * rx + (WHEEL.z - fe[1]) * rz) / rl) * PXM;
      const th = 1.18, hr = R * 0.97;
      pose.handL = [-axis + hr * Math.sin(-th - r), -(cy + hr * Math.cos(-th - r) + 2)];
      pose.handR = [-axis + hr * Math.sin(th - r), -(cy + hr * Math.cos(th - r) + 2)];
      pose.holdL = 'wheel'; pose.holdR = 'wheel'; pose.stretch = 1;
      const g = this.lookBlend([w.x, 1.5, w.z], [[0, [ICE.x, ICE.y, ICE.z]]], t, true);
      pose.turn = g.turn; pose.look = g.look; pose.lookY = g.lookY;
      a.draw(pose as never);
    }
    // ---- the telegraph scene (captain slams the lever, lookout screams)
    if (o.telegraph) this.telegraphScene(t, o.telegraph);
    if (o.tele) { this.fgProps[0].visible = true; this.fgProps[0].position.set(0.7, 0, 2.3); this.fgProps[0].rotation.y = -0.5; this.fgProps[0].scale.setScalar(0.62); }
    void camP;
  }
  private telegraphScene(t: number, tl: { full: number; speed: number }) {
    const cam = this.core.camera;
    const TEL = { x: 1.05, z: -1.7, yaw: -0.28, sc: 0.78 };
    const tele = this.fgProps[0];
    tele.visible = true; tele.position.set(TEL.x, 0, TEL.z); tele.rotation.y = TEL.yaw; tele.scale.setScalar(TEL.sc);
    const lv = tele.userData.lever as THREE.Object3D | undefined;
    const lever = 2.25 * outCubic((t - (tl.full - 0.05)) / (4 * F30 + 0.12)); // FULL AHEAD: an eased throw
    if (lv) lv.rotation.z = -lever;
    const dialC = V(TEL.x, 1.28 * TEL.sc, TEL.z + 0.09 * TEL.sc);
    const L = 0.4 * TEL.sc;
    const loc = V(Math.sin(lever) * L, Math.cos(lever) * L, 0).applyAxisAngle(V(0, 1, 0), TEL.yaw);
    const tip = dialC.clone().add(loc).add(OFF.bridge);
    const a = this.cast.fabio, capAt = V(0.36, 0, -1.72), w = capAt.clone().add(OFF.bridge);
    a.place(w.x, w.y, w.z, cam, false, { yaw: -0.25 });
    const pose = this.nbase('fabio', t, 8);
    const fwv = cam.getWorldDirection(new THREE.Vector3());
    const rx = -fwv.z, rz = fwv.x, rl = Math.hypot(rx, rz) || 1;
    const reach = 0.25 + 0.75 * smooth((t - T.what2) / (tl.full - T.what2));
    const hx = (((tip.x - w.x) * rx + (tip.z - w.z) * rz) / rl) * PXM, hy = -tip.y * PXM;
    pose.handR = [hx * reach + (1 - reach) * 130, hy * reach + (1 - reach) * -300]; pose.stretch = 1; pose.elbowR = 1;
    pose.armL = [0.3, 0.1];
    pose.face = t > tl.speed ? 'angry' : 'cold'; pose.mouth = t > tl.speed ? 'teeth' : 'flat';
    const g = this.lookBlend([w.x, 1.55, w.z], [[0, [ICE.x, ICE.y, ICE.z]], [tl.full, [tip.x, tip.y, tip.z]]], t, false);
    pose.turn = g.turn; pose.look = g.look; pose.lookY = g.lookY; pose.tilt = g.tilt;
    a.draw(pose as never);
    // the lookout, screaming at the far side
    const b = this.cast.lookout, lw = V(1.25 + OFF.bridge.x, 0, -2.45 + OFF.bridge.z);
    b.place(lw.x, lw.y, lw.z, cam, false, { yaw: -0.3 });
    const lp = this.nbase('lookout', t, 3);
    const scream = t > tl.full + 0.05;
    lp.face = scream ? 'yell' : 'worried';
    lp.talk = scream ? (Math.floor(q30(t) * 15) % 2 === 0 ? 0.9 : 0.25) : 0;
    const up = scream ? rampOut(t, tl.full + 0.05, 0.3, 2.5, 4) : 0.3;
    lp.armL = [up, 0.3]; lp.armR = [up, 0.3];
    const g2 = this.lookBlend([lw.x, 1.5, lw.z], [[0, [w.x, 1.5, w.z]]], t, false);
    lp.turn = g2.turn; lp.look = g2.look; lp.lookY = g2.lookY;
    b.draw(lp as never);
  }

  // ------------------------------------------------------------------ the crash and the deck (D)
  private deckTakes(base: Shot[]): Shot[] {
    const out: Shot[] = [];
    const D = D_API;
    const flagged = base.filter((s) => (s as unknown as Record<string, unknown>).__partD);
    const d1 = flagged[0], d3a = flagged[3];
    // the crash: hide the comic bits (starburst, sparks, ice-shard confetti, BONK text, dust puffs at the old landing spots)
    const hide = () => { const ef = D.extFx(), df = D.deckFx(); [ef[0], ef[1], ef[4], ef[5], ef[6]].forEach((e) => { if (e) e.object.visible = false; }); [df[0], df[1], df[2]].forEach((e) => { if (e) e.object.visible = false; }); };
    const wrap = (s: Shot): Shot['act'] => (f, t) => { hide(); s.act(f, t); };
    // ---- crew: 4 of them, all on the same leg timing (so the gaps between them never change) with 2.2 m between neighbours (a lying body is 1.8 m wide); a slide-and-fall with an eased tilt, no somersaults
    {
      D.crew.splice(4); // captain, stoker, sailor, owner
      const tpl = D.crew[0].legs.map((l) => ({ ...l })), x00 = D.crew[0].x0, xl = tpl[tpl.length - 1].x1;
      const X0s = [-2.0, -4.2, -6.4, -8.6], RS = [9.0, 6.8, 4.6, 2.4], hs = [1.0, 0.9, 1.1, 0.95];
      D.crew.forEach((c, i) => {
        c.x0 = X0s[i]; c.z = 0.25 * i; c.slide = 0;
        c.legs = tpl.map((l, k) => ({ t0: l.t0, t1: l.t1, h: l.h * hs[i], x1: X0s[i] + (RS[i] - X0s[i]) * ((l.x1 - x00) / (xl - x00)), r1: 0 }));
        const sg = i % 2 ? -1 : 1; c.lie = sg * 1.5;
        c.legs.forEach((l, k) => { l.r1 = sg * 1.5 * (0.3 + 0.7 * (k + 1) / c.legs.length); });
      });
    }
    // ---- M "In this timeline, there's a massive crash": a side view of the bow meeting the ice, push (decay) then a hold (drift)
    {
      const a = T.in2, b = T.the3 - 0.1;
      const zc = () => D.faceZ(this);
      const aim = (t: number): N3 => [0, 5, zc() - 13];
      const rig = makeRig([
        { t0: a, t1: 46.3, cls: 'decay', a: pp(aim, [-50, -0.5, -9], 58), b: pp(aim, [-42, 0, -8], 54) },
        { t0: 46.3, t1: b, cls: 'drift', a: pp(aim, [-42, 0, -8], 54), b: pp(aim, [-40, 0.2, -8], 52, 1) },
      ], a, b, { whipOut: -1, aperture: 0.12, focus: 45 });
      out.push({ ...d1, grade: { sat: 0.8 }, a, b, dissolve: true, rig: (_f, t) => rig(t), act: wrap(d1) });
    }
    // ---- N "The crew flies across the deck": a side view that follows the crew (lag 0.22 s)
    {
      const a = T.the3 - 0.1, b = T.front2;
      const mean = (t: number): N3 => { const xs = D.crew.map((c, i) => crewPath(c, i, t, 1, 1).x); return [OFF.deck.x + xs.reduce((u, v) => u + v, 0) / xs.length, D.DY + 1.7, 0]; };
      const aim = (t: number): N3 => lag((u) => mean(u), t, 0.22) as N3;
      const rig = makeRig([
        { t0: a, t1: 48.6, cls: 'decay', a: pp(aim, [0, -0.5, 11.2], 62), b: pp(aim, [0, -0.5, 12.2], 62) },
        { t0: 48.6, t1: b, cls: 'drift', a: pp(aim, [0, -0.5, 12.2], 62), b: pp(aim, [0, -0.5, 12.6], 62, -1) },
      ], a, b, { whipIn: -1, aperture: 0.1, focus: 12 });
      out.push({ ...flagged[1], a, b, dissolve: true, rig: (_f, t) => rig(t), act: (fl, t) => { hide(); D.deck().near.visible = false; this.deckQuantised(t); } });
    }
    // ---- O "the front nose folds like a tin can, and then, nothing": the bow from the front quarter, decay push, a long hold while the dust settles
    {
      const a = T.front2, b = T.the4;
      const zc = () => D.faceZ(this);
      const aim = (t: number): N3 => [-0.5, 4.6, zc() - 3.5];
      const rig = makeRig([
        { t0: a, t1: 50.6, cls: 'decay', a: pp(aim, [-30, -1.2, -22], 54), b: pp(aim, [-24, -1.0, -16], 50, 1.5) },
        { t0: 50.6, t1: b, cls: 'drift', a: pp(aim, [-24, -1.0, -16], 50, 1.5), b: pp(aim, [-19, -0.8, -12], 46, 2) },
      ], a, b, { aperture: 0.12, focus: 35 });
      out.push({ ...d3a, grade: { sat: 0.8 }, a, b, dissolve: true, rig: (_f, t) => rig(t), act: wrap(d3a) });
    }
    return out;
  }
  /** the crew tumble and sit up, drawn at 30 fps; the dizzy stars and the BONK text of R10 are gone */
  private deckQuantised(t: number, quiet = false) {
    const D = D_API;
    const tq = q30(t);
    const look = (c: (typeof D.crew)[number], head: THREE.Vector3) => {
      const cam = this.core.camera.position;
      const k = tq - (c.up + 0.4);
      const tgt = c.look === 'cam' || k > 0.45 ? [cam.x, cam.y, cam.z] : (() => { const o = D.crew[typeof c.look === 'number' ? c.look % D.crew.length : 0]; const to = D.trajAt(o, tq); return [OFF.deck.x + to.x, D.DY + 1.5, o.z]; })();
      return gaze({ head: [head.x, head.y, head.z], target: tgt, cam: [cam.x, cam.y, cam.z], mirror: false });
    };
    placeCrewR11(this, tq);
    D.placeHats(this, tq);
    for (const s of D.stars()) s.visible = false;
    void quiet;
  }
}
void rampOut; void PROF; void blinkAt;
