// Costume layer system for the traced White Wojak / Gray NPC bodies (round 9, role 5).
//
// A costume is DATA (public/char/costumes/<id>.json): a palette plus a list of vector layers that reference NAMED FIT POINTS of
// the body (neck, shL, elbL, wrL, waistL, hemL, ankL, ...) instead of absolute coordinates. Each character has a fit file
// (public/char/fit/<kind>.fit.json) that places those names on its traced body, per view (front / 34 / back), so one garment
// description dresses the stout NPC and the tall Wojak alike. Sleeves and trouser legs are LIMBS (tapered capsules along a joint
// chain): when the body rig moves an arm, pass the live joint positions in `joints` and the sleeve follows. Hats are fitted to
// the head element that is shown: its traced silhouette is measured (top, band width), so the same hat sits on head_front,
// head_34, head_back and on every exp_* head.
//
// Coordinates: everything is in the element units of the traced JSONs (char units = sheet px x 2.05). The caller positions the
// canvas so that the BODY element's box top-left is the origin before drawBody(), and the HEAD element's box top-left before
// drawHeadwear() (the same convention as drawing a layer list of the element). Mirroring for left-facing is the caller's
// ctx.scale(-1, 1).
//
// Point spec in layers:  "neck" | ["shL", dx, dy] | ["neck|crotch|0.4", dx, dy] (lerp a->b by t).
// "{S}" in a name is the layer's side (L/R), "{O}" the opposite side. Layer fields (all optional unless noted):
//   shape  poly | limb | line | dots | ellipse | stripes | band            (required)
//   part   legs | feet | torso | arms | neck | hat  (draw slot; default torso)      z  explicit sort key
//   views  ["front","34","back"] subset;  sides ["L","R"] expands the layer once per side (id gets the side appended)
//   fill   palette key or #hex ("none" = no fill);  ink  false = no outline;  lw  outline width (default fit.ink)
//   poly:    pts [...], curve "sharp"|"smooth" (Catmull-Rom through the points), open (line, not closed)
//   limb:    chain [pts], body "arm"|"leg" (adds the traced limb width), pad [..] (added per joint), ext (extend past the last joint)
//   line:    pts, color;       dots: from, to, n, r;       ellipse: c, rx, ry, rot
//   stripes: clipTo (layer id), from, to, n, thick, color  (bands perpendicular to from->to, clipped to the layer)
//   band:    limb (layer id incl. side), t (0..1 along the chain), thick, fill   (a cuff stripe across a sleeve)
export type View = 'front' | '34' | 'back';
export type Pt = [number, number];
export type PtSpec = string | [string, number, number];
export type Part = 'leg' | 'foot' | 'torso' | 'neck' | 'upperArm' | 'foreArm' | 'hat';

export interface Layer {
  id?: string;
  shape: 'poly' | 'limb' | 'line' | 'dots' | 'ellipse' | 'stripes' | 'band' | 'dilate';
  part?: Part;
  z?: number;
  views?: View[];
  sides?: ('L' | 'R')[];
  fill?: string;
  ink?: boolean;
  lw?: number;
  color?: string;
  pts?: PtSpec[];
  curve?: 'sharp' | 'smooth';
  open?: boolean;
  chain?: PtSpec[];
  body?: 'upperArm' | 'foreArm' | 'leg' | 'none';
  /** only draw in 'frame' mode (whole-figure static dressing) or in 'part' mode (adapter withPart frames) */
  mode?: 'frame' | 'part';
  /** dilate: grow the traced part silhouette by this much (feet -> shoes) */
  grow?: number;
  pad?: number[];
  /** limb: round the first joint (shoulder cap) */
  cap?: 'start' | 'startNoInk' | 'both';
  /** mirror the L-side description for the R side (x offsets and rotation flip) */
  sym?: boolean;
  ext?: number;
  from?: PtSpec;
  to?: PtSpec;
  n?: number;
  r?: number;
  c?: PtSpec;
  rx?: number;
  ry?: number;
  rot?: number;
  clipTo?: string;
  thick?: number;
  limb?: string;
  t?: number;
}
export interface Costume {
  id: string;
  name?: string;
  desc?: string;
  palette: Record<string, string>;
  /** hat fitting: depth = units below the head top where the hat's band sits (the head silhouette is measured there) */
  hat?: { depth: number; id?: string };
  layers: Layer[];
}
export interface Fit {
  armW: number[];
  legW: number[];
  ink: number;
  views: Record<View, Record<string, Pt>>;
}
export interface ElementJSON {
  id?: string;
  w: number;
  h: number;
  origin: Pt;
  anchors?: Record<string, Pt>;
  layers: { role?: string; part?: string; color: string; d: string }[];
}

