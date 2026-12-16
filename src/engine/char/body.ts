// Body rig for the traced characters (White Wojak / Gray NPC), round 9.
// Built from the TRACED parts of the client's turnaround sheets (torso_*, arm_upper/arm_lower/hand_*, thigh/shin/foot_* in front / 3-4 /
// back, both sides): every piece is the sheet's own vector linework (skin + ink + shorts), rotated rigidly about the joint that is its
// element origin. Nothing is redrawn. The cut ends of the traced parts are flat and open, so every bendable joint gets a CAP: a skin
// disc with an ink ring in the sheet's line weight, placed under the two pieces so only the outside notch of a bend shows it.
//
// Contract (ADAPTER_INTERFACES.md): ctx origin = FEET CENTRE, y up negative. solveBody -> BodyFrame (joints), then drawLegs, drawTorso,
// drawArm(side), withPart. The adapter applies dx/dy/rot/squash/bob/mirror itself; this module applies lean/sway/breath/walk/sit/IK.
// `drawBody` below is a self-contained convenience (own pose struct) used by the test harness and for quick previews.
//
// Units are char units (sheet px x 2.05); the traced Wojak is 943 units tall (the adapter may scale the ctx by 900/943 = 0.955).

export type Kind = 'wojak' | 'npc';
export type View = 'front' | '34' | 'back';
export type Vec = [number, number];

export interface Layer { role: string; color: string; d: string; name?: string }
export interface Elem {
  id: string; w: number; h: number; origin: Vec; anchors: Record<string, Vec>; layers: Layer[];
  sheetOffset?: Vec; // top-left of the element box in the sheet-unit frame (wojak parts)
  srcBox?: [number, number, number, number]; // same box in sheet px (npc parts; offset = srcBox x scale)
  sheetBox?: [number, number, number, number];
  kind?: Kind; // npc elements carry it; wojak ones do not (default wojak)
}
const elemOffset = (e: Elem, scale: number): Vec => e.sheetOffset ?? (e.sheetBox ?? e.srcBox ? [(e.sheetBox ?? e.srcBox)![0] * scale, (e.sheetBox ?? e.srcBox)![1] * scale] : [0, 0]);
export interface SkinFix { y0: number; step: number; xl: number[]; xr: number[] }
export interface BodyLib { scale: number; elements: Record<string, Elem>; fix?: Record<string, SkinFix> }

// ---- contract types (structurally identical to char_types.ts)
export interface ArmCmd { hand?: Vec; fk?: Vec; elbow: 1 | -1; stretch: number }
export interface BodyState {
  view: View; facing: 1 | -1; walk?: number; gait: number; legSpread: number; legL: Vec; legR: Vec; sit: number; lean: number; sway: number;
  breath: number; squash: number; bob: number; armL: ArmCmd; armR: ArmCmd; armsLimp: number; rot: number;
}
export interface BodyFrame {
  neck: Vec; shoulderL: Vec; shoulderR: Vec; elbowL: Vec; elbowR: Vec; wristL: Vec; wristR: Vec; handAngleL: number; handAngleR: number;
  hipL: Vec; hipR: Vec; kneeL: Vec; kneeR: Vec; footL: Vec; footR: Vec; upperRot: number; stretchedL?: boolean; stretchedR?: boolean; priv?: unknown;
}
export type PartName = 'legL' | 'legR' | 'footL' | 'footR' | 'torso' | 'neck' | 'upperArmL' | 'upperArmR' | 'foreArmL' | 'foreArmR' | 'handL' | 'handR'
  | 'shinL' | 'shinR'; // shin* are an addition: the shin piece (legL/R is the thigh piece)
export interface PartInfo { path: Path2D; w: number; h: number; anchors: Record<string, Vec>; length?: number }

const D = Math.PI / 180;
/** legacy arm presets [outL, bendL, outR, bendR] in radians == stumbledraw ARMS (forearm angle = out - bend). The adapter resolves names itself;
 *  these are the traced-body tuned versions (degrees, absolute: [outL, foreL, outR, foreR]) used by drawBody's `arms` preset names. */
export const ARM_PRESETS: Record<string, [number, number, number, number]> = {
  down: [0, 0, 0, 0], relax: [10, 2, 10, 2], grab: [24, -58, 24, -58], wheel: [42, -30, 42, -30], up: [158, 168, 158, 168], cheer: [150, 160, 150, 160],
  hips: [38, -42, 38, -42], point: [8, 0, 92, 92], pointUp: [8, 0, 135, 135], headgrab: [95, 175, 95, 175], flail: [110, 135, 130, 150],
  fall: [125, 140, 95, 125], shrug: [50, -10, 50, -10], slam: [35, -10, 110, 120], slamL: [110, 120, 35, -10], pull: [15, -5, 50, 20], chest: [22, -112, 22, -112],
};

// ------------------------------------------------------------------------------------------------ library
let LIB: BodyLib | null = null;
export function setBodyLib(l: BodyLib) { LIB = l; RIGS.clear(); }
export function getBodyLib(): BodyLib | null { return LIB; }
const PART_RE = /^(torso|arm_upper|arm_lower|hand|thigh|shin|foot)_/;
export async function loadBodyLib(base: string, kinds: Kind[] = ['wojak', 'npc']): Promise<BodyLib> {
  const lib: BodyLib = { scale: 2.05, elements: {}, fix: {} };
  for (const k of kinds) {
    const idx = await (await fetch(`${base}/${k}/index.json`)).json();
    lib.scale = idx.scale ?? lib.scale;
    for (const id of Object.keys(idx.elements)) {
      if (!PART_RE.test(id)) continue;
      lib.elements[`${k}/${id}`] = await (await fetch(`${base}/${k}/${idx.elements[id].file}`)).json();
    }
    try { // optional: per-row outline bounds of the torsos (skin that sticks out beyond the outline is clipped once an arm leaves)
      const r = await fetch(`${base}/${k}/body_fix.json`);
      if (r.ok) { const f = await r.json(); for (const id of Object.keys(f)) lib.fix![`${k}/${id}`] = f[id]; }
    } catch { /* none */ }
  }
  setBodyLib(lib);
  return lib;
}

