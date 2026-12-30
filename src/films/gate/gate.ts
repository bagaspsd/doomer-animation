// GATE EPISODE: THE 1453 TOLL GATE (scenes 2, 3 and the closing shot). A sunlit, cel-shaded sandstone gateway (arch, round towers, battlements, plain pennants,
// NO crescents, NO name signs, NO text on any wall) on a dusty road with ruts that leads EAST into golden hills; a heavy striped toll BARRIER with a counterweight
// and chains, a carved TAX BOARD (physical carved text) that is swapped for a friendly painted OPEN / DISCOUNT SPICE sign, spice sacks with a comically huge pile of
// gold coins, crowns on a velvet cushion, coin purses, a spice CART with a donkey in a straw hat, crates, barrels, trees, hills, sky.
// HARD RULE: none of the five forbidden words exists in any texture until the final plaque is revealed (gate.plaque(t0), t0 >= 57.06): its mesh is invisible and
// its text sheet is not even painted before t >= t0.
//
// ============================== API (all poses are pure functions of t; local frame: road along +x = EAST, gate wall at x = 0, camera on the west looking east, +z = screen right) ==============================
//   const gate = buildGate();  scene.add(gate.group);  core.collect(scene);            // once. The group sits at GATE_OFF = (7000, 0, 0); every returned position is WORLD.
//   per frame:  gate.update(t, camera);   gate.light(rig, focus, shadow);               // rig = InteriorRig (hemi/key/fog); focus = look-at point; shadow = half size of the shadow box
//   gate.barrier(t0, 'slam' | 'lift', dur)      // slam: wind-up, falls, dust at the tip + hinge, squash, bounce settle, bell + chain swing. lift: slow heavy rise, creak wobble. Starts OPEN (up).
//   gate.swapBoard(t0)                          // the carved tax board is kicked off (spins away up/toward the lens), the OPEN / DISCOUNT SPICE sign pops on with a spring, sparkles + dust
//   gate.coinGrow(t0, dur)                      // the huge coin stack beside the pepper sack grows coin by coin (default: full from the start)
//   gate.purses(t0, target, o?)                 // three purses on the cushion hop (arc, squash, bounce) to `target` (Vector3 | (t)=>Vector3, WORLD) and then ride it. o = {stagger, dur, hop}
//   gate.cart(t0, speed, o?)                    // spice cart + donkey roll EAST from t0 (smooth start, wheel spin from distance, suspension bounce, donkey walk). o = {x0, z0}
//   gate.sackHandover(t0, dur, from, to, o?)    // a pepper sack flies in an arc from `from` to `to` (WORLD, Vector3 | fn); o.then = {t0, dur} continues onto the cart's cargo spot; o.showFrom, o.hideAt
//   gate.portal(t0, o?)                         // the blue Time Traveler pop-out portal (o = {hold, openDur, closeDur, mode:'out'|'in'}); at gate.anchors.portal
//   gate.puff(t0, worldPoint, s?)  gate.sparkle(t0, worldPoint, o?)
//   gate.plaque(t0)                             // the stone slab 'OTTOMAN EMPIRE / CONSTANTINOPLE': ONLY the final scene. Hidden + no text texture before t0 (clamped to >= 57.06).
//   gate.setStoneOnly(true)                     // render the gate with NO props (closing shot): barrier, boards, sacks, coins, cushion, purses, cart, crates, barrels hidden
//   gate.poleAt(t, s) / gate.barrierAngle(t) / gate.cartPose(t) / gate.cartAnchor(name, t) / gate.pursePos(i, t)   // WORLD anchors for the 2D characters' hands and feet
//   gate.anchors: ruler, sailor, traveler, portal, cushion, tipRest, hinge, board, pepper, coins (WORLD, y = ground)
//   gate.camPresets: widePush, whipApproach, slamClose, taxClose, liftTrack, swapClose, cartTrack, finalReveal, priceClose, cushionClose, handoverClose, portalClose, gateLow
import * as THREE from 'three';
import { ATMOS, AtmosphereSpec, ExteriorKit } from '../../engine/kit/exteriors';
import { CamState } from '../../engine/kit/camera';
import { easeInOutCubic, easeInOutSine, easeOutCubic, lerp, clamp01 } from '../../engine/util';
import { makeRig, P, Seg } from '../titanic2/r11_motion';
import { buildPortal, portalOpen, PortalTiming } from '../ww1/room_portal';
import { Puffs } from '../run/hall_props';
import { buildGateway, buildLand, buildTrees, GATE_OFF, groundH, WALL } from './gate_arch';
import { BAR, buildBarrel, buildBarrier, buildCart, buildCrate, buildCushion, buildOpenSign, buildPlaque, buildPurse, buildSack, buildSackStack, buildTaxBoard, CART, CoinPile, Sparkles, smooth, springOut } from './gate_props';
import { InteriorRig } from '../../engine/kit/interiors';

export { GATE_OFF } from './gate_arch';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HP = Math.PI / 2;
type N3 = [number, number, number];
export const PLAQUE_MIN_T = 57.06;

/** sunny afternoon, blue sky with soft clouds, golden warm key from the west-south-west so the gate's west face is lit */
export const GATE_SKY: AtmosphereSpec = {
  ...ATMOS.golden,
  zenith: '#2c7ce2', mid: '#7cc0f4', horizon: '#fbecd0', below: '#c8d6e0', horizonWidth: 0.16,
  sun: { az: 238, el: 44, col: '#fff4d0', size: 0.04, glow: 0.9, rays: 0.25 },
  cloud: { cover: 0.34, scale: 2.0, lit: '#ffffff', mid: '#fff0e0', shade: '#aec4ec', high: 0.5, speed: 0.008 },
  haze: { density: 0.0007 },
  light: { key: '#ffeccc', keyI: 3.0, hemiSky: '#cfe6ff', hemiGround: '#c9b896', hemiI: 1.25 },
  grade: { exposure: 0.98, sat: 1.12, contrast: 1.06, lift: 0.045, warm: 0.01 },
};