// ------------------------------------------------------------------ frames
export interface Frame {
  fit: Fit;
  view: View;
  pts: Record<string, Pt>;
}
/** body frame: the fit points of a view, with live joint positions (elbL, wrL, kneeR, ... in body element units) laid over them */
export function makeFrame(fit: Fit, view: View, joints?: Record<string, Pt>): Frame {
  return { fit, view, pts: { ...fit.views[view], ...(joints ?? {}) } };
}
export interface HeadFrame {
  view: View;
  top: Pt; // the head top point
  bandL: Pt; // left / right silhouette extent at the band row (depth units below the top)
  bandR: Pt;
  cx: number;
  width: number;
  depth: number;
  ink: number;
}
let measureCtx: CanvasRenderingContext2D | null = null;
/** measure a traced head element for hat fitting: silhouette extents at `depth` units below the head top (cached per element) */
export function headFrame(head: ElementJSON, view: View, depth = 60, ink = 5): HeadFrame {
  const key = `__hf${depth}`;
  const cached = (head as unknown as Record<string, HeadFrame>)[key];
  if (cached) return { ...cached, view };
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  const skin = head.layers.find((l) => (l.role ?? l.part) === 'skin') ?? head.layers[0];
  const path = new Path2D(skin.d);
  const topY = head.anchors?.headTop?.[1] ?? 0;
  const y = topY + depth;
  let l = NaN;
  let r = NaN;
  for (let x = 0; x <= head.w; x += 1) {
    if (measureCtx.isPointInPath(path, x, y, 'evenodd')) {
      if (Number.isNaN(l)) l = x;
      r = x;
    }
  }
  if (Number.isNaN(l)) {
    l = head.w * 0.15;
    r = head.w * 0.85;
  }
  const hf: HeadFrame = { view, top: [head.anchors?.headTop?.[0] ?? (l + r) / 2, topY], bandL: [l, y], bandR: [r, y], cx: (l + r) / 2, width: r - l, depth, ink };
  (head as unknown as Record<string, HeadFrame>)[key] = hf;
  return hf;
}

// ------------------------------------------------------------------ point resolution
const opp = (s: string) => (s === 'L' ? 'R' : 'L');
function named(name: string, side: string, pts: Record<string, Pt>): Pt {
  const n = name.replace('{S}', side).replace('{O}', opp(side));
  if (n.includes('|')) {
    const [a, b, t] = n.split('|');
    const pa = named(a, side, pts);
    const pb = named(b, side, pts);
    const k = Number(t);
    return [pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k];
  }
  const p = pts[n];
  if (!p) throw new Error(`costume: unknown fit point "${n}"`);
  return p;
}
function pt(spec: PtSpec, side: string, pts: Record<string, Pt>, flip = 1): Pt {
  if (typeof spec === 'string') return named(spec, side, pts);
  const p = named(spec[0], side, pts);
  return [p[0] + spec[1] * flip, p[1] + spec[2]];
}

// ------------------------------------------------------------------ drawing
export interface DrawOpts {
  /** only these draw slots (default: legs, feet, torso, arms, neck; the hat slot is drawn by drawHeadwear) */
  parts?: Part[];
  /** recolour: palette keys to override */
  palette?: Record<string, string>;
  ink?: string;
}
const Z: Record<Part, number> = { leg: 10, foot: 15, torso: 20, neck: 25, upperArm: 30, foreArm: 31, hat: 100 };
const BODY_PARTS: Part[] = ['leg', 'foot', 'torso', 'neck', 'upperArm', 'foreArm'];