// ------------------------------------------------------------------------------------------------ rig (derived from the part elements)
interface Piece { el: Elem; off: Vec; org: Vec; mirror?: boolean }
interface ArmRig { upper: Piece; lower: Piece; hand: Piece; sh: Vec; el: Vec; wr: Vec; tip: Vec; ra: [number, number, number]; len: [number, number, number]; rad: [number, number, number]; mirrored: boolean }
interface LegRig { thigh: Piece; shin: Piece; foot: Piece; hip: Vec; kn: Vec; an: Vec; ra: [number, number]; len: [number, number]; rad: [number, number, number] }
interface Rig {
  kind: Kind; view: View; torso: Piece; arms: { L: ArmRig; R: ArmRig }; legs: { L: LegRig; R: LegRig };
  g: Vec; // ground point (feet centre) in the sheet-unit frame
  extras: { el: Elem; off: Vec; keep: [number, number, number, number] }[]; neck: Vec; hipY: number; shoulderY: number; waistY: number; inkW: number; skin: string; ink: string; far: 'L' | 'R' | null;
}
const RIGS = new Map<string, Rig>();
// per-kind landmarks measured on the sheets (sheet px): lowest ink row of the feet, and the top of the waistband (the torso splits there)
const SOLE_Y_PX: Record<Kind, Record<View, number>> = { wojak: { front: 484.5, '34': 483.5, back: 482.5 }, npc: { front: 368.5, '34': 367.5, back: 366.5 } };
const WAIST_Y_PX: Record<Kind, number> = { wojak: 291, npc: 248 };
/** the traced figures are not 900 units tall: scale the ctx by this to get the contract's 900 px figure (wojak 943 units, npc 703 units) */
export const FIGURE_UNITS: Record<Kind, number> = { wojak: 943, npc: 703 };
export const suggestedScale = (k: Kind) => 900 / FIGURE_UNITS[k];
const angDown = (dx: number, dy: number) => Math.atan2(dx, dy);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sstep = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

function getRig(kind: Kind, view: View): Rig {
  const key = `${kind}_${view}`;
  let r = RIGS.get(key);
  if (r) return r;
  if (!LIB) throw new Error('body: library not loaded (loadBodyLib / setBodyLib)');
  const E = (id: string): Elem => {
    const e = LIB!.elements[`${kind}/${id}`];
    if (!e) throw new Error(`body: missing part ${kind}/${id}`);
    return e;
  };
  const P = (id: string, mirror = false): Piece => { const el = E(id); return { el, off: elemOffset(el, LIB!.scale), org: el.origin, mirror }; };
  const J = (p: Piece): Vec => [p.off[0] + p.org[0], p.off[1] + p.org[1]];
  const far: 'L' | 'R' | null = view === '34' ? 'R' : null;
  const mkArm = (s: 'L' | 'R'): ArmRig => {
    // the far arm of the 3/4 view is only a sliver on the sheet (it hides behind the torso): pose it with the near arm's art mirrored,
    // planted on the sliver's own shoulder, so it reads as a full arm when it swings out
    const mirrored = view === '34' && s === 'R';
    const src = mirrored ? 'L' : s;
    const upper = P(`arm_upper_${view}_${src}`, mirrored), lower = P(`arm_lower_${view}_${src}`, mirrored), hand = P(`hand_${view}_${src}`, mirrored);
    let sh = J(upper), el = J(lower), wr = J(hand);
    const tip0: Vec = [J(hand)[0] + (hand.el.anchors.tip[0] - hand.org[0]), J(hand)[1] + (hand.el.anchors.tip[1] - hand.org[1])];
    let tip = tip0;
    if (mirrored) { // mirror the joint chain about the shoulder's vertical, then plant it on the far shoulder's own position
      const far = J(P(`arm_upper_${view}_R`));
      const mx = (q: Vec): Vec => [far[0] - (q[0] - sh[0]), far[1] + (q[1] - sh[1])];
      el = mx(el); wr = mx(wr); tip = mx(tip0); sh = far;
    }
    const ra: [number, number, number] = [angDown(el[0] - sh[0], el[1] - sh[1]), angDown(wr[0] - el[0], wr[1] - el[1]), angDown(tip[0] - wr[0], tip[1] - wr[1])];
    const len: [number, number, number] = [Math.hypot(el[0] - sh[0], el[1] - sh[1]), Math.hypot(wr[0] - el[0], wr[1] - el[1]), Math.hypot(tip[0] - wr[0], tip[1] - wr[1])];
    return { upper, lower, hand, sh, el, wr, tip, ra, len, rad: [upper.el.w * 0.34, lower.el.w * 0.36, lower.el.w * 0.34], mirrored };
  };
  const mkLeg = (s: 'L' | 'R'): LegRig => {
    const thigh = P(`thigh_${view}_${s}`), shin = P(`shin_${view}_${s}`), foot = P(`foot_${view}_${s}`);
    const hip = J(thigh), kn = J(shin), an = J(foot);
    return {
      thigh, shin, foot, hip, kn, an, ra: [angDown(kn[0] - hip[0], kn[1] - hip[1]), angDown(an[0] - kn[0], an[1] - kn[1])],
      len: [Math.hypot(kn[0] - hip[0], kn[1] - hip[1]), Math.hypot(an[0] - kn[0], an[1] - kn[1])],
      rad: [thigh.el.w * 0.3, shin.el.w * 0.4, shin.el.w * 0.31],
    };
  };
  const torso = P(`torso_${view}`);
  // In the 3/4 view the far (right) side of the torso outline was traced as part of the far arm: keep it on the torso
  const extras: Rig['extras'] = [];
  if (view === '34') for (const id of ['arm_upper_34_R', 'arm_lower_34_R']) { const e = LIB.elements[`${kind}/${id}`]; if (e) extras.push({ el: e, off: elemOffset(e, LIB.scale), keep: [-1e4, -1e4, 24, 1e4] }); }
  if (kind === 'npc') { // the gray NPC's torso side outline was traced with the arms' inner lines: keep that inner band on the torso
    for (const sd of ['L', 'R'] as const) for (const pre of ['arm_upper', 'arm_lower']) {
      const e = LIB.elements[`${kind}/${pre}_${view}_${sd}`];
      if (e) extras.push({ el: e, off: elemOffset(e, LIB.scale), keep: sd === 'L' ? [e.w * 0.55, -1e4, 1e4, 1e4] : [-1e4, -1e4, e.w * 0.45, 1e4] });
    }
  }
  const legs = { L: mkLeg('L'), R: mkLeg('R') };
  const g: Vec = [(legs.L.hip[0] + legs.R.hip[0]) / 2, SOLE_Y_PX[kind][view] * LIB.scale];
  const skinL = torso.el.layers.find((l) => l.role === 'skin');
  const inkL = torso.el.layers.find((l) => l.role === 'ink');
  r = {
    kind, view, torso, extras, arms: { L: mkArm('L'), R: mkArm('R') }, legs, g, neck: J(torso),
    hipY: (legs.L.hip[1] + legs.R.hip[1]) / 2 - 10, shoulderY: torso.off[1] + (torso.el.anchors.shoulderL?.[1] ?? 100), waistY: WAIST_Y_PX[kind] * LIB.scale,
    inkW: 5.1, skin: skinL?.color ?? '#ffffff', ink: inkL?.color ?? '#111', far,
  };
  RIGS.set(key, r);
  return r;
}
export function farArmSide(kind: Kind, view: View): -1 | 1 | 0 { const r = getRig(kind, view).far; return r === 'L' ? -1 : r === 'R' ? 1 : 0; }

