// pose_adapter: drives the traced White Wojak / Gray NPC rig (heads / body / costume / npc / hands) from the SAME StumbleSpec + StumblePose
// the film clips (src/engine/kit/chars.ts perform()) already produce. So films keep working: `new StumbleActor(spec, h, { drawer: drawWojak })`.
//
//   drawChar(c, spec, pose)       the Drawer (a pure function of spec + pose; draws on the 1024 canvas, feet at y=1000, figure 900 tall)
//   makeDrawer(cast: CastSpec)    a Drawer bound to a cast entry (kind + costume + historical) -- the data-driven way
//   specFromCast(cast, legacy?)   a StumbleSpec carrying the rig fields, for StumbleActor(outfit)
//   resolvePose(...)              pure pose -> {head, body, order} translation (exported for tests / compare tooling)
//
// RULE: kind 'wojak' is the time-traveller HOST and is never historical (a wojak with `historical` throws); kind 'npc' is every real figure.
import { ARMS, StumblePose, StumbleSpec, FaceName, MouthName, Gesture } from '../stumbledraw';
import { heads, body, costume, npc, hands } from './char_backend';
import { suggestedScale, setUniform as setUniform_, Uniform } from './body';
const body_ = { setUniform: setUniform_ };
const uniCache = new WeakMap<object, Uniform | null>();
function uniOf(cos: any): Uniform | null {
  if (!cos?.uniform) return null;
  let u = uniCache.get(cos); if (u !== undefined) return u;
  const pal = cos.palette ?? {}; const col = (k?: string) => (k ? pal[k] ?? k : undefined) as string;
  const part = (p: any) => p ? { fill: col(p.fill), stripe: p.stripe ? col(p.stripe) : undefined, bands: p.bands?.map((b: any) => ({ t: b.t, w: b.w, color: col(b.color) })) } : undefined;
  const s = cos.uniform;
  u = { torso: part(s.torso), upperArm: part(s.upperArm), foreArm: part(s.foreArm), leg: part(s.leg), foot: part(s.foot), period: s.period, thick: s.thick, neckCut: s.neckCut, hem: s.hem, hemDrop: s.hemDrop };
  uniCache.set(cos, u); return u;
}
import type { ArmCmd, BodyFrame, BodyState, CastSpec, CostumeDef, CostumeRef, ExprName, HandGesture, HeadAnchors, HeadState, HistoricalDef, HistoricalRef, Kind, MouthShape, PartName, PropName, Vec, View } from './char_types';

export type { CastSpec } from './char_types';
export type RigSpec = StumbleSpec & { kind: Kind; costumeRef?: CostumeRef | string; historical?: HistoricalRef; hatOff?: boolean; figScale?: number; walkView?: View | 'auto' };

const CX = 512;
const FEET = 1000;
const HIP_Y = -330; // rot / squash pivot (matches the traced body's hips; body.ts exposes the same via frame.hipL)

// ------------------------------------------------------------------------------------------------ face names -> expressions
interface FaceDef { expr: ExprName[]; mouth?: MouthShape; sweat?: boolean; veins?: boolean; stubble?: boolean; lid?: number; brow?: number; gaze?: [number, number] }
/** candidates are tried in order against heads.hasExpr (the first the head system has wins) */
export const FACE_MAP: Record<FaceName, FaceDef> = {
  pill: { expr: ['neutral', 'sad'] },
  cold: { expr: ['cold', 'deadpan', 'neutral'] },
  stare: { expr: ['deadpan', 'neutral'], brow: 6 },
  angry: { expr: ['angry'], veins: true },
  yell: { expr: ['angry'], mouth: 'scream', veins: true, stubble: true },
  evil: { expr: ['angry'], mouth: 'smirk' },
  shock: { expr: ['shock'] },
  panic: { expr: ['terror', 'worried'], mouth: 'scream', sweat: true },
  worried: { expr: ['worried'], sweat: true },
  smug: { expr: ['smug', 'smirk'] },
  wink: { expr: ['wink', 'smirk'] },
  sad: { expr: ['sad'] },
  tired: { expr: ['tired', 'deadpan', 'sad'], lid: 0.45 },
  relieved: { expr: ['relieved', 'closed', 'smirk'], mouth: 'smile' },
  happy: { expr: ['happy', 'relieved', 'closed'], mouth: 'smile' },
  laugh: { expr: ['laugh', 'happy', 'closed'], mouth: 'laugh' },
  dizzy: { expr: ['dizzy', 'closed', 'worried'], mouth: 'wobble' },
  cry: { expr: ['cry', 'sad'], mouth: 'wobble' },
  love: { expr: ['love', 'happy', 'closed'], mouth: 'smile' },
  sleep: { expr: ['sleep', 'closed'], mouth: 'flat' },
};
/** legacy MouthName -> mouth patch ('none' = the expression's own) */
export const MOUTH_MAP: Record<MouthName, MouthShape> = {
  none: 'hide', smile: 'smile', grin: 'grin', open: 'scream', o: 'o', flat: 'flat', frown: 'frown', smirk: 'smirk', teeth: 'gritted', laugh: 'laugh', wobble: 'wobble', scream: 'scream', tongue: 'tongue', whistle: 'o',
};
const GEST_MAP: Record<Gesture, HandGesture> = { mitt: 'relax', point: 'point', thumb: 'thumb', open: 'open' };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (k: number) => k * k * (3 - 2 * k);