interface Geo {
  path?: Path2D; // union of the layer's pieces (consistently wound) for clipTo
  chain?: Pt[];
  widths?: number[];
}
function colorOf(c: string | undefined, pal: Record<string, string>, dflt = 'none'): string {
  if (!c) return dflt;
  if (c === 'none') return 'none';
  return pal[c] ?? c;
}
function area(p: Pt[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return a / 2;
}
function polyPath(p: Pt[], curve: string, open: boolean): Path2D {
  const path = new Path2D();
  if (p.length < 2) return path;
  if (curve === 'smooth' && p.length > 2) {
    const n = p.length;
    const at = (i: number): Pt => (open ? p[Math.max(0, Math.min(n - 1, i))] : p[((i % n) + n) % n]);
    path.moveTo(p[0][0], p[0][1]);
    const segs = open ? n - 1 : n;
    for (let i = 0; i < segs; i++) {
      const p0 = at(i - 1);
      const p1 = at(i);
      const p2 = at(i + 1);
      const p3 = at(i + 2);
      path.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
    }
  } else {
    path.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) path.lineTo(p[i][0], p[i][1]);
  }
  if (!open) path.closePath();
  return path;
}
/** the pieces of a tapered limb along a chain: one quad per segment and a disc at every joint */
function limbPieces(chain: Pt[], widths: number[], ext: number, cap?: string): { pieces: Path2D[]; union: Path2D; noInk: Path2D[] } {
  const c = chain.map((p) => [...p] as Pt);
  if (ext && c.length >= 2) {
    const a = c[c.length - 2];
    const b = c[c.length - 1];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    c.push([b[0] + ((b[0] - a[0]) / d) * ext, b[1] + ((b[1] - a[1]) / d) * ext]);
    widths = [...widths, widths[widths.length - 1]];
  }
  const pieces: Path2D[] = [];
  const union = new Path2D();
  const add = (pp: Path2D) => {
    pieces.push(pp);
    union.addPath(pp);
  };
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[i];
    const b = c[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d;
    const ny = dx / d;
    const wa = widths[i] / 2;
    const wb = widths[i + 1] / 2;
    const q: Pt[] = [
      [a[0] + nx * wa, a[1] + ny * wa],
      [b[0] + nx * wb, b[1] + ny * wb],
      [b[0] - nx * wb, b[1] - ny * wb],
      [a[0] - nx * wa, a[1] - ny * wa],
    ];
    if (area(q) < 0) q.reverse();
    const pp = new Path2D();
    pp.moveTo(q[0][0], q[0][1]);
    for (let k = 1; k < 4; k++) pp.lineTo(q[k][0], q[k][1]);
    pp.closePath();
    add(pp);
  }
  // discs at the joints (not the free ends: sleeve cuffs and trouser hems stay flat)
  const noInk: Path2D[] = [];
  for (let i = cap ? 0 : 1; i < c.length - 1; i++) {
    const pp = new Path2D();
    pp.arc(c[i][0], c[i][1], widths[i] / 2, 0, Math.PI * 2);
    if (i === 0 && cap === 'startNoInk') {
      noInk.push(pp);
      union.addPath(pp);
    } else add(pp);
  }
  return { pieces, union, noInk };
}
function lerpW(w: number[], t: number): number {
  if (w.length === 1) return w[0];
  const f = t * (w.length - 1);
  const i = Math.min(w.length - 2, Math.floor(f));
  return w[i] + (w[i + 1] - w[i]) * (f - i);
}

/** expand sides, filter by view, sort by slot */
function plan(costume: Costume, view: View, parts: Part[]): { layer: Layer; side: string; id: string }[] {
  const out: { layer: Layer; side: string; id: string; z: number; i: number }[] = [];
  costume.layers.forEach((layer, i) => {
    const part = layer.part ?? 'torso';
    if (!parts.includes(part)) return;
    if (layer.views && !layer.views.includes(view)) return;
    for (const side of layer.sides ?? ['']) {
      out.push({ layer, side, id: layer.id ? layer.id + side : '', z: layer.z ?? Z[part], i });
    }
  });
  out.sort((a, b) => a.z - b.z || a.i - b.i);
  return out;
}

