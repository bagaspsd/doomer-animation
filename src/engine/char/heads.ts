// Runtime head system for the two signature characters (White Wojak = the host, Gray NPC = every historical figure).
// EVERYTHING is drawn from the client's own traced sheet art (shared contract: element JSONs of SVG path layers, see lib.ts).
// The traced heads are cut into "pieces" (one closed sub-path each) and classified (outline / eyes / mouth / brows); a head is drawn
// VERBATIM unless the pose asks for a change: gaze and blink move/squash the traced eye pieces, talk swaps the traced mouth for a
// mouth cut from the expression heads (o / scream / gritted / smirk / flat) warped by a 0..1 openness, brows lift/tilt the traced
// brow lines, marks (sweat / veins) are the sheet's own accent shapes. No freehand shapes are invented here.
//   drawHead(ctx, 'wojak'|'npc', pose, opts)   pose: HeadPose (pure function of data), opts: placement.
import { CharKind, Element, ElementJSON, ElLayer, getElement, hasElement, registerElement } from './lib';

// ------------------------------------------------------------------ public types
export type ExprName =
  | 'neutral' | 'smirk' | 'angry' | 'shock' | 'worried' | 'sad'      // the sheet's own heads
  | 'closed' | 'laugh' | 'cry' | 'wink' | 'cold' | 'deadpan' | 'smug' | 'terror' | 'disgust' | 'relieved' | 'happy' | 'talk';
export type MouthKind = 'closed' | 'o' | 'scream' | 'gritted' | 'smirk' | 'flat' | 'smile' | 'frown' | 'laugh' | 'talk';
export interface HeadPose {
  expr?: ExprName;
  /** -1 (faces screen left, 3/4) .. 0 (front) .. +1 (3/4 facing right). |turn| > 1.5 = seen from behind */
  turn?: number;
  tilt?: number;        // radians, + = clockwise on screen, about the neck
  lookX?: number;       // -1..1 gaze left/right (eye pieces slide inside the traced eye)
  lookY?: number;       // -1 up .. 1 down
  lid?: number;         // 0 open .. 1 closed, both eyes (blink ramp, droopy lids)
  lidL?: number;        // per-eye override (wink): screen-left eye
  lidR?: number;
  talk?: number;        // 0..1 mouth openness while speaking (0 = the head's own mouth)
  mouthW?: number;      // width factor of the talk mouth 0.6..1.5 (oh / ah / ee)
  mouth?: MouthKind;    // explicit mouth (overrides the expression's mouth); with talk it is the shape that opens
  smile?: number;       // -1 frown .. 1 smile: bends the traced flat mouth line
  brow?: number;        // brow + forehead-line lift, char units (+ up)
  browL?: [number, number]; // [lift, tilt rad (+ inner end down)] per brow (screen left / right)
  browR?: [number, number];
  sweat?: number;       // 0 none, 0<p<1 drops falling with that phase, >=1 steady drops as on the sheet
  veins?: number;       // 0..1 anger veins on the forehead (sheet's own)
  mirror?: boolean;     // face screen-left (equivalent to turn < 0)
  view?: 'auto' | 'front' | '34' | 'back';
}