// ------------------------------------------------------------------------------------------------ pose -> states
export interface Resolved {
  kind: Kind;
  head: HeadState;
  body: BodyState;
  headOff: Vec; // headDx, headDy
  handsFront: boolean;
  squash: number;
  rot: number;
  dx: number; dy: number; bob: number;
  mirror: boolean;
  holdL?: PropName; holdR?: PropName;
  gestL?: HandGesture; gestR?: HandGesture;
}

/** head view from the turn value (-1..1): front below 0.35, else the 3/4 head; body only turns for strong turns / walking */
export let NECK_CUT = -4;
export const NECK_DY: Record<string, number> = { front: 14, '34': 14, back: 14 };
export function pickViews(p: StumblePose, walkView: View | 'auto' = 'auto'): { head: View; body: View; facing: 1 | -1 } {
  const t = p.turn ?? 0;
  const facing: 1 | -1 = t < 0 ? -1 : 1;
  const head: View = Math.abs(t) < 0.35 ? 'front' : '34';
  let bodyV: View = Math.abs(t) > 0.8 ? '34' : 'front';
  if (p.walk !== undefined) bodyV = walkView === 'auto' ? '34' : walkView;
  const ev = (p as any).view as string | undefined; // explicit view (compare sheets / hero poses)
  if (ev === 'back') return { head: 'back', body: 'back', facing };
  if (ev === 'side34') return { head: '34', body: '34', facing };
  if (ev === 'front') return { head: 'front', body: 'front', facing };
  return { head, body: bodyV, facing: p.walk !== undefined && head === 'front' ? 1 : facing };
}

function armCmd(p: StumblePose, side: -1 | 1): ArmCmd {
  const hand = side < 0 ? p.handL : p.handR;
  const elbow = (side < 0 ? p.elbowL : p.elbowR) ?? 1;
  const stretch = p.stretch ?? 0.35;
  if (hand) return { hand, elbow: elbow >= 0 ? 1 : -1, stretch };
  // 'down' = the sheet's own rest pose (traced pieces then line up exactly; any other angle opens a wedge at the elbow)
  const P4 = (n?: string): number[] => (!n || n === 'down' ? [0, 0, 0, 0] : ARMS[n] ?? [0, 0, 0, 0]);
  const preset = P4(p.arms);
  const from = p.armsFrom ? P4(p.armsFrom) : preset;
  const e = p.armsFrom ? ease(clamp(p.armsK ?? 1, 0, 1)) : 1;
  const i = side < 0 ? 0 : 2;
  let out = from[i] + (preset[i] - from[i]) * e;
  let bend = from[i + 1] + (preset[i + 1] - from[i + 1]) * e;
  const ov = side < 0 ? p.armL : p.armR;
  if (ov) { out = ov[0]; bend = ov[1]; }
  const fl = p.armsFlop;
  if (fl) { out += fl[i]; bend += fl[i + 1]; }
  if (p.armsLimp) out += (side < 0 ? -1 : 1) * clamp(-(p.rot ?? 0), -1.2, 1.2) * p.armsLimp * 0.7;
  return { fk: [out, bend], elbow: 1, stretch };
}