function drawLayers(ctx: CanvasRenderingContext2D, costume: Costume, view: View, pts: Record<string, Pt>, fit: Fit, parts: Part[], o: DrawOpts, inkDefault: number, mode: 'frame' | 'part' = 'frame', silhouette?: Path2D) {
  const pal = { ...costume.palette, ...(o.palette ?? {}) };
  const inkC = o.ink ?? '#111111';
  const geo: Record<string, Geo> = {};
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const { layer: L, side, id } of plan(costume, view, parts)) {
    if (L.mode && L.mode !== mode) continue;
    const lw = L.lw ?? inkDefault;
    const flip = L.sym && side === 'R' ? -1 : 1;
    const P = (s: PtSpec) => pt(s, side, pts, flip);
    const fill = colorOf(L.fill, pal);
    const inkOn = L.ink !== false;
    ctx.save();
    switch (L.shape) {
      case 'poly': {
        const p = (L.pts ?? []).map(P);
        const path = polyPath(p, L.curve ?? 'sharp', !!L.open);
        if (id) geo[id] = { path };
        if (fill !== 'none' && !L.open) {
          ctx.fillStyle = fill;
          ctx.fill(path);
        }
        if (inkOn) {
          ctx.strokeStyle = colorOf(L.color, pal, inkC);
          ctx.lineWidth = lw;
          ctx.stroke(path);
        }
        break;
      }
      case 'dilate': {
        if (!silhouette) break;
        const g = L.grow ?? 8;
        ctx.lineWidth = g * 2 + lw * 2;
        ctx.strokeStyle = inkC;
        ctx.stroke(silhouette);
        ctx.fillStyle = ctx.strokeStyle = fill === 'none' ? '#222' : fill;
        ctx.lineWidth = g * 2;
        ctx.stroke(silhouette);
        ctx.fill(silhouette);
        break;
      }
      case 'line': {
        const p = (L.pts ?? []).map(P);
        ctx.strokeStyle = colorOf(L.color, pal, inkC);
        ctx.lineWidth = lw;
        ctx.stroke(polyPath(p, L.curve ?? 'sharp', true));
        break;
      }
      case 'limb': {
        const chain = (L.chain ?? []).map(P);
        const bw = L.body === 'leg' ? fit.legW : L.body === 'none' ? [0] : L.body === 'foreArm' ? fit.armW.slice(1, 3) : fit.armW.slice(0, 2);
        const pad = L.pad ?? [0];
        const widths = chain.map((_, i) => lerpW(bw, i / Math.max(1, chain.length - 1)) + lerpW(pad, i / Math.max(1, chain.length - 1)));
        const { pieces, union, noInk } = limbPieces(chain, widths, L.ext ?? 0, L.cap);
        if (id) geo[id] = { path: union, chain, widths };
        if (inkOn) {
          ctx.fillStyle = ctx.strokeStyle = colorOf(L.color, pal, inkC);
          ctx.lineWidth = lw * 2;
          for (const pp of pieces) ctx.stroke(pp);
        }
        ctx.fillStyle = fill === 'none' ? 'rgba(0,0,0,0)' : fill;
        for (const pp of [...pieces, ...noInk]) ctx.fill(pp);
        break;
      }
      case 'band': {
        const g = geo[(L.limb ?? '') + (L.limb && /[LR]$/.test(L.limb) ? '' : side)];
        if (!g?.chain || !g.widths) break;
        // position t along the polyline (by length)
        const lens: number[] = [];
        let tot = 0;
        for (let i = 0; i < g.chain.length - 1; i++) {
          const d = Math.hypot(g.chain[i + 1][0] - g.chain[i][0], g.chain[i + 1][1] - g.chain[i][1]);
          lens.push(d);
          tot += d;
        }
        let rem = (L.t ?? 0.5) * tot;
        let i = 0;
        while (i < lens.length - 1 && rem > lens[i]) {
          rem -= lens[i];
          i++;
        }
        const k = Math.min(1, rem / (lens[i] || 1));
        const a = g.chain[i];
        const b = g.chain[i + 1];
        const cx = a[0] + (b[0] - a[0]) * k;
        const cy = a[1] + (b[1] - a[1]) * k;
        const d = lens[i] || 1;
        const ux = (b[0] - a[0]) / d;
        const uy = (b[1] - a[1]) / d;
        const w = (g.widths[i] + (g.widths[i + 1] - g.widths[i]) * k) / 2 + 1;
        const th = (L.thick ?? 10) / 2;
        const q = new Path2D();
        q.moveTo(cx - uy * -w - ux * th, cy + ux * -w - uy * th);
        q.lineTo(cx - uy * w - ux * th, cy + ux * w - uy * th);
        q.lineTo(cx - uy * w + ux * th, cy + ux * w + uy * th);
        q.lineTo(cx - uy * -w + ux * th, cy + ux * -w + uy * th);
        q.closePath();
        ctx.fillStyle = fill === 'none' ? colorOf(L.color, pal, '#d9b23c') : fill;
        ctx.fill(q);
        if (inkOn) {
          ctx.strokeStyle = inkC;
          ctx.lineWidth = L.lw ?? 2.5;
          ctx.stroke(q);
        }
        break;
      }
      case 'dots': {
        const a = P(L.from!);
        const b = P(L.to!);
        const n = L.n ?? 3;
        for (let i = 0; i < n; i++) {
          const k = n === 1 ? 0.5 : i / (n - 1);
          ctx.beginPath();
          ctx.arc(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, L.r ?? 7, 0, Math.PI * 2);
          ctx.fillStyle = fill === 'none' ? '#d9b23c' : fill;
          ctx.fill();
          if (inkOn) {
            ctx.strokeStyle = inkC;
            ctx.lineWidth = L.lw ?? 2.5;
            ctx.stroke();
          }
        }
        break;
      }
      case 'ellipse': {
        const c = P(L.c!);
        ctx.beginPath();
        ctx.ellipse(c[0], c[1], L.rx ?? 10, L.ry ?? L.rx ?? 10, ((L.rot ?? 0) * flip * Math.PI) / 180, 0, Math.PI * 2);
        if (fill !== 'none') {
          ctx.fillStyle = fill;
          ctx.fill();
        }
        if (inkOn) {
          ctx.strokeStyle = inkC;
          ctx.lineWidth = lw;
          ctx.stroke();
        }
        break;
      }
      case 'stripes': {
        const g = geo[(L.clipTo ?? '') + (L.clipTo && /[LR]$/.test(L.clipTo) ? '' : side)];
        if (!g?.path) break;
        ctx.clip(g.path);
        const a = P(L.from!);
        const b = P(L.to!);
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const d = Math.hypot(dx, dy) || 1;
        const px = -dy / d;
        const py = dx / d;
        const n = L.n ?? 6;
        ctx.strokeStyle = colorOf(L.color ?? L.fill, pal, '#fff');
        ctx.lineWidth = L.thick ?? 10;
        ctx.lineCap = 'butt';
        for (let i = 0; i < n; i++) {
          const k = n === 1 ? 0.5 : i / (n - 1);
          const x = a[0] + dx * k;
          const y = a[1] + dy * k;
          ctx.beginPath();
          ctx.moveTo(x - px * 600, y - py * 600);
          ctx.lineTo(x + px * 600, y + py * 600);
          ctx.stroke();
        }
        break;
      }
    }
    ctx.restore();
  }
}