// ------------------------------------------------------------------------------------------------ geometry helpers
interface Mat { a: number; b: number; c: number; d: number; e: number; f: number }
const I: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const mul = (m: Mat, n: Mat): Mat => ({ a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f });
const trans = (x: number, y: number): Mat => ({ a: 1, b: 0, c: 0, d: 1, e: x, f: y });
const rotM = (t: number): Mat => ({ a: Math.cos(t), b: Math.sin(t), c: -Math.sin(t), d: Math.cos(t), e: 0, f: 0 });
const scaleM = (x: number, y: number): Mat => ({ a: x, b: 0, c: 0, d: y, e: 0, f: 0 });
const ap = (m: Mat, p: Vec): Vec => [m.a * p[0] + m.c * p[1] + m.e, m.b * p[0] + m.d * p[1] + m.f];
const useM = (c: CanvasRenderingContext2D, m: Mat) => c.transform(m.a, m.b, m.c, m.d, m.e, m.f);

const P2D = new WeakMap<object, Path2D>();
function path2d(o: { d: string }): Path2D { let p = P2D.get(o); if (!p) { p = new Path2D(o.d); P2D.set(o, p); } return p; }
const OUTLINE = new WeakMap<object, Path2D>();
/** the traced ink layer = silhouette contours + interior detail strokes (nipples, belly line...). Under a garment only the big contours are drawn. */
function outlineOnly(l: { d: string }, w: number, h: number): Path2D {
  let p = OUTLINE.get(l);
  if (!p) {
    p = new Path2D();
    for (const sub of l.d.split(/(?=M)/)) {
      const n = (sub.match(/-?\d+\.?\d*/g) ?? []).map(Number); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); }
      const edge = x0 < 14 || x1 > w - 14 || y0 < 6 || y1 > h - 6; // contours hug the element border; interior detail strokes do not
      if (x1 - x0 > 0.45 * w || y1 - y0 > 0.3 * h || (edge && x1 - x0 + y1 - y0 > 40)) p.addPath(new Path2D(sub));
    }
    OUTLINE.set(l, p);
  }
  return p;
}
const SKINP = new WeakMap<Elem, Path2D>();
function skinPath(e: Elem): Path2D { let p = SKINP.get(e); if (!p) { p = path2d(e.layers.find((l) => l.role === 'skin') ?? e.layers[0]); SKINP.set(e, p); } return p; }
/** A uniform = the traced body parts re-filled with garment colours (stripes / cuff bands drawn INSIDE the part's own skin silhouette), so sleeves, trousers and shoes
 *  share the exact traced outline of the arm / leg / foot (no separate cut-out garment shapes: zero gaps, one consistent #111 ink line). */
