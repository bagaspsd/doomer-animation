// Build the NPC historical layer library: node scripts/char/npc/build.mjs  ->  public/char/layers/*.json + index.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, SCALE } from './dsl.mjs';
import { E as HEAD } from './parts_head.mjs';
let BODY = {};
try { BODY = (await import('./parts_body.mjs')).E; } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../../../public/char/layers');
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) if (f.endsWith('.json')) fs.unlinkSync(path.join(out, f));
const kindOf = (a) => (a === 'head' || a === 'back' ? 'skull' : a === 'armU' || a === 'armF' || a === 'leg' ? 'limb' : 'body');
const all = { ...HEAD, ...BODY };
const idx = {};
for (const [id, el] of Object.entries(all)) {
  const views = compile(el.parts, kindOf);
  const json = { id, cat: el.cat, name: el.name, units: 'char', attaches: Object.keys(el.parts), views, ...(el.meta ?? {}) };
  fs.writeFileSync(path.join(out, id + '.json'), JSON.stringify(json));
  idx[id] = { cat: el.cat, name: el.name, file: id + '.json' };
}
// canonical frames (anchors of the sheet figure each layer set was authored on, in the frame's own units; origin = frame origin, y down)
// head frames: origin = (head centre x, head top y). front: sheet (393.5,26); 3/4: (677,26); back: (950,26). Values measured on gray_npc_sheet.png.
const R = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.map((n) => Math.round(n * SCALE * 10) / 10)]));
const frames = {
  // anchors measured the way shared_char/npc measures them (headTop, eyeL/R, mouth, chin), expressed in this frame
  front: R({ headTop: [0, 0], chin: [0, 124], eyeL: [-20, 62], eyeR: [20.5, 62], mouth: [0.7, 104] }),
  '34': R({ headTop: [-13.7, 0], chin: [-13.7, 108.3], eyeL: [0, 62], eyeR: [38.5, 62], mouth: [20, 104.9] }),
  back: R({ headTop: [0, 0], chin: [0, 120] }),
  armU: R({ shoulder: [0, 0], elbow: [0, 56] }),
  armF: R({ elbow: [0, 0], wrist: [0, 48] }),
  leg: R({ hip: [0, 0], ankle: [0, 98] }),
  body: R({ neck: [0, 124], shoulderL: [-58, 142], shoulderR: [58, 142], hipL: [-24, 229], hipR: [24, 229], crotch: [0, 271], ankleL: [-20, 330], ankleR: [20, 330] }),
};
const palette = {
  '$hair': '#3a2f28', '$hair2': '#6b5a4b', '$cloth': '#2b3a55', '$cloth2': '#3f5278', '$trim': '#d4a437', '$metal': '#b8bcc4', '$leather': '#5a3a22', '$white': '#f4f1ea', '$red': '#b3262d', '$leaf': '#4d7a3a', '$sash': '#b3262d', '$cloth3': '#d9d6cf', '$skin': '#a9a9a9',
};
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ scale: SCALE, frames, palette, elements: idx }, null, 1));
import { PRESETS } from './presets.mjs';
fs.writeFileSync(path.join(out, 'historical.json'), JSON.stringify({ rule: 'White Wojak is NEVER historical (he is the time-traveller host). Historical figures are Gray NPC with these layers.', presets: PRESETS }, null, 1));
console.log('wrote', Object.keys(idx).length, 'elements to', out);