/** draw the body-side layers (legs, feet, torso, arms, neck) of a costume over the traced body. ctx origin = the body element's box top-left. */
export function drawBody(ctx: CanvasRenderingContext2D, costume: Costume, frame: Frame, o: DrawOpts = {}) {
  drawLayers(ctx, costume, frame.view, frame.pts, frame.fit, o.parts ?? BODY_PARTS, o, frame.fit.ink);
}
/** draw the head-side layers (hat). ctx origin = the head element's box top-left (the element is already placed/rotated by the caller). */
export function drawHeadwear(ctx: CanvasRenderingContext2D, costume: Costume, hf: HeadFrame, o: DrawOpts = {}) {
  const pts: Record<string, Pt> = {
    top: hf.top,
    bandL: hf.bandL,
    bandR: hf.bandR,
    cx: [hf.cx, hf.bandL[1]],
    hcx: [hf.cx, hf.top[1]],
  };
  const fit = { armW: [0], legW: [0], ink: hf.ink, views: { front: pts, '34': pts, back: pts } } as Fit;
  drawLayers(ctx, costume, hf.view, pts, fit, ['hat'], o, hf.ink);
}
/** head depth the costume's hat wants */
export const hatDepth = (c: Costume) => c.hat?.depth ?? 60;

// ------------------------------------------------------------------ loading + whole-figure helper
export function parseCostume(json: unknown): Costume {
  const c = json as Costume;
  if (!c || !Array.isArray(c.layers) || !c.palette) throw new Error('costume: bad JSON (palette + layers required)');
  return c;
}
export function drawElement(ctx: CanvasRenderingContext2D, el: ElementJSON, o: { skip?: string[]; only?: string[] } = {}) {
  for (const l of el.layers) {
    const tag = l.part ?? l.role ?? '';
    if (o.skip?.includes(tag)) continue;
    if (o.only && !o.only.includes(tag)) continue;
    ctx.fillStyle = l.color;
    ctx.fill(new Path2D(l.d), 'evenodd');
  }
}
export interface FigureOpts extends DrawOpts {
  joints?: Record<string, Pt>;
  /** also dress the head (hat): default true */
  hat?: boolean;
  /** neck-anchor placement: the figure's neck sits at (x, y) in ctx units */
  at: Pt;
  scale?: number;
  mirror?: boolean;
}
/** Static dressed figure (the bare traced body + costume + head + hat) for contact sheets and for callers that do not use the body rig. */
export function drawDressedFigure(ctx: CanvasRenderingContext2D, body: ElementJSON, head: ElementJSON, fit: Fit, costume: Costume | null, view: View, o: FigureOpts) {
  ctx.save();
  ctx.translate(o.at[0], o.at[1]);
  const s = o.scale ?? 1;
  ctx.scale(o.mirror ? -s : s, s);
  // body
  ctx.save();
  ctx.translate(-body.origin[0], -body.origin[1]);
  drawElement(ctx, body);
  if (costume) drawBody(ctx, costume, makeFrame(fit, view, o.joints), o);
  ctx.restore();
  // head (drawn over the body's neck stub), then the hat
  ctx.save();
  ctx.translate(-head.origin[0], -head.origin[1]);
  drawElement(ctx, head);
  if (costume && o.hat !== false) drawHeadwear(ctx, costume, headFrame(head, view, hatDepth(costume), fit.ink), o);
  ctx.restore();
  ctx.restore();
}