export interface UniPart { fill: string; stripe?: string; bands?: { t: number; w: number; color: string }[] }
export interface Uniform { torso?: UniPart; upperArm?: UniPart; foreArm?: UniPart; leg?: UniPart; foot?: UniPart; period?: number; thick?: number; neckCut?: number; hem?: string; hemDrop?: number }
let UNI: Uniform | null = null;
export function setUniform(u: Uniform | null) { UNI = u; }
function uniFor(id: string): UniPart | undefined {
  if (!UNI) return undefined;
  if (id.startsWith('arm_upper')) return UNI.upperArm;
  if (id.startsWith('arm_lower')) return UNI.foreArm;
  if (id.startsWith('thigh_') || id.startsWith('shin_')) return UNI.leg;
  if (id.startsWith('foot_')) return UNI.foot;
  return undefined;
}
/** stripes + bands inside the part's own silhouette (clip = the part's skin path) */
function paintUni(c: CanvasRenderingContext2D, e: Elem, skin: Layer, u: UniPart, y0 = 0, y1 = 1e5) {
  if (!u.stripe && !u.bands) return;
  c.save(); c.clip(path2d(skin));
  if (u.stripe) { const per = UNI?.period ?? 22, th = UNI?.thick ?? 9; c.fillStyle = u.stripe; for (let y = 6; y < e.h + per; y += per) if (y + th > y0 && y < y1) c.fillRect(-60, y, e.w + 120, th); }
  for (const b of u.bands ?? []) { c.fillStyle = b.color; c.fillRect(-60, b.t * e.h - b.w / 2, e.w + 120, b.w); }
  c.restore();
}
function drawEl(c: CanvasRenderingContext2D, e: Elem, hideCloth = false, pass: 'all' | 'skin' | 'ink' = 'all') {
  const sc = e.id.startsWith('torso_') ? null : skinClipPath(e);
  for (const l of e.layers) {
    if (hideCloth && l.role === 'cloth') continue;
    if (pass === 'skin' && l.role !== 'skin') continue;
    if (pass === 'ink' && l.role === 'skin') continue;
    const up = l.role === 'skin' ? uniFor(e.id) : undefined;
    c.fillStyle = up ? up.fill : l.color;
    if (l.role === 'skin' && sc) { c.save(); c.clip(sc); c.fill(path2d(l), 'nonzero'); if (up) paintUni(c, e, l, up); c.restore(); } else { c.fill(path2d(l), 'nonzero'); if (up) paintUni(c, e, l, up); }
  }
}
/** matrix (feet-centre frame) that places a piece whose origin (joint) lands on `at`, rotated from its rest angle `rest` to `ang` (both "from straight down, + toward +x") */
function pieceM(at: Vec, rest: number, ang: number, stretch = 1, mirror = false): Mat {
  return mul(mul(trans(at[0], at[1]), rotM(rest - ang)), scaleM(mirror ? -1 : 1, stretch));
}
/** stray ink in the traced parts (a bit of the shorts edge in the hands, the hem line in the thighs, cut-edge dashes): rectangles [x0,y0,x1,y1]
 *  in the part's own units that are NOT drawn. Data, so a re-traced part set just needs its entries removed. */
const INF = 1e4;
function exclRects(e: Elem): [number, number, number, number][] | null {
  const id = e.id, w = e.w, h = e.h;
  const t: Record<string, [number, number, number, number][]> = {
    hand_front_L: [[59, 38, INF, INF]], hand_34_L: [[57, 44, INF, INF]], hand_back_L: [[59.5, 28, INF, INF]], hand_back_R: [[-INF, 0, 8.5, INF]],
    hand_front_R: [[-INF, 78, 12, INF]], hand_34_R: [[-INF, 0, 7, INF]],
  };
  if (t[id]) return t[id];
  if (id.startsWith('thigh_')) return [[14, 0, w - 14, 40]]; // the shorts hem line duplicated in the thigh
  if (/^arm_(upper|lower)_(back|34)_/.test(id)) return [[w * 0.25, h - 14, w * 0.75, INF]];
  return null;
}
const EXCL = new WeakMap<Elem, Path2D | null>();
function exclPath(e: Elem): Path2D | null {
  let p = EXCL.get(e);
  if (p === undefined) {
    const r = exclRects(e);
    if (r) { p = new Path2D(); p.rect(-INF, -INF, 2 * INF, 2 * INF); for (const [x0, y0, x1, y1] of r) p.rect(x0, y0, x1 - x0, y1 - y0); } else p = null;
    EXCL.set(e, p);
  }
  return p;
}
function drawPiece(c: CanvasRenderingContext2D, p: Piece, m: Mat, pass: 'all' | 'skin' | 'ink' = 'all') {
  c.save(); useM(c, m); c.translate(-p.org[0], -p.org[1]);
  const ex = exclPath(p.el);
  if (ex && pass === 'all') { // exclusion rects only hide stray INK; the skin fill must stay whole (visible thighs of the NPC)
    c.save(); drawEl(c, p.el, false, 'skin'); c.clip(ex, 'evenodd'); drawEl(c, p.el, false, 'ink'); c.restore();
  } else if (ex && pass === 'ink') { c.save(); c.clip(ex, 'evenodd'); drawEl(c, p.el, false, pass); c.restore(); }
  else drawEl(c, p.el, false, pass);
  if (pass === 'ink' && !p.el.id.startsWith('torso_')) { // close the 1-2 unit ink gap the tracing leaves at a cut end: thicken the ink only in thin bands at both ends
    const w = p.el.w, h = p.el.h, B = 9, D = 2.6;
    for (const [y0, y1] of [[-6, B], [h - B, h + 6]]) {
      c.save(); c.beginPath(); c.rect(-20, y0, w + 40, y1 - y0); c.clip();
      for (const l of p.el.layers) if (l.role === 'ink') { c.fillStyle = l.color; const P = path2d(l); for (const dy of [-D, D]) { c.save(); c.translate(0, dy); c.fill(P); c.restore(); } }
      c.restore();
    }
  }
  c.restore();
}
/** pieces of one limb: all skins first, then all ink, so the ink at a joint is never cut by the next piece's skin edge (no hairline seam) */
function drawLimb(c: CanvasRenderingContext2D, ps: [Piece, Mat][]) {
  for (const [p, m] of ps) drawPiece(c, p, m, 'skin');
  for (const [p, m] of ps) drawPiece(c, p, m, 'ink');
}

// ------------------------------------------------------------------------------------------------ solve
interface ArmSol { a: [number, number, number]; st: number; pts: [Vec, Vec, Vec, Vec]; reached: boolean }
interface LegSol { a: [number, number, number]; st0: number; pts: [Vec, Vec, Vec]; sole: Vec }
interface Priv { rig: Rig; U: Mat; L: Mat; torsoM: Mat; torsoL: Mat; arms: { L: ArmSol; R: ArmSol }; legs: { L: LegSol; R: LegSol }; lean: number; sit: number }

/** 2-bone IK; angles from straight down, + toward +x. es = +1/-1 picks the elbow side */
export function ik2(root: Vec, target: Vec, l1: number, l2: number, es: number, maxStretch: number): { a1: number; a2: number; s: number; reached: boolean } {
  const dx = target[0] - root[0], dy = target[1] - root[1];
  let d = Math.hypot(dx, dy), s = 1;
  const maxD = (l1 + l2) * 0.999;
  const reached = d <= maxD;
  if (d > maxD) s = Math.min(1 + maxStretch, d / maxD);
  const L1 = l1 * s, L2 = l2 * s;
  d = clamp(d, Math.abs(L1 - L2) + 1, (L1 + L2) * 0.999);
  const th = angDown(dx, dy);
  const al = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const a1 = th + es * al;
  const ex = Math.sin(a1) * L1, ey = Math.cos(a1) * L1;
  const a2 = Math.atan2(Math.sin(th) * d - ex, Math.cos(th) * d - ey);
  return { a1, a2, s, reached };
}