export function resolvePose(kind: Kind, p: StumblePose, o: { walkView?: View | 'auto' } = {}): Resolved {
  const face = (p.face ?? 'pill') as FaceName;
  const fd = FACE_MAP[face] ?? FACE_MAP.pill;
  const v = pickViews(p, o.walkView);
  const ex = (p as any).expr as string | undefined;
  const expr = ex && heads.hasExpr(kind, ex as ExprName) ? (ex as ExprName) : fd.expr.find((n) => heads.hasExpr(kind, n)) ?? fd.expr[fd.expr.length - 1];
  let mouth: MouthShape = fd.mouth ?? 'none';
  if (p.mouth) mouth = MOUTH_MAP[p.mouth] ?? 'none';
  const talk = p.talk && p.talk > 0.02 && p.mouth !== 'none' ? clamp(p.talk, 0, 1) : 0;
  const lid = clamp(Math.max(p.lid ?? 0, fd.lid ?? 0, p.blink ? 1 : 0), 0, 1);
  const sweat = p.sweat !== undefined ? p.sweat : fd.sweat ? 0.5 : undefined;
  const hs: HeadState = {
    expr,
    view: v.head,
    facing: v.facing,
    tilt: p.tilt ?? 0,
    squash: p.headSquash ?? 0,
    gazeX: clamp(p.look ?? 0, -1, 1), // screen space inside the figure's own (pre-mirror) frame
    gazeY: clamp(p.lookY ?? 0, -1, 1),
    lid,
    eyeScale: p.eyeScale ?? 1,
    mouth,
    talk,
    mouthW: p.mouthW ?? 1,
    browLift: (p.brow ?? 0) + (fd.brow ?? 0),
    browL: p.browL ?? [0, 0],
    browR: p.browR ?? [0, 0],
    sweat,
    veins: !!fd.veins,
    stubble: !!fd.stubble,
    tear: p.tear ?? 0,
    blush: p.blush ?? 0,
  };
  const bs: BodyState = {
    view: v.body,
    facing: v.facing,
    walk: p.walk,
    gait: p.gait ?? 1,
    legSpread: p.legSpread ?? 0,
    legL: p.legL ?? [0, 0],
    legR: p.legR ?? [0, 0],
    sit: clamp(p.sit ?? 0, 0, 1),
    lean: p.lean ?? 0,
    sway: p.sway ?? 0,
    breath: p.breath ?? 0,
    squash: p.squash ?? 0,
    bob: p.bob ?? 0,
    armL: armCmd(p, -1),
    armR: armCmd(p, 1),
    armsLimp: p.armsLimp ?? 0,
    rot: p.rot ?? 0,
  };
  const bob = (p.bob ?? 0) + (p.walk !== undefined ? -Math.abs(Math.sin(p.walk * Math.PI * 2)) * 12 * (p.gait ?? 1) : 0);
  // hands over the face (cry / headgrab / cover): draw arms after the head
  const faceH = (h?: Vec) => !!h && h[1] < -560 && Math.abs(h[0]) < 130;
  const handsFront = p.handsFront ?? (faceH(p.handL) || faceH(p.handR) || (!p.handL && !p.handR && p.arms === 'headgrab'));
  const g = (gest: Gesture | undefined, hold: PropName | undefined, item: typeof p.item): HandGesture | undefined =>
    hold ? hands.gestureFor(hold as PropName) ?? 'grip' : item && !item.front ? hands.gestureFor(undefined, item.kind) ?? 'rim' : gest ? GEST_MAP[gest] : undefined;
  return {
    kind, head: hs, body: bs, headOff: [p.headDx ?? 0, p.headDy ?? 0], handsFront,
    squash: p.squash ?? 0, rot: p.rot ?? 0, dx: p.dx ?? 0, dy: p.dy ?? 0, bob, mirror: !!p.mirror,
    holdL: p.holdL as PropName | undefined, holdR: p.holdR as PropName | undefined,
    gestL: g(p.gestL, p.holdL, p.item), gestR: g(p.gestR, p.holdR, p.item),
  };
}

// ------------------------------------------------------------------------------------------------ caches
const costCache = new WeakMap<object, CostumeDef>();
const histCache = new Map<string, HistoricalDef>();
function costumeOf(s: RigSpec): CostumeDef {
  let c = costCache.get(s);
  if (!c) {
    c = costume.loadCostume(s.costumeRef ?? s);
    // a costume ref may be partially overridden by legacy fields (hatOff): the costume module owns that merge
    costCache.set(s, c);
  }
  return c;
}
function histOf(s: RigSpec): HistoricalDef | undefined {
  if (!s.historical) return undefined;
  const key = typeof s.historical === 'string' ? s.historical : JSON.stringify(s.historical);
  let h = histCache.get(key);
  if (!h) histCache.set(key, (h = npc.loadHistorical(s.historical)));
  return h;
}
export function assertCast(s: { kind?: Kind; historical?: unknown; id?: string }) {
  if (s.kind === 'wojak' && s.historical) throw new Error(`cast "${s.id ?? '?'}": White Wojak is the time-traveller host and is never historical (use kind "npc")`);
}