// ================================================================== adapter API (CostumeAPI in char_types.ts)
// drawGarment / drawHat are called by pose_adapter inside body.withPart(...) (ctx already in the part's local frame: origin at the
// part's start joint, +y along the limb toward the next joint; torso/neck: origin = neck anchor, y down) and in head-local frame.
export type Kind = 'wojak' | 'npc';
export type PartName = 'legL' | 'legR' | 'footL' | 'footR' | 'torso' | 'neck' | 'upperArmL' | 'upperArmR' | 'foreArmL' | 'foreArmR' | 'handL' | 'handR';
export interface PartInfo {
  path: Path2D;
  w: number;
  h: number;
  anchors: Record<string, [number, number]>;
  length?: number;
}
export interface HeadAnchorsLike {
  neck: Pt;
  headTop: Pt;
  hatSeat: { x: number; y: number; rot: number; w: number };
}
export interface CostumeDef extends Costume {
  [k: string]: unknown;
}
export interface CostumeRef {
  id?: string;
  inline?: Record<string, unknown>;
  colors?: Record<string, string>;
  hat?: string | null;
}
interface HatDef {
  id: string;
  depth: number;
  palette?: Record<string, string>;
  layers: Layer[];
}
const LIB = { costumes: {} as Record<string, Costume>, hats: {} as Record<string, HatDef>, fits: {} as Record<string, Fit> };
export function registerCostume(c: Costume) {
  LIB.costumes[c.id] = c;
}
export function registerHat(h: HatDef) {
  LIB.hats[h.id] = h;
}
export function registerFit(kind: Kind, f: Fit) {
  LIB.fits[kind] = f;
}
/** fetch the whole library from `base` (default /char): fit/<kind>.fit.json, costumes/index.json (ids) and hats/index.json (ids) */
export async function loadCostumeLibrary(base = '/char') {
  const j = async (u: string) => (await fetch(`${base}/${u}`)).json();
  for (const k of ['wojak', 'npc'] as Kind[]) registerFit(k, await j(`fit/${k}.fit.json`));
  for (const id of (await j('costumes/index.json')) as string[]) registerCostume(await j(`costumes/${id}.json`));
  for (const id of (await j('costumes/hats/index.json')) as string[]) registerHat(await j(`costumes/hats/${id}.json`));
}
export const costumeIds = () => Object.keys(LIB.costumes);
export const hatIds = () => Object.keys(LIB.hats);