// ------------------------------------------------------------------ path helpers (the traced paths are absolute M/C/L/Z)
interface Pt { x: number; y: number }
export function mapPath(d: string, f: (x: number, y: number) => [number, number]): string {
  // rewrite every coordinate pair through f (controls too: smooth, exact for affine f, good for gentle warps)
  return d.replace(/(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g, (_m, a, b) => { const [x, y] = f(parseFloat(a), parseFloat(b)); return `${+x.toFixed(2)} ${+y.toFixed(2)}`; });
}
function boxOf(d: string) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const re = /(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g; let m: RegExpExecArray | null;
  while ((m = re.exec(d))) { const x = +m[1], y = +m[2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1 };
}

// ------------------------------------------------------------------ pieces and rigs
export interface Piece { li: number; layer: ElLayer; d: string; path: Path2D; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; area: number; tag: string }
interface EyeRig { side: 'L' | 'R'; blob: Piece; holes: Piece[]; islands: Map<Piece, Piece[]>; children: Piece[]; box: Piece['x0'][] }
interface Rig {
  id: string; el: Element; kind: CharKind;
  s: number;                 // frame scale (NPC expression heads are drawn at 2.09x the turnaround head: s = normScale)
  nx: number; ny: number;    // the neck point in element coordinates (placed at opts.x, opts.y)
  cutY: number | null;       // expression heads that include shoulders are cut here (element coords)
  pieces: Piece[];
  eyes: EyeRig[];
  mouth: Piece[];
  brows: { L: Piece[]; R: Piece[] };
  handled: Set<Piece>;
  mouthAnchor: Pt | null;
  eyeMidX: number;
}
const RIGS = new Map<string, Rig>();
const PATHS = new Map<string, Path2D[]>();

function splitPieces(el: Element): Piece[] {
  const out: Piece[] = [];
  el.layers.forEach((layer, li) => {
    const subs = layer.d.split(/(?=M)/).filter((s) => s.trim().length > 3);
    for (const d of subs) {
      const b = boxOf(d);
      out.push({ li, layer, d, path: new Path2D(d), x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, area: (b.x1 - b.x0) * (b.y1 - b.y0), tag: (layer as any).part ?? layer.name ?? layer.role });
    }
  });
  return out;
}
const inside = (a: Piece, b: Piece, pad = 0.5) => a !== b && a.x0 >= b.x0 - pad && a.x1 <= b.x1 + pad && a.y0 >= b.y0 - pad && a.y1 <= b.y1 + pad;

function neckOf(kind: CharKind, el: Element): { s: number; nx: number; ny: number; cutY: number | null } {
  const a = el.anchors.neck;
  const ns = (el as any).normScale as number | undefined;
  if (!ns) return { s: 1, nx: a ? a[0] : el.origin[0], ny: a ? a[1] : el.origin[1], cutY: null };
  // NPC expression heads: literal sheet scale, origin = nose bridge, with shoulders; the neck point follows from the 3/4 turnaround head
  const h34 = getElement(kind, 'head_34');
  const nose = el.anchors.nose ?? el.origin;
  const dx = h34 ? (h34.anchors.neck[0] - h34.anchors.nose[0]) / ns : -96;
  const dy = h34 ? (h34.anchors.neck[1] - h34.anchors.nose[1]) / ns : 261;
  return { s: ns, nx: nose[0] + dx, ny: nose[1] + dy, cutY: nose[1] + dy };
}

function buildRig(kind: CharKind, id: string): Rig | null {
  const el = getElement(kind, id);
  if (!el) return null;
  const fr = neckOf(kind, el);
  const pieces = splitPieces(el);
  const inkPieces = pieces.filter((p) => p.layer.role === 'ink');
  const outline = inkPieces.reduce((a, b) => (b.area > a.area ? b : a), inkPieces[0]);
  const A = el.anchors;
  const eL = A.eyeL, eR = A.eyeR;
  const eyeMidX = eL && eR ? (eL[0] + eR[0]) / 2 : el.origin[0];
  const rig: Rig = { id, el, kind, s: fr.s, nx: fr.nx, ny: fr.ny, cutY: fr.cutY, pieces, eyes: [], mouth: [], brows: { L: [], R: [] }, handled: new Set(), mouthAnchor: A.mouth ? [A.mouth[0], A.mouth[1]] as any : null, eyeMidX };
  rig.mouthAnchor = A.mouth ? { x: A.mouth[0], y: A.mouth[1] } : null;
  const tagged = inkPieces.some((p) => p.layer && (p.layer as any).part);
  // ---- eyes: the ink piece that holds the eye anchor (smallest such), its nested pieces are the whites / pupils
  const eyeSpan = eL && eR ? Math.abs(eR[0] - eL[0]) : 80;
  for (const [side, a] of [['L', eL], ['R', eR]] as const) {
    if (!a) continue;
    let cand = inkPieces.filter((p) => p !== outline && (!tagged || p.tag === 'eyes') && a[0] >= p.x0 - 6 && a[0] <= p.x1 + 6 && a[1] >= p.y0 - 6 && a[1] <= p.y1 + 6 && p.area < eyeSpan * eyeSpan * 0.35);
    if (!cand.length) continue;
    const blob = cand.reduce((m, p) => (p.area > m.area ? p : m), cand[0]);
    const kids = pieces.filter((p) => inside(p, blob, 0.5) && p.layer.role === 'ink');
    const holes = kids.filter((k) => !kids.some((o) => inside(k, o)));
    const islands = new Map<Piece, Piece[]>();
    for (const h of holes) islands.set(h, kids.filter((k) => k !== h && inside(k, h, 0.5)));
    rig.eyes.push({ side, blob, holes, islands, children: kids, box: [blob.x0, blob.y0, blob.x1, blob.y1] });
  }
  // eye-ring accents (a white sclera accent layer under an ink eye): tied to the eye for hiding while it is rebuilt
  // ---- mouth: seeds near the mouth anchor, plus everything nested in them
  if (A.mouth) {
    const mx = A.mouth[0], my = A.mouth[1];
    let seeds = inkPieces.filter((p) => p !== outline && (tagged ? p.tag === 'mouth' : Math.abs(p.cx - mx) < 45 && Math.abs(p.cy - my) < 15 && p.x1 - p.x0 < 110));
    const group = new Set<Piece>(seeds);
    for (const s of seeds) for (const p of pieces) if (inside(p, s, 1)) group.add(p);
    rig.mouth = [...group];
  }
  // ---- brows: ink lines above the eye tops (forehead wrinkles included); NPC: tagged brows / wrinkles
  const eyeTop = Math.min(...(rig.eyes.length ? rig.eyes.map((e) => e.blob.y0) : [el.origin[1] * 0.5]));
  for (const p of inkPieces) {
    if (p === outline) continue;
    const isBrow = tagged ? p.tag === 'brows' || p.tag === 'wrinkles' : p.cy < eyeTop - 6 && p.y1 < eyeTop - 2 && p.x1 - p.x0 > 8;
    if (!isBrow) continue;
    (p.cx < eyeMidX ? rig.brows.L : rig.brows.R).push(p);
  }
  return rig;
}
export function getRig(kind: CharKind, id: string): Rig | null {
  const k = kind + ':' + id;
  if (RIGS.has(k)) return RIGS.get(k)!;
  const r = buildRig(kind, id);
  if (r) RIGS.set(k, r);
  return r;
}
export function resetHeadRigs() { RIGS.clear(); PATHS.clear(); MOUTHS.clear(); MARKS.clear(); }

// ------------------------------------------------------------------ mouth shapes (cut from the traced expression heads), in the head's normalised space, relative to the mouth anchor
interface MouthShape { pieces: { layer: ElLayer; d: string; path: Path2D }[]; cx: number; cy: number; w: number; h: number }
const MOUTHS = new Map<string, Record<string, MouthShape>>();
const SHAPE_SRC: Record<CharKind, Record<string, string>> = {
  wojak: { o: 'exp_shock', scream: 'exp_angry', gritted: 'exp_worried', smirk: 'exp_smirk', flat: 'exp_sad' },
  npc: { o: 'exp_shock', flat: 'exp_angry', smirk: 'exp_smirk' },
};
function shapeFromRig(r: Rig): MouthShape | null {
  if (!r.mouth.length || !r.mouthAnchor) return null;
  const ax = r.mouthAnchor.x, ay = r.mouthAnchor.y;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const out: MouthShape['pieces'] = [];
  const byLayer = new Map<number, string[]>();
  for (const p of r.mouth) {
    const d = mapPath(p.d, (x, y) => [(x - ax) * r.s, (y - ay) * r.s]);
    if (!byLayer.has(p.li)) byLayer.set(p.li, []);
    byLayer.get(p.li)!.push(d);
    x0 = Math.min(x0, (p.x0 - ax) * r.s); x1 = Math.max(x1, (p.x1 - ax) * r.s); y0 = Math.min(y0, (p.y0 - ay) * r.s); y1 = Math.max(y1, (p.y1 - ay) * r.s);
  }
  // one path per layer so nested sub-paths stay holes (teeth in the cavity, highlights)
  for (const li of [...byLayer.keys()].sort((a, b) => a - b)) { const d = byLayer.get(li)!.join(''); out.push({ layer: r.el.layers[li], d, path: new Path2D(d) }); }
  return { pieces: out, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}
export function mouthShapes(kind: CharKind): Record<string, MouthShape> {
  if (MOUTHS.has(kind)) return MOUTHS.get(kind)!;
  const res: Record<string, MouthShape> = {};
  for (const [name, src] of Object.entries(SHAPE_SRC[kind])) {
    const r = getRig(kind, src); if (!r) continue;
    const s = shapeFromRig(r); if (s) res[name] = s;
  }
  // the head's own neutral mouth line = 'closed'
  const h34 = getRig(kind, 'head_34');
  if (h34) { const s = shapeFromRig(h34); if (s) res.closed = s; }
  if (!res.flat && res.closed) res.flat = res.closed;
  if (Object.keys(res).length) MOUTHS.set(kind, res);
  return res;
}
function bendShape(sh: MouthShape, k: number): MouthShape {
  // smile / frown: bend the traced flat line (centre down, ends up for a smile)
  const hw = Math.max(sh.w / 2, 1);
  const pieces = sh.pieces.map((p) => { const d = mapPath(p.d, (x, y) => { const u = (x - sh.cx) / hw; return [x, y + k * 11 * (1 - u * u) - k * 5]; }); return { layer: p.layer, d, path: new Path2D(d) }; });
  return { ...sh, pieces };
}
function warpShape(sh: MouthShape, sx: number, sy: number, lift = 0): MouthShape {
  const pieces = sh.pieces.map((p) => { const d = mapPath(p.d, (x, y) => [sh.cx + (x - sh.cx) * sx, sh.cy + (y - sh.cy) * sy + lift]); return { layer: p.layer, d, path: new Path2D(d) }; });
  return { ...sh, pieces, w: sh.w * sx, h: sh.h * sy };
}
/** the mouth shape for (kind, mouth name, openness) */
export function resolveMouth(kind: CharKind, m: MouthKind | undefined, talk: number, mouthW: number, smile: number): MouthShape | null {
  const lib = mouthShapes(kind);
  if (!Object.keys(lib).length) return null;
  const open = Math.max(0, Math.min(1, talk));
  if (m === 'talk' || (!m && open > 0.04)) {
    const base = lib.o ?? lib.closed;
    // openness 0..1: a flat slit -> the full traced 'o'
    const sh = warpShape(base, mouthW * (0.85 + 0.35 * open), 0.22 + 0.78 * open);
    return sh;
  }
  const name = m ?? 'closed';
  let sh = lib[name === 'smile' || name === 'frown' ? 'flat' : name] ?? lib.closed;
  if (!sh) return null;
  if (name === 'smile') sh = bendShape(sh, 1);
  else if (name === 'frown') sh = bendShape(sh, -1);
  else if (name === 'laugh') sh = warpShape(lib.o ?? lib.scream ?? sh, 1.9, 0.8);
  if (smile && name !== 'smile' && name !== 'frown' && (name === 'closed' || name === 'flat')) sh = bendShape(sh, smile);
  if (open > 0.04 && (name === 'scream' || name === 'laugh' || name === 'gritted' || name === 'o')) sh = warpShape(sh, mouthW, 0.4 + 0.6 * open);
  return sh;
}

// ------------------------------------------------------------------ marks cut from the sheet heads (sweat drops, anger veins)
interface Drop { pieces: Piece[]; cx: number; cy: number; h: number }
const MARKS = new Map<string, { drops: Drop[]; veins: Piece[]; src: Rig | null }>();
function marks(kind: CharKind) {
  if (MARKS.has(kind)) return MARKS.get(kind)!;
  const out = { drops: [] as Drop[], veins: [] as Piece[], src: null as Rig | null };
  if (kind === 'wojak') {
    const w = getRig(kind, 'exp_worried');
    if (w) {
      out.src = w;
      const acc = w.pieces.filter((p) => p.layer.role === 'accent');
      const cl: Piece[][] = [];
      for (const p of acc) {
        const hit = cl.filter((c) => c.some((q) => !(p.x1 < q.x0 - 2 || p.x0 > q.x1 + 2 || p.y1 < q.y0 - 2 || p.y0 > q.y1 + 2)));
        if (hit.length) { const m = hit[0]; m.push(p); for (const o of hit.slice(1)) { m.push(...o); cl.splice(cl.indexOf(o), 1); } } else cl.push([p]);
      }
      out.drops = cl.map((c) => { const x0 = Math.min(...c.map((p) => p.x0)), x1 = Math.max(...c.map((p) => p.x1)), y0 = Math.min(...c.map((p) => p.y0)), y1 = Math.max(...c.map((p) => p.y1)); return { pieces: c, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, h: y1 - y0 }; })
        .filter((d) => d.h > 14 && d.cy < 125).sort((a, b) => a.cx - b.cx);
    }
    const a = getRig(kind, 'exp_angry');
    if (a) {
      // the three small cross-strokes at the left temple
      out.veins = a.pieces.filter((p) => p.layer.role === 'ink' && p.x0 > 84 && p.x1 < 122 && p.y0 > 58 && p.y1 < 106 && p.area < 900);
    }
  }
  MARKS.set(kind, out);
  return out;
}

// ------------------------------------------------------------------ front-facing expressions
// The sheets only draw the expressions in 3/4. A front view with an expression is composed from traced parts only: the front head's
// outline / neck lines / nose, plus the expression head's eyes, brows, wrinkles, bags, mouth and accents re-mapped (x squeezed to the front
// eye span, aligned on the eye line). The result is registered as a normal element ("front_<expr>") so the rig treats it like any head.
const FRONT_CACHE = new Set<string>();
export function frontExprId(kind: CharKind, exprEl: string): string | null {
  const id = 'front_' + exprEl;
  if (FRONT_CACHE.has(kind + id)) return getElement(kind, id) ? id : null;
  FRONT_CACHE.add(kind + id);
  const F = getRig(kind, 'head_front'), E = getRig(kind, exprEl);
  if (!F || !E || !F.el.anchors.eyeL || !E.el.anchors.eyeL) return null;
  const fA = F.el.anchors, eA = E.el.anchors;
  const fMid = (fA.eyeL[0] + fA.eyeR[0]) / 2, eMid = (eA.eyeL[0] + eA.eyeR[0]) / 2;
  const fSpan = fA.eyeR[0] - fA.eyeL[0], eSpan = (eA.eyeR[0] - eA.eyeL[0]) * E.s;
  const kx = fSpan / eSpan * E.s; // element-units of E -> front units, x
  const fY = (fA.eyeL[1] + fA.eyeR[1]) / 2, eY = (eA.eyeL[1] + eA.eyeR[1]) / 2;
  const mapx = (x: number) => fMid + (x - eMid) * kx, mapy = (y: number) => fY + (y - eY) * E.s;
  const tagged = F.pieces.some((p) => (p.layer as any).part);
  const outlineF = F.pieces.filter((p) => p.layer.role === 'ink').reduce((a, b) => (b.area > a.area ? b : a));
  const outlineE = E.pieces.filter((p) => p.layer.role === 'ink').reduce((a, b) => (b.area > a.area ? b : a));
  const span = fSpan, noseF = fA.nose ?? [fMid, fY + 60], mouthF = fA.mouth ?? [fMid, fY + 90];
  const faceZoneF = (p: Piece) => p.cx > fMid - span * 0.8 && p.cx < fMid + span * 0.8 && p.cy > fY - 75 && p.cy < mouthF[1] + 26;
  const noseZoneF = (p: Piece) => tagged ? p.tag === 'nose' : Math.abs(p.cx - noseF[0]) < 34 && p.cy > fY + 14 && p.cy < noseF[1] + 8;
  const keepF = (p: Piece) => p === outlineF || (p.layer.role === 'ink' && (!faceZoneF(p) || noseZoneF(p)));
  const noseE = eA.nose ?? [eMid, eY + 60];
  const faceZoneE = (p: Piece) => { const x = mapx(p.cx), y = mapy(p.cy); return x > fMid - span * 0.95 && x < fMid + span * 0.95 && y > fY - 80 && y < mouthF[1] + 30; };
  const noseZoneE = (p: Piece) => tagged ? p.tag === 'nose' || p.tag === 'marks' && false : !E.mouth.includes(p) && p.cx > noseE[0] - 42 && p.cx < noseE[0] + 26 && p.cy > eY + 20 && p.cy < noseE[1] + 12 && p.y1 - p.y0 < 70 && p.cy < (eA.mouth ? eA.mouth[1] - 4 : 1e9);
  const layers: ElLayer[] = [];
  const skinF = F.el.layers.find((l) => l.role === 'skin')!;
  layers.push({ ...skinF });
  // accents from the expression head (bloodshot, sweat, bags tint), mapped
  const accPieces = E.pieces.filter((p) => p.layer.role === 'accent' && faceZoneE(p));
  for (const li of new Set(accPieces.map((p) => p.li))) {
    const L = E.el.layers[li];
    const d = accPieces.filter((p) => p.li === li).map((p) => mapPath(p.d, (x, y) => [mapx(x), mapy(y)])).join('');
    layers.push({ ...L, d });
  }
  const inkL = F.el.layers.find((l) => l.role === 'ink')!;
  let dInk = F.pieces.filter((p) => p.layer.role === 'ink' && keepF(p)).map((p) => p.d).join('');
  dInk += E.pieces.filter((p) => p.layer.role === 'ink' && p !== outlineE && !(p.layer as any).part?.match(/^(outline)$/) && faceZoneE(p) && !noseZoneE(p)).map((p) => mapPath(p.d, (x, y) => [mapx(x), mapy(y)])).join('');
  layers.push({ ...inkL, d: dInk });
  const anchors: Record<string, [number, number]> = { ...fA };
  if (eA.mouth) anchors.mouth = [mapx(eA.mouth[0]), mapy(eA.mouth[1])];
  // keep the front's own mouth x (centre) for talk shapes
  anchors.mouth = [fMid, anchors.mouth ? anchors.mouth[1] : mouthF[1]];
  registerElement(kind, { id, w: F.el.w, h: F.el.h, origin: F.el.origin, anchors, layers } as ElementJSON);
  return id;
}

// ------------------------------------------------------------------ expression table: every adapter ExprName resolves to a traced base head + parameters
type Base = 'neutral' | 'smirk' | 'angry' | 'shock' | 'worried' | 'sad';
interface ExprDef { base: Base; lid?: number; lidL?: number; lidR?: number; arc?: boolean; mouth?: MouthKind; sweat?: number; tear?: number; brow?: number; browL?: [number, number]; browR?: [number, number] }
const EXPRS: Record<string, ExprDef> = {
  neutral: { base: 'neutral' }, talk: { base: 'neutral' }, stare: { base: 'neutral' },
  smirk: { base: 'smirk' }, smug: { base: 'smirk', lid: 0.25 },
  angry: { base: 'angry' }, shock: { base: 'shock' }, terror: { base: 'shock', sweat: 1, browL: [5, 0], browR: [5, 0] },
  worried: { base: 'worried' }, sad: { base: 'sad' }, tired: { base: 'sad', lid: 0.45 },
  blink: { base: 'neutral', lid: 1 }, closed: { base: 'neutral', lid: 1 }, sleep: { base: 'neutral', lid: 1 },
  cold: { base: 'neutral', lid: 0.4 }, deadpan: { base: 'neutral', lid: 0.4 },
  laugh: { base: 'neutral', lid: 1, arc: true, mouth: 'laugh', brow: 3 }, happy: { base: 'neutral', mouth: 'smile' }, relieved: { base: 'neutral', lid: 0.85, arc: true, mouth: 'smile', brow: 2 },
  cry: { base: 'sad', tear: 1, mouth: 'frown' }, wink: { base: 'neutral', lidL: 1, mouth: 'smile' },
  disgust: { base: 'neutral', mouth: 'gritted', lid: 0.3, browL: [-3, 0.3], browR: [-3, 0.3] },
  dizzy: { base: 'shock' }, love: { base: 'smirk' }, // no traced art: nearest
};
const BASE_EL: Record<Base, string> = { neutral: '', smirk: 'exp_smirk', angry: 'exp_angry', shock: 'exp_shock', worried: 'exp_worried', sad: 'exp_sad' };
const OWN_SHAPE: Partial<Record<Base, MouthKind>> = { angry: 'scream', worried: 'gritted', shock: 'o' };
export function hasExpr(_kind: CharKind, name: string): boolean { return name in EXPRS && name !== 'dizzy' && name !== 'love'; }

// ------------------------------------------------------------------ normalised look = what drawing needs
interface Look {
  view: 'front' | '34' | 'back'; flip: boolean; base: Base; expr: string;
  tilt: number; sq: number; gx: number; gy: number; eyeScale: number; lidL: number; lidR: number; arc: boolean;
  mouth?: MouthKind | 'hide'; talk: number; mouthW: number; smile: number;
  brow: number; browL?: [number, number]; browR?: [number, number];
  sweat: number; veins: number; tear: number; blush: number;
}
/** adapter HeadState (see ADAPTER_INTERFACES.md) */
export interface HeadState {
  expr: string; view: 'front' | '34' | 'back'; facing: 1 | -1; tilt: number; squash: number; gazeX: number; gazeY: number; lid: number; eyeScale: number;
  mouth: string; talk: number; mouthW: number; browLift: number; browL: [number, number]; browR: [number, number];
  sweat?: number; veins: boolean; stubble: boolean; tear: number; blush: number;
}
export interface HeadAnchors {
  neck: [number, number]; headTop: [number, number]; chin: [number, number]; eyeL: [number, number]; eyeR: [number, number]; nose: [number, number]; mouth: [number, number];
  hatSeat: { x: number; y: number; rot: number; w: number }; skullW: number;
}
const MOUTH_MAP: Record<string, MouthKind | 'hide' | undefined> = { none: undefined, hide: 'hide', o: 'o', scream: 'scream', gritted: 'gritted', smirk: 'smirk', flat: 'flat', smile: 'smile', grin: 'gritted', frown: 'frown', laugh: 'laugh', wobble: 'talk', tongue: 'scream' };

function toLook(kind: CharKind, st: HeadState | HeadPose): Look {
  const isState = (st as HeadState).facing !== undefined;
  let expr: string, view: Look['view'], flip: boolean;
  const L: Look = { view: 'front', flip: false, base: 'neutral', expr: 'neutral', tilt: 0, sq: 0, gx: 0, gy: 0, eyeScale: 1, lidL: 0, lidR: 0, arc: false, talk: 0, mouthW: 1, smile: 0, brow: 0, sweat: 0, veins: 0, tear: 0, blush: 0 };
  let lid = 0, lidL: number | undefined, lidR: number | undefined;
  if (isState) {
    const h = st as HeadState;
    expr = h.expr; view = h.view; flip = h.facing < 0;
    L.tilt = h.tilt; L.sq = h.squash; L.gx = h.gazeX; L.gy = h.gazeY; lid = h.lid; L.eyeScale = h.eyeScale || 1;
    L.mouth = MOUTH_MAP[h.mouth]; L.talk = h.talk > 0.02 ? h.talk : 0; L.mouthW = h.mouthW || 1;
    L.brow = h.browLift; L.browL = h.browL && (h.browL[0] || h.browL[1]) ? h.browL : undefined; L.browR = h.browR && (h.browR[0] || h.browR[1]) ? h.browR : undefined;
    L.sweat = h.sweat ?? 0; L.veins = h.veins ? 1 : 0; L.tear = h.tear; L.blush = h.blush;
  } else {
    const p = st as HeadPose;
    expr = p.expr ?? 'neutral';
    let turn = p.turn ?? 0; if (p.mirror && turn === 0) turn = -1;
    const a = Math.abs(turn); flip = turn < 0;
    view = p.view && p.view !== 'auto' ? p.view : a > 1.5 ? 'back' : a < 0.5 && hasElement(kind, 'head_front') ? 'front' : '34';
    L.tilt = p.tilt ?? 0; L.gx = p.lookX ?? 0; L.gy = p.lookY ?? 0; lid = p.lid ?? 0; lidL = p.lidL; lidR = p.lidR;
    L.mouth = p.mouth; L.talk = p.talk ?? 0; L.mouthW = p.mouthW ?? 1; L.smile = p.smile ?? 0;
    L.brow = p.brow ?? 0; L.browL = p.browL; L.browR = p.browR; L.sweat = p.sweat ?? 0; L.veins = p.veins ?? 0;
  }
  const def = EXPRS[expr] ?? EXPRS.neutral;
  L.expr = expr; L.base = def.base; L.view = view; L.flip = flip; L.arc = !!def.arc;
  const dl = def.lid ?? 0;
  L.lidL = Math.max(lidL ?? lid, def.lidL ?? dl); L.lidR = Math.max(lidR ?? lid, def.lidR ?? dl);
  if (L.mouth === undefined && def.mouth) L.mouth = def.mouth;
  if (def.sweat && !L.sweat) L.sweat = def.sweat;
  if (def.tear && !L.tear) L.tear = def.tear;
  if (def.brow) L.brow += def.brow;
  if (def.browL && !L.browL) L.browL = def.browL;
  if (def.browR && !L.browR) L.browR = def.browR;
  if (L.talk > 0.02 && !L.mouth) L.mouth = OWN_SHAPE[def.base] ?? 'talk';
  else if (L.talk > 0.02 && L.mouth === 'smile') L.mouth = 'talk';
  return L;
}

function headElement(kind: CharKind, L: Look): { id: string; sx: number } {
  if (L.view === 'back') return { id: 'head_back', sx: 1 };
  const bel = BASE_EL[L.base];
  if (bel && hasElement(kind, bel)) {
    if (L.view === 'front' && hasElement(kind, 'head_front')) { const f = frontExprId(kind, bel); if (f) return { id: f, sx: 1 }; }
    return { id: bel, sx: L.view === 'front' ? 0.93 : 1 };
  }
  if (L.view === 'front' && hasElement(kind, 'head_front')) return { id: 'head_front', sx: 1 };
  return { id: 'head_34', sx: 1 };
}

// ------------------------------------------------------------------ anchors (head-local frame: origin = neck, y down is +, after facing / squash / tilt)
function skullPts(rig: Rig): { x0: number; x1: number; at: (y: number, band?: number) => [number, number] } {
  const outline = rig.pieces.filter((p) => p.layer.role === 'ink').reduce((a, b) => (b.area > a.area ? b : a));
  const pts: [number, number][] = []; const re = /(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g; let m: RegExpExecArray | null;
  while ((m = re.exec(outline.d))) pts.push([+m[1], +m[2]]);
  const at = (y: number, band = 10): [number, number] => { let a = 1e9, b = -1e9; for (const [x, py] of pts) if (Math.abs(py - y) <= band) { a = Math.min(a, x); b = Math.max(b, x); } return a > b ? [rig.el.origin[0] - 90, rig.el.origin[0] + 90] : [a, b]; };
  return { x0: outline.x0, x1: outline.x1, at };
}
const SKULL = new Map<string, ReturnType<typeof skullPts>>();
export function anchorsFor(kind: CharKind, rig: Rig, L: Look, sx: number): HeadAnchors {
  const A = rig.el.anchors;
  const fl = L.flip ? -1 : 1, sqx = 1 + 0.5 * L.sq, sqy = 1 - 0.5 * L.sq;
  const cs = Math.cos(L.tilt), sn = Math.sin(L.tilt);
  const T = (ex: number, ey: number): [number, number] => { const px = (ex - rig.nx) * rig.s * sx * sqx * fl, py = (ey - rig.ny) * rig.s * sqy; return [px * cs - py * sn, px * sn + py * cs]; };
  const k = kind + rig.id; let sk = SKULL.get(k); if (!sk) { sk = skullPts(rig); SKULL.set(k, sk); }
  const top = A.headTop ?? [rig.el.origin[0], 14];
  const eyeY = A.eyeL ? (A.eyeL[1] + (A.eyeR?.[1] ?? A.eyeL[1])) / 2 : top[1] + (rig.ny - top[1]) * 0.5;
  const seatY = top[1] + (eyeY - top[1]) * 0.55;
  const [sa, sb] = sk.at(seatY, 12); const [ea, eb] = sk.at(eyeY, 10);
  const mid = T((sa + sb) / 2, seatY);
  const fb = (n: string, d: [number, number]) => T(...((A[n] as [number, number]) ?? d));
  return {
    neck: [0, 0], headTop: T(top[0], top[1]), chin: fb('chin', [rig.el.origin[0], rig.ny - 15]),
    eyeL: fb(L.flip ? 'eyeR' : 'eyeL', [rig.nx - 40, eyeY]), eyeR: fb(L.flip ? 'eyeL' : 'eyeR', [rig.nx + 40, eyeY]),
    nose: fb('nose', [rig.nx, eyeY + 55]), mouth: fb('mouth', [rig.nx, eyeY + 90]),
    hatSeat: { x: mid[0], y: mid[1], rot: L.tilt, w: (sb - sa) * rig.s * sx * sqx },
    skullW: ((eb - ea) / 2) * rig.s * sx * sqx,
  };
}

// ------------------------------------------------------------------ draw
const PAL = { wojakSkin: '#ffffff', npcSkin: '#a8a8a8' };
export interface HeadOpts { x?: number; y?: number; scale?: number; skin?: string; ink?: string }

/** Adapter signature: ctx origin = the neck anchor, st = HeadState. Legacy signature: (ctx, kind, HeadPose, {x, y, scale}) draws with the neck at x,y.
 *  Returns the anchors (head-local, origin = neck). */
export function drawHead(c: CanvasRenderingContext2D, kind: CharKind, st: HeadState | HeadPose = {}, opts?: HeadOpts): HeadAnchors {
  const L = toLook(kind, st);
  const he = headElement(kind, L);
  const rig = getRig(kind, he.id) ?? getRig(kind, 'head_34');
  if (!rig) return { neck: [0, 0], headTop: [0, -250], chin: [0, -15], eyeL: [-40, -140], eyeR: [40, -140], nose: [0, -80], mouth: [0, -50], hatSeat: { x: 0, y: -190, rot: 0, w: 180 }, skullW: 90 };
  c.save();
  if (opts && (opts.x !== undefined || opts.y !== undefined || opts.scale !== undefined)) { c.translate(opts.x ?? 512, opts.y ?? 400); c.scale(opts.scale ?? 1, opts.scale ?? 1); }
  c.rotate(L.tilt);
  c.scale((L.flip ? -1 : 1) * he.sx * (1 + 0.5 * L.sq), 1 - 0.5 * L.sq);
  c.scale(rig.s, rig.s);
  c.translate(-rig.nx, -rig.ny);
  paintHead(c, kind, rig, L, opts);
  c.restore();
  return anchorsFor(kind, rig, L, he.sx);
}
export function headAnchors(kind: CharKind, st: HeadState | HeadPose): HeadAnchors {
  const L = toLook(kind, st); const he = headElement(kind, L);
  const rig = getRig(kind, he.id) ?? getRig(kind, 'head_34');
  return rig ? anchorsFor(kind, rig, L, he.sx) : drawHeadless();
}
function drawHeadless(): HeadAnchors { return { neck: [0, 0], headTop: [0, -250], chin: [0, -15], eyeL: [-40, -140], eyeR: [40, -140], nose: [0, -80], mouth: [0, -50], hatSeat: { x: 0, y: -190, rot: 0, w: 180 }, skullW: 90 }; }

function paintHead(c: CanvasRenderingContext2D, kind: CharKind, rig: Rig, L: Look, opts?: HeadOpts) {
  const skinCol = opts?.skin ?? rig.el.layers.find((l) => l.role === 'skin')?.color ?? (kind === 'npc' ? PAL.npcSkin : PAL.wojakSkin);
  const inkCol = opts?.ink;
  if (rig.cutY !== null) { c.beginPath(); c.rect(-1e4, -1e4, 2e4, 1e4 + rig.cutY); c.clip(); }
  const own = OWN_SHAPE[L.base];
  const wantMouth = rig.mouth.length > 0 && !!rig.mouthAnchor && (L.mouth !== undefined || L.smile !== 0);
  const wantEyes = rig.eyes.length > 0 && (L.gx !== 0 || L.gy !== 0 || L.lidL > 0.001 || L.lidR > 0.001 || L.eyeScale !== 1);
  const skip = new Set<Piece>();
  if (wantMouth) for (const p of rig.mouth) skip.add(p);
  if (wantEyes) for (const e of rig.eyes) { skip.add(e.blob); for (const k of e.children) skip.add(k); }
  const browShift = new Map<Piece, [number, number, number]>();
  const hasBrow = L.brow || L.browL || L.browR;
  if (hasBrow) for (const side of ['L', 'R'] as const) {
    // screen-left brow of the SHOWN art: facing flips the art, so the pose's L/R follow the screen
    const spec = (side === 'L') !== L.flip ? L.browL : L.browR;
    const lift = L.brow + (spec ? spec[0] : 0), tilt = spec ? spec[1] : 0;
    for (const p of rig.brows[side]) { browShift.set(p, [0, -lift, (side === 'L' ? 1 : -1) * tilt]); skip.add(p); }
  }
  const key = rig.kind + rig.id + '|' + (wantMouth ? 'm' : '') + (wantEyes ? 'e' : '') + (browShift.size ? 'b' : '');
  let paths = skip.size ? PATHS.get(key) : undefined;
  if (skip.size && !paths) { paths = rig.el.layers.map((_, li) => new Path2D(rig.pieces.filter((p) => p.li === li && !skip.has(p)).map((p) => p.d).join(''))); PATHS.set(key, paths); }
  for (let li = 0; li < rig.el.layers.length; li++) {
    const Ly = rig.el.layers[li];
    c.fillStyle = Ly.role === 'skin' ? skinCol : Ly.role === 'ink' && inkCol ? inkCol : Ly.color;
    c.globalAlpha = (Ly as any).opacity ?? 1;
    c.fill(paths ? paths[li] : rig.el.paths[li], 'evenodd');
    c.globalAlpha = 1;
  }
  c.fillStyle = inkCol ?? rig.el.layers.find((l) => l.role === 'ink')?.color ?? '#111';
  for (const [p, [dx, dy, rot]] of browShift) { c.save(); c.translate(p.cx + dx, p.cy + dy); c.rotate(rot); c.translate(-p.cx, -p.cy); c.fill(p.path, 'evenodd'); c.restore(); }
  if (wantEyes) for (const e of rig.eyes) { const sideL = (e.side === 'L') !== L.flip; drawEye(c, e, sideL ? L.lidL : L.lidR, L.gx * (L.flip ? -1 : 1), L.gy, skinCol, inkCol, L.arc, L.eyeScale); }
  if (wantMouth && rig.mouthAnchor && L.mouth !== 'hide') {
    const sh = resolveMouth(kind, L.mouth, L.talk, L.mouthW, L.smile);
    if (sh) {
      c.save(); c.translate(rig.mouthAnchor.x, rig.mouthAnchor.y); c.scale(1 / rig.s, 1 / rig.s);
      for (const p of sh.pieces) { c.fillStyle = p.layer.role === 'skin' ? skinCol : p.layer.role === 'ink' && inkCol ? inkCol : p.layer.color; c.fill(p.path, 'evenodd'); }
      c.restore();
    }
  }
  void own;
  // marks (traced sheet shapes), blush
  drawMarks(c, rig, L);
}

function drawEye(c: CanvasRenderingContext2D, e: EyeRig, lid: number, gx: number, gy: number, skin: string, ink: string | undefined, arc: boolean, scale: number) {
  const b = e.blob; const w = b.x1 - b.x0, h = b.y1 - b.y0;
  c.save();
  const col = ink ?? b.layer.color;
  if (scale !== 1) { c.translate(b.cx, b.cy); c.scale(scale, scale); c.translate(-b.cx, -b.cy); }
  const sy = 1 - 0.9 * Math.min(1, lid);
  const pivotY = b.y1 - h * 0.15;
  c.translate(0, pivotY); c.scale(1, sy); c.translate(0, -pivotY);
  c.fillStyle = col;
  if (arc && lid > 0.5) { // happy closed eye: the traced eye bent into an arch
    const d = mapPath(b.d, (x, y) => [x, y - Math.sin(((x - b.x0) / w) * Math.PI) * h * 0.45 / Math.max(sy, 0.1)]);
    c.fill(new Path2D(d), 'evenodd'); c.restore(); return;
  }
  const kx = Math.min(w * 0.25, 9), ky = Math.min(h * 0.25, 5);
  if (!e.holes.length) { c.translate(gx * kx, gy * ky); c.fill(b.path, 'evenodd'); c.restore(); return; }
  c.fill(b.path, 'evenodd');
  c.save(); c.clip(b.path);
  for (const hole of e.holes) {
    const kids = e.islands.get(hole) ?? [];
    c.save();
    if (kids.length) { c.fillStyle = skin; c.fill(hole.path, 'evenodd'); c.clip(hole.path); c.fillStyle = col; c.translate(gx * kx, gy * ky); for (const k of kids) c.fill(k.path, 'evenodd'); }
    else { c.translate(-gx * kx * 0.9, -gy * ky * 0.9); c.fillStyle = hole.layer.role === 'ink' ? skin : hole.layer.color; c.fill(hole.path, 'evenodd'); }
    c.restore();
  }
  c.restore(); c.restore();
}

function drawMarks(c: CanvasRenderingContext2D, rig: Rig, L: Look) {
  const m = marks('wojak'); // the sheet's blue drops / temple veins, used for both characters (same style)
  const A = rig.el.anchors;
  if (L.sweat > 0 && L.base !== 'worried' && m.drops.length) {
    const n = m.drops.length, steady = L.sweat >= 1;
    m.drops.forEach((d, i) => {
      const ph = steady ? 0.3 : ((((L.sweat + i / n) % 1) + 1) % 1);
      c.save(); c.globalAlpha = steady ? 1 : Math.sin(ph * Math.PI); c.translate(0, steady ? 0 : ph * 26);
      for (const p of d.pieces) { c.fillStyle = p.layer.color; c.fill(p.path, 'evenodd'); }
      c.restore();
    });
  }
  if (L.veins > 0 && L.base !== 'angry' && m.veins.length) { c.fillStyle = '#111'; c.globalAlpha = Math.min(1, L.veins); for (const p of m.veins) c.fill(p.path, 'evenodd'); c.globalAlpha = 1; }
  if (L.tear > 0 && m.drops.length && A.eyeL && A.eyeR) {
    const small = [...m.drops].sort((a, b) => a.h - b.h)[0];
    const ph = L.tear >= 1 ? 0.5 : L.tear;
    for (const a of [A.eyeL, A.eyeR]) {
      for (let k = 0; k < 2; k++) {
        const q = (ph + k * 0.5) % 1; c.save(); c.globalAlpha = Math.sin(q * Math.PI);
        c.translate(a[0] + (k ? 5 : -3), a[1] + 14 + q * 55); c.scale(1.0, 1.4); c.translate(-small.cx, -small.cy);
        for (const p of small.pieces) { c.fillStyle = p.layer.color; c.fill(p.path, 'evenodd'); }
        c.restore();
      }
    }
  }
  if (L.blush > 0 && A.eyeL && A.eyeR) {
    c.save(); c.globalAlpha = 0.5 * Math.min(1, L.blush); c.fillStyle = '#f0a8a8';
    for (const a of [A.eyeL, A.eyeR]) { c.beginPath(); c.ellipse(a[0], a[1] + 32, 20, 11, 0, 0, 7); c.fill(); }
    c.restore();
  }
}

export { registerElement, registerLibrary, loadLibrary } from './lib';