// ------------------------------------------------------------------------------------------------ the drawing
export function drawChar(c: CanvasRenderingContext2D, sp: StumbleSpec, p: StumblePose) {
  const spec = sp as RigSpec;
  const kind: Kind = spec.kind ?? 'wojak';
  assertCast({ kind, historical: spec.historical });
  const R = resolvePose(kind, p, { walkView: spec.walkView });
  const cos = costumeOf(spec);
  const hist = kind === 'npc' ? histOf(spec) : undefined;
  const bareBody = !!hist && npc.replacesCostume(hist);
  const fs = spec.figScale ?? 1;

  body_.setUniform(uniOf(cos));
  c.save();
  c.clearRect(0, 0, 1024, 1024);
  c.translate(CX + R.dx, FEET + R.dy);
  if (fs !== 1) c.scale(fs, fs);
  if (R.rot) { c.translate(0, HIP_Y); c.rotate(R.rot); c.translate(0, -HIP_Y); }
  const sq = R.squash;
  c.scale(1 + sq * 0.25, 1 - sq * 0.2);
  c.translate(0, R.bob);
  c.save(); // mirror scope
  if (R.mirror) c.scale(-1, 1);

  const fr = body.solveBody(kind, R.body);
  const part = (name: PartName, side?: -1 | 1) => {
    body.withPart(c, kind, fr, name, (cc, pi) => {
      if (hist) npc.drawHistoricalBody(cc, hist, name, pi, R.body.view);
      if (!bareBody) costume.drawGarment(cc, cos, name, pi, R.body.view, kind);
    });
    void side;
  };

  // far arm (3/4 view) goes behind the torso
  const far: -1 | 0 | 1 = R.body.view === '34' ? ((-R.body.facing) as -1 | 1) : 0;
  const armPass = (side: -1 | 1) => {
    body.drawArm(c, kind, fr, side);
    part(side < 0 ? 'upperArmL' : 'upperArmR', side);
    part(side < 0 ? 'foreArmL' : 'foreArmR', side);
    drawHandAndProp(c, kind, fr, side, R);
  };

  // legs, torso
  body.drawLegs(c, kind, fr, R.body);
  part('legL'); part('legR'); part('footL'); part('footR');
  if (far !== 0) armPass(far);
  body.drawTorso(c, kind, fr, R.body);
  part('neck');
  part('torso');
  // carried item under the hands
  const item = p.item;
  if (item && !item.front) hands.drawItem(c, kind, item);

  const drawArms = () => { for (const s of [-1, 1] as const) if (s !== far) armPass(s); };
  const drawHeadAll = () => {
    c.save();
    c.translate(fr.neck[0] + R.headOff[0], fr.neck[1] + R.headOff[1] + (NECK_DY[R.head.view] ?? 0));
    c.rotate(fr.upperRot);
    // head-local frame from here (origin = neck anchor)
    const ha = heads.headAnchors(kind, R.head);
    if (hist) npc.drawHistorical(c, hist, ha, R.head.view, R.head.facing, 'behind', { lift: p.hatLift ?? 0, rot: p.hatRot ?? 0, hatOff: !!(p.hatOff || spec.hatOff) });
    const anch = heads.drawHead(c, kind, R.head);
    if (hist) npc.drawHistorical(c, hist, anch, R.head.view, R.head.facing, 'face', { lift: p.hatLift ?? 0, rot: p.hatRot ?? 0, hatOff: !!(p.hatOff || spec.hatOff) });
    const hatOff = !!(p.hatOff || spec.hatOff);
    if (hist && npc.hasHat(hist)) npc.drawHistorical(c, hist, anch, R.head.view, R.head.facing, 'top', { lift: p.hatLift ?? 0, rot: p.hatRot ?? 0, hatOff });
    else {
      if (hist) npc.drawHistorical(c, hist, anch, R.head.view, R.head.facing, 'top', { lift: 0, rot: 0, hatOff: true });
      if (!hatOff && costume.hasHat(cos) && !(hist && npc.replacesCostume(hist))) costume.drawHat(c, cos, anch, R.head.view, R.head.facing, { lift: p.hatLift ?? 0, rot: p.hatRot ?? 0 });
    }
    c.restore();
    return anch;
  };

  let lastHead: HeadAnchors;
  if (R.handsFront) { lastHead = drawHeadAll(); drawArms(); } else { drawArms(); lastHead = drawHeadAll(); }
  // the traced head ends in a flat cut at the neck: with a garment on, redraw the collar/shoulder garment below the neck anchor so the cut is covered
  if (!bareBody && !R.handsFront && R.body.view !== 'back') {
    c.save(); const q = new Path2D(); q.rect(-1e4, fr.neck[1] + R.headOff[1] + NECK_CUT, 2e4, 1e4); c.clip(q);
    part('torso');
    c.restore();
  }
  if (item?.front) hands.drawItem(c, kind, item);
  c.restore(); // mirror scope
  // emote mark: outside the mirror so it stays readable, placed from the head anchors
  if (p.mark) {
    const nx = (R.mirror ? -1 : 1) * (fr.neck[0] + R.headOff[0]);
    hands.drawMark(c, kind, p.mark, { at: [nx, fr.neck[1] + R.headOff[1]], anchors: lastHead }, R.mirror);
  }
  c.restore();
  body_.setUniform(null);
}