export function solveBody(kind: Kind, st: BodyState): BodyFrame {
  const rig = getRig(kind, st.view);
  const g = rig.g;
  const F = (p: Vec): Vec => [p[0] - g[0], p[1] - g[1]]; // sheet frame -> feet-centre frame
  const walking = st.walk !== undefined;
  const ph = (st.walk ?? 0) * Math.PI * 2;
  const gait = st.gait ?? 1;
  const sit = clamp(st.sit ?? 0, 0, 1);
  const view = st.view;
  const thighLen = rig.legs.L.len[0];
  const sitDrop = 0.8 * thighLen * sit;
  // upper body matrix about the pelvis
  const hp = F([g[0], rig.hipY]);
  const L = trans(0, sitDrop); // pelvis / shorts / legs
  let U = L; // upper body: bends about the waist (the shorts and legs stay)
  const wy = rig.waistY - g[1];
  if (st.lean || st.sway || st.breath) {
    const shear: Mat = { a: 1, b: 0, c: -st.sway / Math.max(1, rig.waistY - rig.shoulderY), d: 1, e: 0, f: 0 };
    const bend = mul(rotM(st.lean), mul(shear, scaleM(1 + st.breath * 0.012, 1 + st.breath * 0.008)));
    U = mul(L, mul(trans(hp[0], wy), mul(bend, trans(-hp[0], -wy))));
  }
  const torsoM = mul(U, trans(rig.torso.off[0] - g[0], rig.torso.off[1] - g[1]));
  const torsoL = mul(L, trans(rig.torso.off[0] - g[0], rig.torso.off[1] - g[1]));
  // ---- legs
  const legs = {} as { L: LegSol; R: LegSol };
  for (const s of ['L', 'R'] as const) {
    const lg = rig.legs[s];
    const sg = s === 'L' ? -1 : 1;
    const ph2 = ph + (s === 'L' ? 0 : Math.PI);
    let swing = 0, lift = 0, knee = 0;
    if (walking) {
      const k = view === '34' ? 1 : 0.4;
      swing = Math.sin(ph2) * 0.36 * gait * k;
      lift = Math.max(0, Math.cos(ph2)) * (view === '34' ? 18 : 30) * gait;
      knee = Math.max(0, Math.cos(ph2)) * 0.45 * gait * (view === '34' ? 1 : 0.5);
    }
    const ex = (s === 'L' ? st.legL : st.legR) ?? [0, 0];
    const d0 = sg * st.legSpread * 0.45 + swing;
    const a0 = lg.ra[0] + d0, a1 = lg.ra[1] + d0 + knee, a2 = 0 + (-d0 * 0.8 - knee * 0.4);
    const hip = F(lg.hip);
    const root: Vec = [hip[0] + ex[0], hip[1] + sitDrop - ex[1] - lift * 0.4];
    const st0 = 1 - sit * 0.8;
    const kn: Vec = [root[0] + Math.sin(a0) * lg.len[0] * st0, root[1] + Math.cos(a0) * lg.len[0] * st0];
    const an: Vec = [kn[0] + Math.sin(a1) * lg.len[1], kn[1] + Math.cos(a1) * lg.len[1]];
    const soleDrop = g[1] - lg.an[1] - 0; // ankle -> sole in rest
    const sole: Vec = [an[0] - Math.sin(a2) * soleDrop * 0 + Math.sin(a2) * soleDrop, an[1] + Math.cos(a2) * soleDrop];
    legs[s] = { a: [a0, a1, a2], st0, pts: [root, kn, an], sole };
  }
  // ---- arms
  const arms = {} as { L: ArmSol; R: ArmSol };
  for (const s of ['L', 'R'] as const) {
    const ar = rig.arms[s];
    const sg = s === 'L' ? -1 : 1;
    const cmd = s === 'L' ? st.armL : st.armR;
    const sh = ap(U, F(ar.sh));
    const l1 = ar.len[0], l2 = ar.len[1] + ar.len[2] * 0.5; // hand centre is the IK end effector
    let a1: number, a2: number, stc = 1, reached = true;
    if (cmd.hand) {
      const r = ik2(sh, cmd.hand, l1, l2, sg * cmd.elbow, clamp(cmd.stretch ?? 0.35, 0, 1));
      a1 = r.a1; a2 = r.a2; stc = r.s; reached = r.reached;
    } else if (walking && !cmd.fk) {
      const sw = Math.sin(ph + (s === 'L' ? Math.PI : 0)) * 0.34 * gait * (view === '34' ? 1 : 0.3);
      a1 = ar.ra[0] + (view === '34' ? sw : sg * Math.abs(sw) * 0.5) + st.lean;
      a2 = ar.ra[1] + (view === '34' ? sw + 0.1 + Math.max(0, sw) * 0.5 : sg * Math.abs(sw) * 0.5) + st.lean;
    } else {
      let [o, f] = cmd.fk ? [cmd.fk[0], cmd.fk[0] - cmd.fk[1]] : [0, 0];
      if (st.armsLimp && st.rot) { o -= st.rot * st.armsLimp * sg; f -= st.rot * st.armsLimp * 1.3 * sg; }
      const w1 = Math.max(0, 1 - Math.abs(o) / 0.5), w2 = Math.max(0, 1 - Math.abs(f) / 0.5);
      a1 = sg * o + ar.ra[0] * w1 + st.lean; a2 = sg * f + ar.ra[1] * w2 + st.lean;
    }
    const el: Vec = [sh[0] + Math.sin(a1) * l1 * stc, sh[1] + Math.cos(a1) * l1 * stc];
    const wr: Vec = [el[0] + Math.sin(a2) * ar.len[1] * stc, el[1] + Math.cos(a2) * ar.len[1] * stc];
    const tip: Vec = [wr[0] + Math.sin(a2 + (ar.ra[2] - ar.ra[1])) * ar.len[2] * stc, wr[1] + Math.cos(a2 + (ar.ra[2] - ar.ra[1])) * ar.len[2] * stc];
    arms[s] = { a: [a1, a2, a2], st: stc, pts: [sh, el, wr, tip], reached };
  }
  const priv: Priv = { rig, U, L, torsoM, torsoL, arms, legs, lean: st.lean, sit };
  return {
    neck: ap(torsoM, [rig.torso.org[0], rig.torso.org[1]]), shoulderL: arms.L.pts[0], shoulderR: arms.R.pts[0], elbowL: arms.L.pts[1], elbowR: arms.R.pts[1],
    wristL: arms.L.pts[2], wristR: arms.R.pts[2], handAngleL: arms.L.a[1], handAngleR: arms.R.a[1],
    hipL: legs.L.pts[0], hipR: legs.R.pts[0], kneeL: legs.L.pts[1], kneeR: legs.R.pts[1], footL: legs.L.sole, footR: legs.R.sole,
    upperRot: st.lean, stretchedL: !arms.L.reached, stretchedR: !arms.R.reached, priv,
  };
}