export interface Gate {
  group: THREE.Group;
  anchors: Record<string, THREE.Vector3>;
  camPresets: GateCams;
  stoneOnly: boolean;
  setStoneOnly(on: boolean): void;
  update(t: number, camera: THREE.PerspectiveCamera): void;
  light(rig: InteriorRig, focus: THREE.Vector3, shadow?: number): void;
  clear(): THREE.Color;
  grade(): ReturnType<ExteriorKit['env']['gradeFor']>;
  barrier(t0: number, mode: 'slam' | 'lift', dur?: number): void;
  swapBoard(t0: number): void;
  coinGrow(t0: number, dur?: number): void;
  purses(t0: number, target: THREE.Vector3 | ((t: number) => THREE.Vector3), o?: { stagger?: number; dur?: number; hop?: number }): void;
  cart(t0: number, speed?: number, o?: { x0?: number; z0?: number; arriveT0?: number; arriveDur?: number }): void;
  sackHandover(t0: number, dur: number, from: THREE.Vector3 | ((t: number) => THREE.Vector3), to: THREE.Vector3 | ((t: number) => THREE.Vector3), o?: { then?: { t0: number; dur: number }; showFrom?: number; hideAt?: number }): void;
  portal(t0: number, o?: PortalTiming): void;
  puff(t0: number, p: THREE.Vector3, s?: number): void;
  sparkle(t0: number, p: THREE.Vector3, o?: { n?: number; size?: number; spread?: number }): void;
  plaque(t0: number): void;
  barrierAngle(t: number): number;
  poleAt(t: number, s: number): THREE.Vector3;
  cartPose(t: number): { pos: THREE.Vector3; dist: number; speed: number; bounce: number; shown: boolean };
  cartAnchor(name: 'seat' | 'cargo' | 'step' | 'donkeyHead', t: number): THREE.Vector3;
  pursePos(i: number, t: number): THREE.Vector3;
  boardSwapped(t: number): boolean;
}
export interface GateCams {
  widePush(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  whipApproach(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  slamClose(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  taxClose(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  liftTrack(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  swapClose(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  cartTrack(t0: number, t1: number, o?: CamOpts & { side?: 1 | -1; lag?: number }): (t: number) => CamState;
  finalReveal(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  priceClose(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  cushionClose(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  handoverClose(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  portalClose(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
  gateLow(t0: number, t1: number, o?: CamOpts): (t: number) => CamState;
}
export interface CamOpts { whipIn?: number; whipOut?: number; aperture?: number }

const W = (v: THREE.Vector3) => v.clone().add(GATE_OFF);
const L = (v: THREE.Vector3) => v.clone().sub(GATE_OFF);
const asFn = (v: THREE.Vector3 | ((t: number) => THREE.Vector3)) => (typeof v === 'function' ? v : () => v);

export function buildGate(): Gate {
  const root = new THREE.Group(); const group = new THREE.Group(); group.position.copy(GATE_OFF); // the sky dome follows the camera in WORLD space, so it lives outside the offset group
  const kit = new ExteriorKit({ atmosphere: GATE_SKY, ocean: false }); root.add(kit.group, group);
  const gw = buildGateway(); group.add(gw.group);
  group.add(buildLand());
  const trees = buildTrees(); group.add(trees.group);
  const props = new THREE.Group(); group.add(props);
  const puffs = new Puffs(14, 9); group.add(puffs.group); puffs.group.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) (me.material as THREE.MeshBasicMaterial).color.set('#f1e3c2'); });
  const sparks = new Sparkles(48); group.add(sparks.group);

  // ---------------------------------------------------------------- the barrier
  const bar = buildBarrier(); props.add(bar.group);
  // ---------------------------------------------------------------- tax board + open sign on the same posts
  const BOARD = V(-3.9, 0, 5.1);
  const tax = buildTaxBoard(); tax.position.copy(BOARD); props.add(tax);
  const board = tax.children.find((c) => (c as THREE.Group).isGroup && c.position.y === 0.62) as THREE.Group; // the carved board (posts + roof stay)
  const sign = buildOpenSign();
  const signPivot = new THREE.Group(); signPivot.position.set(0.0, 2.38, 0); tax.add(signPivot); sign.group.position.set(-0.04, -1.45, 0); signPivot.add(sign.group);
  const hang = new THREE.Group(); signPivot.add(hang); const ropeM = new THREE.MeshStandardMaterial({ color: '#8a6a3c', roughness: 1 });
  for (const z of [-0.6, 0.6]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 6), ropeM); r.position.set(-0.04, 0.12, z); hang.add(r); }
  const barBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.0, 8), new THREE.MeshStandardMaterial({ color: '#5a3a1e', roughness: 0.9 })); barBeam.rotation.x = HP; barBeam.position.set(-0.04, 2.62, 0); barBeam.visible = false; tax.add(barBeam);
  signPivot.visible = false;

  // ---------------------------------------------------------------- spice dressing
  const pepper = buildSack({ seed: 77, open: true, spice: '#2a2320', r: 0.3, h: 0.95, tint: '#f6ecd6' }); pepper.position.set(-6.4, 0, 4.4); pepper.rotation.y = 0.5; props.add(pepper);
  // spilled peppercorns around the sack
  { const R = (() => { let a = 5; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(); const sp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 6, 5), new THREE.MeshStandardMaterial({ color: '#3a2e28', roughness: 0.45 }), 90); const m = new THREE.Matrix4(); for (let i = 0; i < 90; i++) { const a = R() * 6.283, r = 0.25 + R() * 0.55; m.compose(V(-6.4 + Math.cos(a) * r + 0.2, 0.02, 4.4 + Math.sin(a) * r), new THREE.Quaternion(), V(1, 1, 1)); sp.setMatrixAt(i, m); } sp.castShadow = true; props.add(sp); }
  const coins = new CoinPile(); const coinG = new THREE.Group(); coinG.position.set(-5.5, 0, 6.2); coinG.scale.setScalar(1.35); coinG.add(coins.mesh); props.add(coinG);
  const stacks: [number, number, number, number, number][] = [[-5.6, 0, 11.4, 3, 0.4], [-5.0, 0, -6.0, 3, -0.3], [-9.4, 0, -5.8, 4, 0.2], [-2.6, 0, -9.0, 3, 0.6]];
  stacks.forEach(([x, , z, rows, ry], i) => { const s = buildSackStack(i + 3, rows); s.position.set(x, groundH(x, z), z); s.rotation.y = ry; props.add(s); });
  const crates: [number, number, number, number, number, string | undefined][] = [[-9.0, 0, 10.4, 0.3, 0, '#c93a1a'], [-9.05, 0.58, 10.45, -0.2, 1, '#e0a31a'], [-10.6, 0, 9.0, 0.6, 2, undefined], [-4.2, 0, -7.4, 0.2, 3, '#7a8a3a'], [-6.4, 0, -7.6, -0.4, 4, '#b8641c']];
  crates.forEach(([x, y, z, ry, sd, sp]) => { const c = buildCrate(sd, 0.9, 0.58, 0.7, sp); c.position.set(x, y, z); c.rotation.y = ry; props.add(c); });
  const barrels: [number, number, string | undefined][] = [[-12.0, 11.4, '#c93a1a'], [-11.0, 12.0, '#e0a31a'], [-3.6, -6.6, undefined], [-7.6, -4.6, '#6a8a3a'], [-2.8, 8.6, undefined]];
  barrels.forEach(([x, z, sp], i) => { const b = buildBarrel(i, sp); b.position.set(x, 0, z); b.rotation.y = i; props.add(b); });
  // cushion on a stool + purses
  const cush = buildCushion(); const CUSH = V(-5.9, 0, -1.6); cush.group.position.copy(CUSH); props.add(cush.group);
  const purseOf = [0, 1, 2].map((i) => buildPurse(i)); const purseHome = [V(-0.3, 0.84, 0.12), V(0.12, 0.85, -0.12), V(0.34, 0.84, 0.1)].map((v) => v.add(CUSH));
  purseOf.forEach((p, i) => { p.position.copy(purseHome[i]); p.rotation.y = i * 1.3; props.add(p); });
  // the cart
  const cartObj = buildCart(); props.add(cartObj.group); cartObj.group.visible = true;
  // sack for the handover
  const hSack = buildSack({ seed: 91, tint: '#f6ecd6', spice: '#2a2320', r: 0.27, h: 0.85 }); hSack.visible = false; props.add(hSack);

  // ---------------------------------------------------------------- portal (blue, pop-out)
  const portal = buildPortal({ radius: 1.15, centreY: 1.45 }); portal.group.children.forEach((c, i) => { if (i >= 1 && i <= 3) c.visible = false; });
  const PORTAL_POS = V(-5.9, 1.4, 3.7); portal.group.position.copy(PORTAL_POS); portal.group.rotation.y = -HP + 0.28; group.add(portal.group);

  // ---------------------------------------------------------------- plaque (final reveal only)
  const plaque = buildPlaque(); const PLQ = V(-WALL.t / 2 - 0.32, 8.35, 0); plaque.group.position.copy(PLQ); plaque.group.rotation.y = -HP; group.add(plaque.group);
  let plaqueT0: number | null = null;

  // ---------------------------------------------------------------- state
  const barEv: { t0: number; mode: 'slam' | 'lift'; dur: number }[] = [];
  let swapT0 = Infinity; let growEv: { t0: number; dur: number } | null = null;
  let purseEv: { t0: number; target: (t: number) => THREE.Vector3; stagger: number; dur: number; hop: number } | null = null;
  let cartEv: { t0: number; speed: number; x0: number; z0: number; arrive: number; arriveDur: number } = { t0: 1e9, speed: 3.2, x0: -8.8, z0: 0.45, arrive: 1e9, arriveDur: 2.4 };
  const hand: { t0: number; dur: number; from: (t: number) => THREE.Vector3; to: (t: number) => THREE.Vector3; then?: { t0: number; dur: number }; showFrom: number; hideAt: number }[] = [];
  const portalEv: { t0: number; o: PortalTiming }[] = [];
  let stoneOnly = false;

  // ================================================================ barrier eval
  const UP = BAR.up;
  function barrierState(t: number): { theta: number; sinceHit: number; sinceEv: number } {
    const evs = [...barEv].sort((a, b) => a.t0 - b.t0);
    let cur = UP, hit = -1e9, lastEv = -1e9;
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i], end = e.t0 + e.dur, nextT = i + 1 < evs.length ? evs[i + 1].t0 : Infinity;
      if (t < e.t0) break;
      lastEv = e.t0;
      if (e.mode === 'slam') {
        if (t < Math.min(end, nextT)) {
          const u = (t - e.t0) / e.dur;
          if (u < 0.2) return { theta: cur * (1 + 0.075 * Math.sin((Math.PI * u) / 0.2)), sinceHit: t - hit, sinceEv: t - lastEv };
          const v = (u - 0.2) / 0.8; return { theta: cur * (1 - Math.pow(v, 2.3)), sinceHit: t - hit, sinceEv: t - lastEv };
        }
        hit = end; cur = 0;
        if (t < nextT) { const tau = t - end; return { theta: 0.2 * Math.exp(-5 * tau) * Math.abs(Math.sin(11 * tau)), sinceHit: tau, sinceEv: t - lastEv }; }
      } else {
        if (t < Math.min(end, nextT)) {
          const u = (t - e.t0) / e.dur, k = 0.5 * (easeInOutCubic(u) + easeInOutSine(u));
          return { theta: UP * k + 0.014 * Math.sin(u * 62) * Math.sin(Math.PI * u), sinceHit: t - hit, sinceEv: t - lastEv };
        }
        cur = UP;
        if (t < nextT) { const tau = t - end; return { theta: UP + 0.05 * Math.exp(-4 * tau) * Math.sin(10 * tau), sinceHit: t - hit, sinceEv: t - lastEv }; }
      }
    }
    return { theta: cur, sinceHit: t - hit, sinceEv: t - lastEv };
  }
  /** WORLD-local point along the pole, s metres from the hinge axle (s > 0 towards the tip) */
  function poleLocal(theta: number, s: number, off = 0) { return V(BAR.x, BAR.y + s * Math.sin(theta) - off * Math.cos(theta), BAR.hingeZ + s * Math.cos(theta) + off * Math.sin(theta)); }
  const swingImpulses = (t: number) => {
    // pendulum angle of the tip chain: impulses at every barrier event start and end
    let a = 0;
    for (const e of barEv) { for (const [te, amp] of [[e.t0, e.mode === 'slam' ? 0.22 : 0.3], [e.t0 + e.dur, e.mode === 'slam' ? 0.85 : 0.45]] as [number, number][]) { const tau = t - te; if (tau > 0) a += amp * Math.exp(-tau * 1.5) * Math.sin(tau * 5.4); } }
    return a + 0.05 * Math.sin(t * 1.7);
  };
  function updateBarrier(t: number) {
    const st = barrierState(t), th = st.theta;
    bar.pivot.rotation.x = -th;
    // squash on impact: the pole thickens, slightly shortens, a tiny vibration
    const sq = st.sinceHit >= 0 && st.sinceHit < 1.5 ? Math.exp(-st.sinceHit * 8) * Math.cos(st.sinceHit * 28) : 0;
    bar.pole.scale.set(1 + 0.2 * sq, 1 - 0.035 * sq, 1 + 0.2 * sq);
    bar.cw.rotation.x = 0.05 * sq; bar.forkTop.scale.set(1, 1 - 0.03 * Math.max(0, sq), 1);
    // chains + bell
    const tip = poleLocal(th, BAR.long + 0.02, 0.1).sub(V(BAR.x, 0, BAR.hingeZ));
    const phi = swingImpulses(t), Lc = bar.tipChain.len;
    const B = tip.clone().add(V(0, -Lc * Math.cos(phi), Lc * Math.sin(phi)));
    if (B.y + BAR.x * 0 < 0.35) B.y = 0.35;
    bar.tipChain.pose(tip, B, 0.04 + 0.05 * Math.abs(Math.sin(phi * 2)));
    bar.bell.position.copy(B).add(V(0, -0.2, 0)); bar.bell.rotation.set(0, 0, 0); bar.bell.rotation.x = -phi * 0.9;
    bar.clap.position.copy(B).add(V(0, -0.26 - 0.015 * Math.cos(t * 50) * Math.min(1, Math.abs(phi) * 4), 0.04 * Math.sin(phi * 3 + t * 9) * Math.min(1, Math.abs(phi) * 3)));
    const a = poleLocal(th, 1.9, 0.12).sub(V(BAR.x, 0, BAR.hingeZ)), b = poleLocal(th, 4.4, 0.12).sub(V(BAR.x, 0, BAR.hingeZ));
    const d = a.distanceTo(b), Ls = bar.swag.len, sag = Math.sqrt(Math.max(0.0, (3 * d * Math.max(0.0, Ls - d)) / 8)) + 0.04;
    bar.swag.pose(a, b, sag, V(0, -Math.cos(th), -Math.sin(th) * 0.9).normalize());
  }

  // ================================================================ cart eval
  const cartX = (t: number) => {
    const c = cartEv, tau = t - c.t0, r = 1.3; let dist = 0;
    if (tau > 0) dist = tau < r ? c.speed * r * (Math.pow(tau / r, 3) - Math.pow(tau / r, 4) / 2) : c.speed * r * 0.5 + c.speed * (tau - r);
    else if (t < c.arrive + c.arriveDur) dist = -30 * (1 - easeOutCubic(clamp01((t - c.arrive) / c.arriveDur)));
    else dist = 0;
    return dist;
  };
  function cartPose(t: number) {
    const c = cartEv, dist = cartX(t), v = Math.abs(cartX(t + 0.03) - cartX(t - 0.03)) / 0.06;
    const k = Math.min(1.4, v / Math.max(0.01, c.speed));
    const bounce = k * (0.018 * Math.sin(dist * 5.2) + 0.008 * Math.sin(dist * 11.7 + 1.2));
    return { pos: V(c.x0 + dist, bounce, c.z0), dist, speed: v, bounce, shown: t >= c.arrive };
  }
  function updateCart(t: number) {
    const cp = cartPose(t), g = cartObj.group; g.position.copy(cp.pos); g.position.y = cp.pos.y; g.visible = cp.shown;
    const k = cp.speed / Math.max(0.01, cartEv.speed);
    cartObj.body.position.y = 0.012 * k * Math.sin(cp.dist * 6.1 + 0.6); cartObj.body.rotation.z = 0.012 * k * Math.sin(cp.dist * 3.3); cartObj.body.rotation.x = 0.006 * k * Math.sin(cp.dist * 4.1);
    for (const w of cartObj.wheels) w.rotation.z = -cp.dist / CART.wheelR;
    // donkey: trot/walk phase from the distance, breathing + ear flick + tail swish while standing
    const D = cartObj.donkey, ph = cp.dist * 2.7, idle = 1 - k;
    D.legs.forEach((lg, i) => { const s = [0, 0.5, 0.5, 0][i]; const sw = Math.sin(ph * 2 * Math.PI * 0.5 + s * 2 * Math.PI); lg.rotation.z = -0.5 * sw * k * 0.8; (lg.userData.knee as THREE.Group).rotation.z = Math.max(0, Math.cos(ph * Math.PI + s * 2 * Math.PI)) * 0.7 * k; });
    D.body.position.y = 0.035 * k * Math.abs(Math.sin(ph * Math.PI)) + 0.006 * idle * Math.sin(t * 1.9);
    D.body.rotation.z = 0.012 * k * Math.sin(ph * Math.PI * 2);
    D.torso.scale.set(1.5, 0.82 + 0.012 * Math.sin(t * 2.1) * idle, 0.72 + 0.01 * Math.sin(t * 2.1));
    D.neck.rotation.z = 0.06 * Math.sin(ph * Math.PI * 2) * k + 0.03 * Math.sin(t * 0.9) * idle; D.head.rotation.z = 0.05 * Math.sin(ph * Math.PI * 2 + 0.8) * k - 0.04 * Math.sin(t * 0.7) * idle;
    D.tail.rotation.x = 0.35 * Math.sin(t * 3.1 + ph) * (0.5 + idle * 0.5); D.tail.rotation.z = 0.12 * Math.sin(t * 2.3);
    D.ears[0].rotation.x = -0.38 * -1 * 0.0 + 0.38 + 0.22 * Math.max(0, Math.sin(t * 0.8 + 2)) ** 6 * 0 + 0.0; D.ears[1].rotation.x = -0.38; D.ears[0].rotation.z = -0.22 + 0.18 * Math.max(0, Math.sin(t * 1.3)) ** 5; D.ears[1].rotation.z = -0.22 + 0.18 * Math.max(0, Math.sin(t * 1.1 + 2)) ** 5;
    D.hat.rotation.z = 0.12 + 0.05 * Math.sin(ph * Math.PI * 2 + 2) * k;
    // blinks: two-frame lids every ~3 s
    const bl = Math.floor(t / 3.1), tb = t - bl * 3.1 - 1.2 - 0.3 * Math.sin(bl * 7.1); const closed = tb > 0 && tb < 0.09;
    for (const e of D.eyes) (e.userData.lid as THREE.Mesh).rotation.x = closed ? 1.0 : 0.0, (e.userData.lid as THREE.Mesh).scale.y = closed ? 1.2 : 0.25;
  }
  const cartLocal = (name: 'seat' | 'cargo' | 'step' | 'donkeyHead', t: number) => { const cp = cartPose(t); return cartObj.anchors[name].clone().add(cp.pos).add(V(0, cartObj.body.position.y, 0)); };

  // ================================================================ board swap
  const boardHome = board.position.clone();
  function updateBoards(t: number) {
    const tau = t - swapT0;
    // old carved board
    if (tau < 0) { board.visible = true; board.position.copy(boardHome); board.rotation.set(0, 0, 0); }
    else if (tau < 1.0) {
      board.visible = true;
      if (tau < 0.14) { const u = tau / 0.14; board.position.set(boardHome.x, boardHome.y, boardHome.z); board.position.x = boardHome.x + 0.1 * Math.sin(Math.PI * u) * -1; board.rotation.z = 0.09 * Math.sin(Math.PI * u); }
      else { const u = (tau - 0.14) / 0.86, e = Math.pow(u, 1.8); board.position.set(boardHome.x - 4.5 * e, boardHome.y + 13 * e + 0.0, boardHome.z - 1.5 * e); board.rotation.set(5.2 * e, 0.4 * e, 6.5 * e); }
    } else board.visible = false;
    // new sign: spring pop at +0.22 s with a swing
    const u2 = tau - 0.24;
    signPivot.visible = u2 >= 0 && !stoneOnly; barBeam.visible = signPivot.visible;
    if (u2 >= 0) { const s = Math.max(0.001, springOut(u2, 15, 0.45)); signPivot.scale.setScalar(s); signPivot.rotation.z = 0.2 * Math.exp(-u2 * 2.6) * Math.sin(u2 * 9.5); signPivot.rotation.x = 0.0; sign.group.rotation.y = 0; }
  }

  // ================================================================ purses
  const hopPos = (i: number, t: number) => {
    const e = purseEv; const home = purseHome[i];
    if (!e) return { p: home.clone(), s: V(1, 1, 1), rot: 0, landed: false };
    const t0 = e.t0 + i * e.stagger, tau = t - t0, tgtFn = e.target;
    const off = [V(-0.12, 0, 0.0), V(0.0, 0.0, 0.06), V(0.12, 0, -0.03)][i];
    if (tau < 0) return { p: home.clone(), s: V(1, 1, 1), rot: 0, landed: false };
    const wait = 0.16; // anticipation squash
    if (tau < wait) { const u = tau / wait; return { p: home.clone(), s: V(1 + 0.12 * Math.sin(Math.PI * u), 1 - 0.2 * Math.sin(Math.PI * u), 1 + 0.12 * Math.sin(Math.PI * u)), rot: 0, landed: false }; }
    const u = (tau - wait) / e.dur;
    const tgt = L(tgtFn(t)).add(off);
    if (u >= 1) { const l = (tau - wait - e.dur); const b = Math.exp(-l * 9) * Math.sin(l * 26); return { p: tgt.clone().add(V(0, 0.05 * Math.abs(b) * 0, 0)), s: V(1 - 0.18 * b * 0.5, 1 + 0.3 * b * 0.5, 1 - 0.18 * b * 0.5), rot: 0.3 * Math.exp(-l * 6) * Math.sin(l * 14), landed: true }; }
    const k = easeInOutCubic(u), p = home.clone().lerp(tgt, k); p.y += e.hop * 4 * u * (1 - u);
    return { p, s: V(1 - 0.06 * Math.sin(Math.PI * u), 1 + 0.12 * Math.sin(Math.PI * u), 1 - 0.06 * Math.sin(Math.PI * u)), rot: u * 6.28 * (i % 2 ? -1 : 1), landed: false };
  };
  const pursePos = (i: number, t: number) => W(hopPos(i, t).p);

  // ================================================================ sack handover
  function updateHandover(t: number) {
    let vis = false;
    for (const h of hand) {
      const from = h.from(t), toL = (tt: number) => h.to(tt);
      const on = t >= h.showFrom && t < h.hideAt; if (!on) continue; vis = true;
      let p = L(from);
      if (t >= h.t0) { const u = clamp01((t - h.t0) / h.dur), k = easeInOutCubic(u); const tt = L(toL(t)); p = L(from).lerp(tt, k); p.y += 0.7 * 4 * u * (1 - u); hSack.rotation.z = Math.sin(u * Math.PI) * 0.6; hSack.rotation.y = u * 1.4; if (u >= 1) { p = tt; hSack.rotation.set(0, 0.4, 0); } }
      else { p.y += 0.02 * Math.sin(t * 4); hSack.rotation.set(0, 0.4, 0); }
      if (h.then && t >= h.then.t0) { const u = clamp01((t - h.then.t0) / h.then.dur), k = easeInOutCubic(u); const a = L(h.to(h.then.t0)), c = cartLocal('cargo', t); p = a.lerp(c, k); p.y += 0.9 * 4 * u * (1 - u); hSack.rotation.z = Math.sin(u * Math.PI) * -0.5; hSack.rotation.y = 0.4 + u * 1.0; if (u >= 1) { p = c.clone(); hSack.rotation.set(0, 1.4, 0); } }
      hSack.position.copy(p); const u0 = clamp01((t - h.showFrom) / 0.2); hSack.scale.setScalar(Math.max(0.01, springOut(t - h.showFrom, 18, 0.55)) * (u0 > 0 ? 1 : 0));
    }
    hSack.visible = vis && !stoneOnly;
  }

  // ================================================================ coin pile
  const coinIdx = (i: number) => coins.appearIndex(i);
  const coinMax = Math.max(...Array.from({ length: coins.total }, (_, i) => coins.appearIndex(i)));
  function updateCoins(t: number) {
    if (!growEv) { coins.update(t, 1, () => 0, 1); return; }
    const g = growEv; const max = coinMax;
    coins.update(t, t >= g.t0 + g.dur + 1.0 ? 1 : 0.5, (i) => g.t0 + (coinIdx(i) / max) * g.dur, 1);
  }

  // ================================================================ anchors
  const anchors: Record<string, THREE.Vector3> = {
    ruler: W(V(-3.95, 0, -2.0)), sailor: W(V(-5.0, 0, 0.9)), traveler: W(V(-5.0, 0, 2.5)), portal: W(PORTAL_POS), cushion: W(CUSH.clone().setY(0.84)),
    hinge: W(V(BAR.x, BAR.y, BAR.hingeZ)), tipRest: W(V(BAR.x, BAR.y, BAR.hingeZ + BAR.long)), board: W(BOARD.clone().setY(1.65)), pepper: W(V(-6.4, 0.8, 4.4)), coins: W(V(-5.5, 0.8, 6.2)),
    plaque: W(PLQ), archCentre: W(V(0, 2.2, 0)),
  };

  // ================================================================ per-frame
  function update(t: number, camera: THREE.PerspectiveCamera) {
    kit.update(t, camera); gw.update(t); trees.update(t);
    props.visible = !stoneOnly;
    updateBarrier(t); updateBoards(t); updateCart(t); updateCoins(t); updateHandover(t);
    purseOf.forEach((p, i) => { const h = hopPos(i, t); p.position.copy(h.p); p.scale.copy(h.s); p.rotation.y = i * 1.3 + h.rot; });
    // crowns: tiny idle glints
    cush.crowns.forEach((c, i) => { c.rotation.y = 0.2 * Math.sin(t * 0.6 + i); });
    // portal
    const pe = portalEv.filter((e) => t >= e.t0).sort((a, b) => b.t0 - a.t0)[0];
    portal.apply(t, pe ? portalOpen(pe.t0, t, pe.o) : portalOpen(1e9, t));
    portal.group.visible = !!pe && portal.group.visible;
    plaque.update(t, plaqueT0);
    puffs.update(t, camera); sparks.update(t, camera);
    root.updateMatrixWorld(true);
  }
  function light(rig: InteriorRig, focus: THREE.Vector3, shadow = 24) { kit.env.applyLights(rig.hemi, rig.key, focus, shadow); kit.env.applyFog(rig.fog); }

  // ================================================================ camera presets (all world coordinates; every preset moves)
  const AP = 0.14;
  const rig = (segs: Seg[], t0: number, t1: number, o: CamOpts = {}, clampY = 0.45, focus?: number) => makeRig(segs, t0, t1, { whipIn: o.whipIn, whipOut: o.whipOut, off: GATE_OFF.clone(), aperture: o.aperture ?? AP, clampY, focus });
  const seg = (t0: number, t1: number, cls: Seg['cls'], a: P, b: P): Seg => ({ t0, t1, cls, a, b });
  const poleTip = (t: number, s = 4.4): N3 => { const p = poleLocal(barrierState(t).theta, s); return [p.x, p.y, p.z]; };
  const cams: GateCams = {
    widePush: (t0, t1, o) => rig([seg(t0, t1, 'decay', { aim: [-1.0, 3.4, 0.4], d: 19, az: -74, dy: 2.2, fov: 70 }, { aim: [-2.2, 2.6, 0.2], d: 12.5, az: -84, dy: 1.1, fov: 64 })], t0, t1, o),
    whipApproach: (t0, t1, o) => rig([seg(t0, t1, 'ramp', { aim: [0, 4.4, 0.4], d: 32, az: -92, dy: -1.6, fov: 64 }, { aim: [-0.5, 3.6, 0.2], d: 17, az: -82, dy: 0.2, fov: 66 })], t0, t1, o, 0.45),
    slamClose: (t0, t1, o) => rig([seg(t0, t1, 'decay', { aim: [-3.0, 1.7, 0.5], d: 9.6, az: -60, dy: 1.0, fov: 58 }, { aim: [-3.0, 1.1, 1.7], d: 5.8, az: -72, dy: 0.4, fov: 48 })], t0, t1, o),
    taxClose: (t0, t1, o) => rig([seg(t0, t1, 'decay', { aim: [-3.9, 1.9, 4.6], d: 6.4, az: -100, dy: 0.5, fov: 56 }, { aim: [-3.9, 1.75, 5.0], d: 4.5, az: -88, dy: 0.3, fov: 46 })], t0, t1, o),
    liftTrack: (t0, t1, o) => rig([seg(t0, t1, 'bell', { aim: (t) => poleTip(t, 3.6), d: 9.5, az: -50, dy: 0.5, fov: 64 }, { aim: (t) => poleTip(t, 4.2), d: 8.0, az: -72, dy: 1.2, fov: 60 })], t0, t1, o),
    swapClose: (t0, t1, o) => rig([seg(t0, t1, 'decay', { aim: [-3.8, 1.9, 5.1], d: 4.2, az: -112, dy: 0.2, fov: 52 }, { aim: [-3.8, 1.75, 5.1], d: 3.3, az: -96, dy: 0.1, fov: 44 })], t0, t1, o),
    finalReveal: (t0, t1, o) => rig([seg(t0, t1, 'bell', { aim: [-0.4, 6.4, 0.4], d: 19, az: -84, dy: -3.4, fov: 66 }, { aim: [-1.0, 7.9, 0.0], d: 8.6, az: -90, dy: -0.6, fov: 44 })], t0, t1, o, 0.4),
    priceClose: (t0, t1, o) => rig([seg(t0, t1, 'decay', { aim: [-5.9, 1.0, 5.3], d: 6.0, az: -92, dy: 0.7, fov: 58 }, { aim: [-5.7, 1.35, 5.4], d: 4.3, az: -78, dy: 0.3, fov: 50 })], t0, t1, o),
    cushionClose: (t0, t1, o) => rig([seg(t0, t1, 'decay', { aim: [-5.9, 1.0, -1.2], d: 5.0, az: -70, dy: 0.7, fov: 54 }, { aim: [-5.8, 1.0, -0.8], d: 3.6, az: -82, dy: 0.4, fov: 46 })], t0, t1, o),
    handoverClose: (t0, t1, o) => rig([seg(t0, t1, 'drift', { aim: [-4.7, 1.3, -0.5], d: 7.4, az: -128, dy: 0.7, fov: 56 }, { aim: [-5.0, 1.3, -0.2], d: 6.0, az: -122, dy: 0.5, fov: 50 })], t0, t1, o),
    portalClose: (t0, t1, o) => rig([seg(t0, t1, 'decay', { aim: [-5.6, 1.4, 3.4], d: 8.0, az: -62, dy: 0.5, fov: 60 }, { aim: [-5.3, 1.45, 3.2], d: 5.8, az: -74, dy: 0.4, fov: 52 })], t0, t1, o),
    gateLow: (t0, t1, o) => rig([seg(t0, t1, 'decay', { aim: [0, 3.2, 0], d: 11, az: -70, dy: -1.1, fov: 74 }, { aim: [0.5, 3.6, 0], d: 6.0, az: -84, dy: -0.9, fov: 66 })], t0, t1, o, 0.3),
    /** the camera stands on the north verge west of the gate tower and PANS east with the cart (lagged follower), dollying slowly along; side = +1 north verge (cart moves screen-right) */
    cartTrack: (t0, t1, o = {}) => {
      const lag = o.lag ?? 0.2;
      return (t: number): CamState => {
        const u = clamp01((t - t0) / (t1 - t0)), e = easeInOutSine(u);
        const cp = cartPose(t - lag), cl = cartPose(t - lag + 0.5);
        const tgt = V(lerp(cp.pos.x, cl.pos.x, 0.5) + 1.6, 0.9, cp.pos.z * 0.6);
        const pos = V(-16.0 + 6.0 * e, 4.4 + 0.5 * e, 9.6 - 0.8 * e);
        const whip = o.whipIn && t - t0 < 0.42 ? 0.047 * (1 - Math.min(1, (t - t0) / 0.42)) : 0;
        return { pos: pos.add(GATE_OFF), tgt: tgt.add(GATE_OFF), fov: lerp(62, 54, e), roll: whip, focus: pos.distanceTo(tgt), aperture: o.aperture ?? AP };
      };
    },
  };

  const g: Gate = {
    group: root, anchors, camPresets: cams, get stoneOnly() { return stoneOnly; }, set stoneOnly(v: boolean) { stoneOnly = v; },
    setStoneOnly: (on) => { stoneOnly = on; }, update, light, clear: () => kit.env.horizonColour(), grade: () => kit.env.gradeFor(),
    barrier(t0, mode, dur = mode === 'slam' ? 0.55 : 1.9) {
      barEv.push({ t0, mode, dur });
      if (mode === 'slam') {
        const hit = t0 + dur, tip = V(BAR.x, 0.25, BAR.hingeZ + BAR.long);
        puffs.add(hit, tip.x, tip.y, tip.z, 10); puffs.add(hit + 0.07, tip.x - 0.4, tip.y, tip.z - 0.3, 8); puffs.add(hit + 0.12, tip.x - 0.2, tip.y + 0.2, tip.z - 0.8, 7); puffs.add(hit + 0.03, BAR.x - 0.3, 0.2, BAR.hingeZ + 0.2, 6); puffs.add(hit + 0.05, BAR.x - 0.2, 0.3, 0.0, 4.5); puffs.add(hit + 0.1, BAR.x - 0.6, 0.3, 1.4, 4.5);
      }
    },
    swapBoard(t0) { swapT0 = t0; sparks.add(t0 + 0.24, BOARD.clone().add(V(-0.3, 1.5, 0)), { n: 14, size: 0.45, spread: 1.6 }); puffs.add(t0, BOARD.x - 0.2, 1.6, BOARD.z, 3.2); puffs.add(t0 + 0.24, BOARD.x - 0.2, 1.4, BOARD.z, 2.4); },
    coinGrow(t0, dur = 1.6) { growEv = { t0, dur }; },
    purses(t0, target, o = {}) { purseEv = { t0, target: asFn(target), stagger: o.stagger ?? 0.22, dur: o.dur ?? 0.62, hop: o.hop ?? 0.55 }; },
    cart(t0, speed = 3.2, o = {}) { cartEv = { t0, speed, x0: o.x0 ?? -8.8, z0: o.z0 ?? 0.45, arrive: o.arriveT0 ?? t0 - 5, arriveDur: o.arriveDur ?? 2.4 }; puffs.add(t0 + 0.3, cartEv.x0 - 1.0, 0.25, cartEv.z0, 3.2); },
    sackHandover(t0, dur, from, to, o = {}) { hand.push({ t0, dur, from: asFn(from), to: asFn(to), then: o.then, showFrom: o.showFrom ?? t0 - 0.5, hideAt: o.hideAt ?? 1e9 }); },
    portal(t0, o = {}) { portalEv.push({ t0, o: { mode: 'out', openDur: 0.8, hold: 3.0, closeDur: 0.6, ...o } }); },
    puff(t0, p, s = 1) { const l = L(p); puffs.add(t0, l.x, l.y, l.z, s); },
    sparkle(t0, p, o) { sparks.add(t0, L(p), o); },
    plaque(t0) {
      if (t0 < PLAQUE_MIN_T) { console.warn(`gate.plaque: t0 ${t0} < ${PLAQUE_MIN_T} (forbidden words before the final 6 s): clamped`); t0 = PLAQUE_MIN_T; }
      plaqueT0 = t0; const x = PLQ.x - 0.2;
      puffs.add(t0, x, PLQ.y + 2.2, 0, 7); puffs.add(t0 + 0.05, x, PLQ.y + 2.0, -1.4, 5); puffs.add(t0 + 0.05, x, PLQ.y + 2.0, 1.4, 5); puffs.add(t0 + 1.12, x, PLQ.y - 0.9, 0, 7); puffs.add(t0 + 1.14, x, PLQ.y - 0.9, -1.5, 5); puffs.add(t0 + 1.14, x, PLQ.y - 0.9, 1.5, 5); puffs.add(t0 + 1.8, x, PLQ.y + 1.2, 0, 4.5);
      sparks.add(t0 + 2.25, V(x - 0.3, PLQ.y, 0), { n: 16, size: 0.55, spread: 2.4 });
    },
    barrierAngle: (t) => barrierState(t).theta,
    poleAt: (t, s) => W(poleLocal(barrierState(t).theta, s)),
    cartPose: (t) => { const c = cartPose(t); return { ...c, pos: W(c.pos) }; },
    cartAnchor: (n, t) => W(cartLocal(n, t)),
    pursePos, boardSwapped: (t) => t >= swapT0 + 0.14,
  };
  return g;
}
void smooth; void easeOutCubic; void buildBarrel;