function drawHandAndProp(c: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, side: -1 | 1, R: Resolved) {
  const W = side < 0 ? fr.wristL : fr.wristR;
  const ang = side < 0 ? fr.handAngleL : fr.handAngleR;
  const g: HandGesture = (side < 0 ? R.gestL : R.gestR) ?? 'relax';
  const hold = side < 0 ? R.holdL : R.holdR;
  c.save();
  c.translate(W[0], W[1]);
  c.rotate(-ang); // rig angle 0 = straight down, + toward +x; canvas rotate(+) turns +y toward -x
  hands.drawHand(c, kind, g, { side, view: R.body.view });
  if (hold) hands.drawProp(c, kind, hold, { side, mirror: R.mirror });
  c.restore();
}

// ------------------------------------------------------------------------------------------------ public surface kept from wojakdraw.ts
export const drawWojak = drawChar;

/** build a Wojak or NPC rig spec from a legacy costume spec (colours etc. from stumbledraw's costume()); extra = the new data-driven fields */
export function wojakSpec(base: StumbleSpec, kind: Kind, extra: { costume?: CostumeRef | string; historical?: HistoricalRef; hatOff?: boolean; scale?: number; walkView?: View | 'auto'; id?: string } = {}): RigSpec {
  assertCast({ kind, historical: extra.historical, id: extra.id });
  return {
    ...base,
    kind,
    skin: kind === 'npc' ? '#8d8d8d' : '#ffffff',
    skinShade: kind === 'npc' ? '#6e6e6e' : '#ececec',
    costumeRef: extra.costume,
    historical: extra.historical,
    hatOff: extra.hatOff,
    figScale: extra.scale ?? suggestedScale(kind),
    walkView: extra.walkView,
  };
}

// ------------------------------------------------------------------------------------------------ cast spec (JSON) -> rig
/** a StumbleSpec-compatible object for a cast entry (so `new StumbleActor(specFromCast(cast), h, { drawer: drawChar })` works). `legacy` = optional old costume() spec for the colours the fallback needs */
export function specFromCast(cast: CastSpec, legacy?: StumbleSpec): RigSpec {
  assertCast(cast);
  const base: StumbleSpec = legacy ?? ({ skin: '', skinShade: '', hat: 'none', hatMain: '#000', hatAlt: '#000', hatShade: '#000', top: 'suit', topMain: '#000', topShade: '#000', pants: '#000', pantsShade: '#000', cuff: 'none', shoes: '#000' } as StumbleSpec);
  return wojakSpec(base, cast.kind, { costume: cast.costume, historical: cast.historical, hatOff: cast.hatOff, scale: cast.scale, id: cast.id });
}
export function makeDrawer(cast: CastSpec, legacy?: StumbleSpec) {
  const spec = specFromCast(cast, legacy);
  return (c: CanvasRenderingContext2D, _spec: StumbleSpec, p: StumblePose) => drawChar(c, spec, p);
}