// ------------------------------------------------------------------------------------------------ drawing
function disc(c: CanvasRenderingContext2D, rig: Rig, at: Vec, r: number, alpha = 1, clipOut?: Path2D, clipM?: Mat, fill?: string) {
  c.save();
  if (clipOut && clipM) { // ring only outside the given silhouette
    const outer = new Path2D(); outer.rect(-1e5, -1e5, 2e5, 2e5);
    const mm = new Path2D(); mm.addPath(clipOut, new DOMMatrix([clipM.a, clipM.b, clipM.c, clipM.d, clipM.e, clipM.f]));
    outer.addPath(mm);
    c.clip(outer, 'evenodd');
  }
  c.globalAlpha = alpha;
  c.beginPath(); c.arc(at[0], at[1], r, 0, Math.PI * 2);
  c.fillStyle = fill ?? rig.skin; c.fill();
  c.lineWidth = rig.inkW; c.strokeStyle = rig.ink; c.stroke();
  c.restore();
}

export function drawLegs(c: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, _st?: BodyState) {
  const pv = fr.priv as Priv, rig = pv.rig;
  c.save();
  for (const s of ['R', 'L'] as const) {
    const lg = rig.legs[s], sol = pv.legs[s];
    const [a0, a1, a2] = sol.a;
    const [root, kn, an] = sol.pts;
    // caps first (fill the outside of a bend), then foot, shin, thigh (the thigh overlaps the knee)
    if (Math.abs(a1 - a0 - (lg.ra[1] - lg.ra[0])) > 0.03) disc(c, rig, kn, lg.rad[1]);
    if (Math.abs(a2) > 0.03) disc(c, rig, an, lg.rad[2]);
    drawLimb(c, [[lg.foot, pieceM(an, 0, a2)], [lg.shin, pieceM(kn, lg.ra[1], a1)], [lg.thigh, pieceM(root, lg.ra[0], a0, sol.st0)]]);
  }
  c.restore();
}
const SKINCLIP = new WeakMap<object, Path2D>();
function skinClipPath(e: Elem): Path2D | null {
  const f = LIB?.fix?.[`${e.kind ?? 'wojak'}/${e.id}`];
  if (!f) return null;
  let p = SKINCLIP.get(f);
  if (!p) {
    p = new Path2D();
    p.rect(-50, -50, e.w + 100, f.y0 + 50);
    const n = f.xl.length;
    p.moveTo(f.xl[0], f.y0);
    for (let i = 0; i < n; i++) p.lineTo(f.xl[i], f.y0 + i * f.step);
    for (let i = n - 1; i >= 0; i--) p.lineTo(f.xr[i], f.y0 + i * f.step);
    p.closePath();
    p.rect(-50, f.y0 + (n - 1) * f.step, e.w + 100, 200); // below the table: nothing to clip
    p.rect(-50, f.y0 - 400, e.w + 100, 400); // above the table: nothing to clip either (the NPC's shoulder tops / back hand were left unfilled)
    SKINCLIP.set(f, p);
  }
  return p;
}
export function drawTorso(c: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, _st?: BodyState, hideShorts = false) {
  const pv = fr.priv as Priv;
  const el = pv.rig.torso.el, wl = pv.rig.waistY - pv.rig.torso.off[1]; // local y of the waist split
  const sc = skinClipPath(el);
  const U = UNI?.torso;
  const K = el.h / 477; // the unit the uniform constants were tuned in (Wojak torso); the NPC's parts are smaller
  const ncut = (el.anchors.neck?.[1] ?? 20) + (UNI?.neckCut ?? 36) * K; // jacket starts below the neck column (the shirt collar overlay covers the join)
  const half = (m: Mat, y0: number, y1: number, upper: boolean) => {
    c.save(); useM(c, m); const q = new Path2D(); q.rect(-1e4, y0, 2e4, y1 - y0); c.clip(q);
    for (const l of el.layers) {
      if (hideShorts && l.role === 'cloth') continue;
      if (U && l.role === 'cloth') continue; // trousers replace the traced shorts
      if (U && l.role === 'skin') {
        const lowCut = 462 * K, jy = wl + (UNI?.hemDrop ?? 30) * K;
        const slab = (ya: number, yb: number, fill: string, stripes: boolean) => {
          const a0 = Math.max(ya, y0), b0 = Math.min(yb, y1); if (b0 <= a0) return;
          c.save(); if (sc && !UNI) c.clip(sc); const r = new Path2D(); r.rect(-1e4, a0, 2e4, b0 - a0);
          if (ya === ncut) { const nx = el.anchors.neck?.[0] ?? el.w / 2; r.rect(-1e4, Math.max(a0 - 40 * K, y0), nx - 58 * K + 1e4, 40 * K); r.rect(nx + 58 * K, Math.max(a0 - 40 * K, y0), 1e4, 40 * K); } // shoulders start higher than the neck column
          c.clip(r);
          c.fillStyle = fill; c.fill(path2d(l)); if (stripes) paintUni(c, el, l, U); c.restore();
        };
        if (upper) { c.save(); if (sc) c.clip(sc); const r2 = new Path2D(); r2.rect(-1e4, y0, 2e4, ncut - y0); c.clip(r2); c.fillStyle = l.color; c.fill(path2d(l)); c.restore(); } // bare neck column first, the jacket overpaints the shoulders
        slab(ncut, jy, U.fill, true);                       // jacket / shirt: from below the neck column to the hem
        slab(jy, lowCut, UNI?.leg?.fill ?? U.fill, false);  // trousers
        if (!upper && jy > y0 && UNI?.hem !== 'none') { c.save(); if (sc) c.clip(sc); c.clip(path2d(l)); c.beginPath(); c.moveTo(-50, jy); c.lineTo(el.w + 50, jy); c.lineWidth = 5; c.strokeStyle = '#111'; c.stroke(); c.restore(); }
        continue;
      }
      if (U && l.role === 'ink') { // only the silhouette contours; no belt ticks / shorts hem / nipples under a garment
        c.save(); const ex = new Path2D(); ex.rect(-1e4, -1e4, 2e4, 2e4); ex.rect(-1e4, 440 * K, 2e4, 1e4); c.clip(ex, 'evenodd');
        c.fillStyle = l.color; c.fill(outlineOnly(l, el.w, el.h)); c.restore(); continue;
      }
      c.fillStyle = l.color;
      if (l.role === 'skin' && sc) { c.save(); c.clip(sc); c.fill(path2d(l)); c.restore(); } else c.fill(path2d(l));
    }
    c.restore();
  };
  half(pv.torsoL, wl, 1e4, false); // shorts + belt stay with the pelvis
  half(pv.torsoM, -1e4, wl + 0.7, true); // chest and belly bend at the waist
  for (const x of pv.rig.extras) { // outline pieces that were traced with the far arm
    const wx = pv.rig.waistY - x.off[1];
    const g = pv.rig.g;
    for (const [m0, y0, y1] of [[pv.U, -1e4, wx + 0.7], [pv.L, wx, 1e4]] as [Mat, number, number][]) {
      c.save(); useM(c, mul(m0, trans(x.off[0] - g[0], x.off[1] - g[1])));
      const q = new Path2D(); q.rect(x.keep[0], Math.max(y0, x.keep[1]), x.keep[2] - x.keep[0], Math.min(y1, x.keep[3]) - Math.max(y0, x.keep[1])); c.clip(q);
      for (const l of x.el.layers) if (l.role === 'ink') { c.fillStyle = l.color; c.fill(path2d(l)); }
      c.restore();
    }
  }
}
/** bare upper arm + forearm (no hand: hands.ts draws it at wristL/R rotated by handAngleL/R; drawRestHand draws the sheet's own) */
export function drawArm(c: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, side: -1 | 1) {
  const pv = fr.priv as Priv, rig = pv.rig;
  const s = side < 0 ? 'L' : 'R';
  const ar = rig.arms[s], sol = pv.arms[s];
  const [sh, el] = sol.pts;
  const [a1, a2] = sol.a;
  c.save();
  const lifted = Math.abs(a1 - ar.ra[0] - pv.lean);
  const k = sstep((lifted - 0.15) / 0.4);
  if (k > 0.01) disc(c, rig, sh, ar.rad[0], k, skinPath(rig.torso.el), pv.torsoM, UNI?.upperArm?.fill); // shoulder cap, ring only outside the torso silhouette
  if (Math.abs(a2 - a1 - (ar.ra[1] - ar.ra[0])) > 0.03) disc(c, rig, el, ar.rad[1], 1, undefined, undefined, UNI?.foreArm?.fill);
  drawLimb(c, [[ar.lower, pieceM(el, ar.ra[1], a2, sol.st, ar.mirrored)], [ar.upper, pieceM(sh, ar.ra[0], a1, sol.st, ar.mirrored)]]);
  // skin patch over the abutting cut ends: hides the hairline where two rigid pieces meet (interior only, inside the ink lines)
  patch(c, rig, el, ar.rad[1] * 0.55, UNI?.foreArm?.fill);
  c.restore();
}
function patch(c: CanvasRenderingContext2D, rig: Rig, at: Vec, r: number, fill?: string) {
  c.beginPath(); c.arc(at[0], at[1], r, 0, Math.PI * 2); c.fillStyle = fill ?? rig.skin; c.fill();
}
/** the sheet's own hand at the wrist (used when hands.ts has nothing better; hands.ts gestures replace it) */
export function drawRestHand(c: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, side: -1 | 1) {
  const pv = fr.priv as Priv, ar = pv.rig.arms[side < 0 ? 'L' : 'R'], sol = pv.arms[side < 0 ? 'L' : 'R'];
  drawPiece(c, ar.hand, pieceM(sol.pts[2], ar.ra[1], sol.a[1], sol.st, ar.mirrored));
  c.save(); patch(c, pv.rig, sol.pts[2], ar.rad[2] * 0.5); c.restore();
}

