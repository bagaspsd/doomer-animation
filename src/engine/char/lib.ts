// Traced-element library: loads the JSON elements of the shared contract (index.json + <id>.json: layers of SVG path data in element
// units) and draws them with Path2D (crisp at any scale). Shared by heads.ts, body.ts, costume.ts ... (pure functions of the data).
export type LayerRole = 'skin' | 'ink' | 'accent' | 'cloth';
export interface ElLayer { role: LayerRole; color: string; d: string; name?: string; tag?: string; opacity?: number }
export interface ElementJSON {
  id: string; w: number; h: number; origin: [number, number];
  anchors: Record<string, [number, number]>;
  layers: ElLayer[];
  [k: string]: unknown;
}
export interface Element extends ElementJSON { paths: Path2D[] }
export type CharKind = 'wojak' | 'npc';

const LIBS: Record<string, Record<string, Element>> = { wojak: {}, npc: {} };
export const UNITS_SCALE = 2.05;

/** register one element (parsed JSON) for a character kind; Path2D objects are built once */
export function registerElement(kind: CharKind, e: ElementJSON): Element {
  const el = e as Element;
  el.paths = e.layers.map((l) => new Path2D(l.d));
  LIBS[kind][e.id] = el;
  return el;
}
export function registerLibrary(kind: CharKind, els: Record<string, ElementJSON> | ElementJSON[]) {
  for (const e of Array.isArray(els) ? els : Object.values(els)) registerElement(kind, e);
}
export function getElement(kind: CharKind, id: string): Element | undefined { return LIBS[kind][id]; }
export function hasElement(kind: CharKind, id: string): boolean { return !!LIBS[kind][id]; }
export function elementIds(kind: CharKind): string[] { return Object.keys(LIBS[kind]); }

/** browser / remotion loader: base = a URL prefix such as staticFile('char/wojak') (index.json + <id>.json under it) */
export async function loadLibrary(kind: CharKind, base: string, fetcher: (u: string) => Promise<any> = (u) => fetch(u).then((r) => r.json())) {
  const idx = await fetcher(`${base}/index.json`);
  const ids = Object.keys(idx.elements);
  await Promise.all(ids.map(async (id) => registerElement(kind, await fetcher(`${base}/${idx.elements[id].file ?? id + '.json'}`))));
}

export interface DrawOpts { skin?: string; ink?: string; only?: (l: ElLayer, i: number) => boolean; alpha?: number; skipRoles?: LayerRole[] }
/** draw an element's layers in order with the element's origin placed at (0,0) of the current transform */
export function drawElement(c: CanvasRenderingContext2D, el: Element, o: DrawOpts = {}) {
  c.save();
  c.translate(-el.origin[0], -el.origin[1]);
  for (let i = 0; i < el.layers.length; i++) {
    const l = el.layers[i];
    if (o.skipRoles && o.skipRoles.includes(l.role)) continue;
    if (o.only && !o.only(l, i)) continue;
    c.globalAlpha = (o.alpha ?? 1) * (l.opacity ?? 1);
    const col = l.role === 'skin' && o.skin ? o.skin : l.role === 'ink' && o.ink ? o.ink : l.color;
    c.fillStyle = col;
    c.fill(el.paths[i], 'evenodd');
  }
  c.restore();
}
/** anchor in element coordinates relative to the origin (what you get after translate(-origin)) */
export function anchor(el: Element, name: string): [number, number] | undefined {
  const a = el.anchors[name];
  return a ? [a[0] - el.origin[0], a[1] - el.origin[1]] : undefined;
}