function withHat(c: Costume, hatId: string | null | undefined): Costume {
  const wanted = hatId === undefined ? ((c.hat as { id?: string } | undefined)?.id ?? null) : hatId === 'none' ? null : hatId;
  const layers = c.layers.filter((l) => l.part !== 'hat');
  const out: Costume = { ...c, layers, palette: { ...c.palette } };
  const own = c.layers.filter((l) => l.part === 'hat');
  if (wanted && LIB.hats[wanted]) {
    const h = LIB.hats[wanted];
    out.layers = [...layers, ...h.layers];
    out.palette = { ...h.palette, ...c.palette };
    out.hat = { depth: h.depth, id: wanted } as Costume['hat'];
  } else if (wanted === null && hatId === undefined && own.length) {
    out.layers = [...layers, ...own];
  } else if (!wanted) {
    out.hat = undefined;
  }
  return out;
}
/** legacy Stumble spec -> costume: outfit template by `top`, colours from the spec */
export function fromLegacy(sp: Record<string, string | undefined>): Costume {
  if (sp.top === 'none') return { id: 'bare', layers: [], palette: {} } as unknown as Costume; // the bare turnaround body (shorts only)
  const tpl = { suit: 'suit_gray', tee: 'tee', uniform: 'captain', overalls: 'stoker' }[sp.top ?? 'suit'] ?? 'suit_gray';
  const base = LIB.costumes[tpl];
  if (!base) throw new Error(`costume: template "${tpl}" not registered`);
  const pal: Record<string, string> = { ...base.palette };
  const set = (k: string, v?: string) => v && (pal[k] = v);
  set('jacket', sp.topMain);
  set('navy', sp.topMain);
  set('navy2', sp.lapel ?? sp.topShade);
  set('shirt', sp.shirt ?? sp.topMain);
  set('tie', sp.tie);
  set('trousers', sp.pants);
  set('shoe', sp.shoes);
  set('gold', sp.buttons);
  set('top', sp.topMain);
  set('capTop', sp.hatMain);
  set('capBand', sp.hatAlt);
  set('hatMain', sp.hatMain);
  set('hatAlt', sp.hatAlt);
  const hatMap: Record<string, string | null> = { captain: 'captain', tophat: 'tophat', beanie: 'beanie', bowler: 'bowler', cap: 'flatcap', cap2: 'flatcap', fedora: 'fedora', hardhat: 'hardhat', helmet: 'hardhat', crown: 'bowler', none: null };
  return withHat({ ...base, id: `legacy:${sp.top}`, palette: pal }, sp.hat ? (hatMap[sp.hat] ?? null) : null);
}
export function loadCostume(ref: CostumeRef | string | object): CostumeDef {
  let base: Costume;
  let colors: Record<string, string> | undefined;
  let hat: string | null | undefined;
  if (typeof ref === 'string') {
    base = LIB.costumes[ref] ?? (() => { throw new Error(`costume: unknown id "${ref}"`); })();
  } else if ((ref as Costume).layers && (ref as Costume).palette) {
    base = ref as Costume;
  } else if ((ref as Record<string, unknown>).top && (ref as Record<string, unknown>).topMain) {
    base = fromLegacy(ref as Record<string, string>);
  } else {
    const r = ref as CostumeRef;
    colors = r.colors;
    hat = r.hat;
    if (r.inline && (r.inline as unknown as Costume).layers) base = r.inline as unknown as Costume;
    else {
      const id = r.id ?? 'bare';
      base = LIB.costumes[id] ?? (() => { throw new Error(`costume: unknown id "${id}"`); })();
    }
  }
  const c = withHat(base, hat);
  if (colors) c.palette = { ...c.palette, ...colors };
  return c as CostumeDef;
}
export const hasHat = (c: CostumeDef) => c.layers.some((l) => l.part === 'hat');