export function withPart(c: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, part: PartName, fn: (c: CanvasRenderingContext2D, p: PartInfo) => void) {
  const pv = fr.priv as Priv, rig = pv.rig;
  let el: Elem, m: Mat, org: Vec;
  const side = part.endsWith('L') ? 'L' : 'R';
  if (part === 'torso' || part === 'neck') { el = rig.torso.el; m = pv.torsoM; org = [0, 0]; }
  else if (part === 'legL' || part === 'legR') { const l = rig.legs[side], s = pv.legs[side]; el = l.thigh.el; m = pieceM(s.pts[0], l.ra[0], s.a[0], s.st0); org = l.thigh.org; }
  else if (part === 'shinL' || part === 'shinR') { const l = rig.legs[side], s = pv.legs[side]; el = l.shin.el; m = pieceM(s.pts[1], l.ra[1], s.a[1]); org = l.shin.org; }
  else if (part === 'footL' || part === 'footR') { const l = rig.legs[side], s = pv.legs[side]; el = l.foot.el; m = pieceM(s.pts[2], 0, s.a[2]); org = l.foot.org; }
  else if (part === 'upperArmL' || part === 'upperArmR') { const a = rig.arms[side], s = pv.arms[side]; el = a.upper.el; m = pieceM(s.pts[0], a.ra[0], s.a[0], s.st, a.mirrored); org = a.upper.org; }
  else if (part === 'foreArmL' || part === 'foreArmR') { const a = rig.arms[side], s = pv.arms[side]; el = a.lower.el; m = pieceM(s.pts[1], a.ra[1], s.a[1], s.st, a.mirrored); org = a.lower.org; }
  else { const a = rig.arms[side], s = pv.arms[side]; el = a.hand.el; m = pieceM(s.pts[2], a.ra[1], s.a[1], s.st, a.mirrored); org = a.hand.org; }
  c.save();
  useM(c, m);
  c.translate(-org[0], -org[1]); // ctx = the element's own frame (top-left origin), like the traced path
  const anchors: Record<string, Vec> = { ...el.anchors };
  if (part === 'torso' || part === 'neck') anchors.neck = rig.torso.org;
  fn(c, { path: skinPath(el), w: el.w, h: el.h, anchors, length: el.h });
  c.restore();
}

// ------------------------------------------------------------------------------------------------ convenience: self-contained pose
export interface BodyPose {
  view?: View; facing?: 1 | -1; arms?: string; armsFrom?: string; armsK?: number; armL?: Vec; armR?: Vec; handL?: Vec; handR?: Vec; elbowL?: number; elbowR?: number;
  stretch?: number; walk?: number; gait?: number; squash?: number; rot?: number; dx?: number; dy?: number; lean?: number; sway?: number; bob?: number; breath?: number;
  sit?: number; legSpread?: number; legL?: Vec; legR?: Vec; armsLimp?: number; hideShorts?: boolean; hideArms?: boolean; restHands?: boolean;
}
export function poseToState(p: BodyPose): BodyState {
  const to = ARM_PRESETS[p.arms ?? 'down'] ?? ARM_PRESETS.down;
  const from = p.armsFrom ? ARM_PRESETS[p.armsFrom] ?? ARM_PRESETS.down : to;
  const e = p.armsFrom ? sstep(p.armsK ?? 1) : 1;
  const v = [0, 1, 2, 3].map((i) => (from[i] + (to[i] - from[i]) * e) * D);
  // preset [out, fore] absolute -> fk [out, bend = out - fore]
  const fkL: Vec = p.armL ?? [v[0], v[0] - v[1]], fkR: Vec = p.armR ?? [v[2], v[2] - v[3]];
  const cmd = (hand: Vec | undefined, fk: Vec, el?: number): ArmCmd => ({ hand, fk, elbow: (el ?? 1) >= 0 ? 1 : -1, stretch: p.stretch ?? 0.35 });
  return {
    view: p.view ?? 'front', facing: p.facing ?? 1, walk: p.walk, gait: p.gait ?? 1, legSpread: p.legSpread ?? 0, legL: p.legL ?? [0, 0], legR: p.legR ?? [0, 0],
    sit: p.sit ?? 0, lean: p.lean ?? 0, sway: p.sway ?? 0, breath: p.breath ?? 0, squash: p.squash ?? 0, bob: p.bob ?? 0,
    armL: cmd(p.handL, fkL, p.elbowL), armR: cmd(p.handR, fkR, p.elbowR), armsLimp: p.armsLimp ?? 0, rot: p.rot ?? 0,
  };
}
export interface DrawOpts { head?: (c: CanvasRenderingContext2D, neck: Vec, rot: number, fr: BodyFrame) => void; lib?: BodyLib }
/** Draw a whole bare body into a 1024 canvas (feet centre at 512,1000) incl. dx/dy/rot/squash/bob/mirror, in the adapter's draw order. */
export function drawBody(c: CanvasRenderingContext2D, kind: Kind, pose: BodyPose = {}, opts: DrawOpts = {}): BodyFrame {
  if (opts.lib) setBodyLib(opts.lib);
  const st = poseToState(pose);
  const rig = getRig(kind, st.view);
  const sq = st.squash;
  c.save();
  c.translate(512 + (pose.dx ?? 0), 1000 + (pose.dy ?? 0) + st.bob - (st.walk !== undefined ? Math.abs(Math.sin((st.walk) * Math.PI * 2)) * 12 * st.gait : 0));
  if ((pose.facing ?? 1) < 0) c.scale(-1, 1);
  c.scale(1 + sq * 0.16, 1 - sq * 0.2);
  if (st.rot) { const hy = rig.hipY - rig.g[1]; c.translate(0, hy); c.rotate(st.rot); c.translate(0, -hy); }
  const fr = solveBody(kind, st);
  const far = farArmSide(kind, st.view);
  drawLegs(c, kind, fr, st);
  if (!pose.hideArms && far) { drawArm(c, kind, fr, far); if (pose.restHands !== false) drawRestHand(c, kind, fr, far); }
  drawTorso(c, kind, fr, st, pose.hideShorts);
  const hands = pose.restHands !== false;
  const arm = (s: -1 | 1) => { drawArm(c, kind, fr, s); if (hands) drawRestHand(c, kind, fr, s); };
  void sq;
  if (opts.head) opts.head(c, fr.neck, st.rot + st.lean, fr);
  if (!pose.hideArms) for (const s of [-1, 1] as const) if (s !== far) arm(s);
  c.restore();
  return fr;
}