function partFrame(part: PartName, p: PartInfo, view: View, fit: Fit): { pts: Record<string, Pt>; slot: Part; side: 'L' | 'R' | '' } | null {
  const base = fit.views[view];
  const side = part.endsWith('L') ? 'L' : part.endsWith('R') ? 'R' : '';
  const len = p.length ?? p.h;
  const S = side;
  if (part === 'torso' || part === 'neck') {
    const n = p.anchors?.neck ?? [0, 0];
    const dx = n[0] - base.neck[0];
    const dy = n[1] - base.neck[1];
    const pts: Record<string, Pt> = {};
    for (const k of Object.keys(base)) pts[k] = [base[k][0] + dx, base[k][1] + dy];
    return { pts, slot: part, side: '' };
  }
  if (part.startsWith('upperArm')) {
    const off = (k: string): Pt => [base[k + S][0] - base['sh' + S][0], base[k + S][1] - base['sh' + S][1]];
    return { pts: { ['sh' + S]: [0, 0], ['elb' + S]: [0, len], ['cap' + S]: off('cap'), ['col' + S]: off('col') }, slot: 'upperArm', side: S as 'L' | 'R' };
  }
  if (part.startsWith('foreArm')) return { pts: { ['elb' + S]: [0, 0], ['wr' + S]: [0, len] }, slot: 'foreArm', side: S as 'L' | 'R' };
  if (part.startsWith('leg')) {
    const kr = (base['knee' + S][1] - base['hip' + S][1]) / (base['ank' + S][1] - base['hip' + S][1]);
    return { pts: { ['hip' + S]: [0, 0], ['knee' + S]: [0, len * kr], ['ank' + S]: [0, len] }, slot: 'leg', side: S as 'L' | 'R' };
  }
  if (part.startsWith('foot')) return { pts: {}, slot: 'foot', side: S as 'L' | 'R' };
  return null;
}
/** one garment piece for one traced body part (call inside body.withPart: ctx is in the part frame) */
export function drawGarment(ctx: CanvasRenderingContext2D, cos: CostumeDef, part: PartName, p: PartInfo, view: View, kind: Kind) {
  const fit = LIB.fits[kind];
  if (!fit) throw new Error(`costume: no fit registered for "${kind}" (registerFit / loadCostumeLibrary)`);
  const pf = partFrame(part, p, view, fit);
  if (!pf) return;
  ctx.save();
  // only this side's layers: filter by rewriting `sides`
  const sub: Costume = { ...cos, layers: cos.layers.filter((l) => (l.part ?? 'torso') === pf.slot && (!pf.side || !l.sides || l.sides.includes(pf.side))).map((l) => (pf.side && l.sides ? { ...l, sides: [pf.side] } : l)) };
  drawLayers(ctx, sub, view, pf.pts, fit, [pf.slot], {}, fit.ink, 'part', p.path);
  ctx.restore();
}
/** hat in HEAD-LOCAL frame (origin = neck anchor). The hat applies ha.hatSeat.rot itself; facing -1 mirrors the 3/4 hat. */
export function drawHat(ctx: CanvasRenderingContext2D, cos: CostumeDef, ha: HeadAnchorsLike, view: View, facing: 1 | -1, o: { lift: number; rot: number }) {
  if (!hasHat(cos)) return;
  const seat = ha.hatSeat;
  const depth = hatDepth(cos);
  const topDy = Math.min(-depth * 0.6, ha.headTop[1] - seat.y);
  ctx.save();
  ctx.translate(seat.x, seat.y - o.lift);
  ctx.rotate(seat.rot + o.rot);
  if (view === '34' && facing < 0) ctx.scale(-1, 1);
  const half = seat.w / 2;
  const pts: Record<string, Pt> = { top: [0, topDy], bandL: [-half, 0], bandR: [half, 0], cx: [0, 0], hcx: [0, topDy] };
  const fit = { armW: [0], legW: [0], ink: LIB.fits.wojak?.ink ?? 5, views: { front: pts, '34': pts, back: pts } } as Fit;
  drawLayers(ctx, cos, view, pts, fit, ['hat'], {}, fit.ink);
  ctx.restore();
}
