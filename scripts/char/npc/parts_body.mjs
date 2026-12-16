// Body-attached garments and medals. Attach points (all canonical NPC-front sheet px):
//   torso  : frame 'body' (origin = figure axis x, head-top y; neck (0,124), shoulders (+-58,142), waist ~y 224, crotch 271)
//   armU   : upper arm local frame, origin = shoulder joint, +y down the bone (elbow at y=56)
//   armF   : forearm local frame, origin = elbow, wrist at y=48
//   leg    : leg local frame, origin = hip joint, ankle at y=98
//   skirt  : torso frame, drawn over the legs but under the torso/arms (hems, robes, kilts)
//   over   : torso frame, drawn last (belts, sashes, epaulettes, collars, medals)
import { shape, line, dot, ell, arc, sym, poly, W_INK, W_FINE, INK } from './dsl.mjs';
export const E = {};
const add = (cat, id, name, parts, meta = {}) => (E[id] = { id, cat, name, parts, meta });

const tube = (w0, w1, len, o = {}) => [[-w0, -3 + (o.top ?? 0), 0], [0, -7 + (o.top ?? 0)], [w0, -3 + (o.top ?? 0), 0], [(w0 + w1) / 2 + 1, len * 0.5], [w1, len], [-w1, len], [-(w0 + w1) / 2 - 1, len * 0.5]];
const armTube = (fill, o = {}) => shape([tube(o.w0 ?? 15, o.w1 ?? 13, 58)], { fill, ink: W_INK });
const foreTube = (fill, o = {}) => shape([[[-(o.w0 ?? 13), -2, 1], [o.w0 ?? 13, -2, 1], [o.w1 ?? 12, 48, 1], [-(o.w1 ?? 12), 48, 1]]], { fill, ink: W_INK });
const cuff = (y, h, fill, w = 12.5, ink = 1.8) => shape([[[-w, y, 1], [w, y, 1], [w, y + h, 1], [-w, y + h, 1]]], { fill, ink });
const btn = (x, y, fill = '$trim', r = 2.3) => shape([ell(x, y, r, r, 8)], { fill, ink: 1.1, front: true });

const torsoPoly = (hem, flare = 0, shoulderY = 138) => [[-17, 124, 1], [-52, shoulderY, 1], [-50, 152], [-49, 200], [-49 - flare, hem, 1], [49 + flare, hem, 1], [49, 200], [50, 152], [52, shoulderY, 1], [17, 124, 1], [0, 131]];

/** a buttoned coat; every garment of that family is a configuration of this */
function coat(id, name, o) {
  const hem = o.hem ?? 244;
  const torso = [shape([torsoPoly(hem, o.flare ?? 2)], { fill: '$cloth', ink: W_INK })];
  if (o.vest) torso.push(shape([[[-12, 124, 1], [0, 128], [12, 124, 1], [14, 170], [10, 224], [-10, 224], [-14, 170]]], { fill: o.vest, ink: 1.6, front: true }));
  if (o.shirt) torso.push(shape([[[-9, 124, 1], [0, 129], [9, 124, 1], [0, 176]]], { fill: '$white', ink: 1.5, front: true }));
  if (o.lapels) torso.push(shape([[[-17, 124, 1], [-12, 128], [-30, 168], [-22, 196], [-12, 190], [-3, 150]]], { fill: o.lapels, ink: 1.8, front: true }), shape([[[17, 124, 1], [12, 128], [30, 168], [22, 196], [12, 190], [3, 150]]], { fill: o.lapels, ink: 1.8, front: true }));
  if (o.centerLine) torso.push(line([[0, o.shirt ? 176 : 131], [0, hem - 4]], 1.6, { front: true }));
  if (o.pinstripe) for (let x = -42; x <= 42; x += 7) torso.push(line([[x, 150], [x * 1.02, hem - 12]], 0.8, { front: true, alpha: 0.5 }));
  if (o.buttons === 'double') for (const y of [152, 170, 188, 206, 224]) torso.push(btn(-14, y), btn(14, y));
  if (o.buttons === 'single') for (const y of [176, 196, 216]) torso.push(btn(0, y, o.btnFill));
  if (o.pocket) torso.push(line([[24, 200], [40, 198]], 1.3, { front: true }), line([[-40, 198], [-24, 200]], 1.3, { front: true }));
  const over = [];
  if (o.collar) over.push(shape([[[-19, 114, 1], [19, 114, 1], [22, 128, 1], [0, 134], [-22, 128, 1]]], { fill: o.collar, ink: W_INK }), line([[-17, 119], [0, 123], [17, 119]], 1.3, { front: true }));
  if (o.epaulets) for (const s of [-1, 1]) over.push(shape([[[s * 30, 136, 1], [s * 62, 140, 1], [s * 64, 150, 1], [s * 32, 148, 1]]], { fill: o.epaulets, ink: 1.9 }), ...[0, 1, 2, 3, 4].map((i) => line([[s * (60 + i * 0.2), 151], [s * (61 + i * 0.7), 158 + (i % 2) * 2]], 1.1)));
  if (o.sash) over.push(shape([[[-49, 214, 1], [49, 214, 1], [49, 228, 1], [-49, 228, 1]]], { fill: o.sash, ink: 1.8 }), ...(o.buckle ? [shape([[[-7, 212, 1], [7, 212, 1], [7, 230, 1], [-7, 230, 1]]], { fill: '$trim', ink: 1.8, front: true })] : []));
  if (o.tie) over.push(shape([[[0, 126], [-11, 120], [-11, 132], [0, 128], [11, 132], [11, 120]]], { fill: o.tie, ink: 1.5, front: true }), shape([ell(0, 126, 3, 3, 6)], { fill: o.tie, ink: 1.2, front: true }), ...(o.polka ? [-7, 7].map((x) => dot(x, 126, 0.9, { fill: '$white' })) : []));
  if (o.chain) over.push(line([[-8, 178], [0, 184], [8, 178], [14, 190]], 1.0, { front: true }));
  const armU = [armTube('$cloth')];
  const armF = [foreTube('$cloth')];
  if (o.cuffFill) armF.push(cuff(36, 12, o.cuffFill));
  if (o.braid) for (const y of [24, 31, 38]) armF.push(shape([[[-12.5, y, 1], [12.5, y, 1], [12.5, y + 3.2, 1], [-12.5, y + 3.2, 1]]], { fill: '$trim', ink: 1.1 }));
  const legs = o.trousers ? [shape([[[-23, -6, 1], [23, -6, 1], [20, 100, 1], [-20, 100, 1]]], { fill: o.trousers, ink: W_INK }), ...(o.stripe ? [shape([[[19, -4, 1], [22, -4, 1], [19.5, 100, 1], [17.5, 100, 1]]], { fill: o.stripe, ink: 0 })] : []), ...(o.boots ? [shape([[[-20, 58, 1], [20, 58, 1], [19, 104, 1], [-19, 104, 1]]], { fill: '$leather', ink: W_INK })] : [])] : [];
  const skirt = o.skirt ? [shape([o.skirt], { fill: '$cloth', ink: W_INK }), line([[0, 240], [0, o.skirt[4]?.[1] ?? 290]], 1.4, { front: true }), ...(o.skirtLines ?? [])] : [];
  add('garment', id, name, { torso, armU, armF, over, ...(legs.length ? { leg: legs } : {}), ...(skirt.length ? { skirt } : {}) }, { palette: o.palette });
}
coat('coat_military', 'Military coat with epaulettes (Napoleonic / general)', { collar: '$cloth2', lapels: '$cloth2', buttons: 'double', epaulets: '$trim', sash: '$sash', cuffFill: '$cloth2', trousers: '$white', hem: 252, flare: 3, shirt: false, palette: { $cloth: '#2c3e63', $cloth2: '#a8222a', $white: '#efece4' } });
coat('coat_frock', 'Black frock coat with white shirt and bow tie (Victorian)', { vest: '$cloth3', shirt: true, lapels: '$cloth', buttons: 'single', tie: '$cloth', hem: 262, flare: 6, trousers: '$cloth', cuffFill: '$white', skirt: [[-50, 236], [50, 236], [56, 282], [30, 296], [0, 288], [-30, 296], [-56, 282]], palette: { $cloth: '#1d1d22', $cloth3: '#e6e3da' } });
coat('coat_suit', 'Three-piece suit, waistcoat and polka-dot bow tie (WWII statesman)', { vest: '$cloth2', shirt: true, lapels: '$cloth', buttons: 'single', tie: '$cloth2', polka: true, chain: true, pinstripe: true, hem: 254, trousers: '$cloth', cuffFill: '$white', palette: { $cloth: '#2a2d36', $cloth2: '#3a4a6a' } });
coat('coat_admiral', 'Naval admiral coat: gold sleeve braid, epaulettes, buttons', { collar: '$cloth', lapels: '$cloth2', buttons: 'double', epaulets: '$trim', braid: true, trousers: '$cloth', stripe: '$trim', hem: 254, flare: 3, shirt: true, tie: '$white', palette: { $cloth: '#16264a', $cloth2: '#1f3466' } });
coat('coat_greatcoat', 'Long greatcoat, red collar tabs, boots (Soviet / marshal)', { collar: '$cloth2', buttons: 'double', epaulets: '$trim', sash: '$leather', buckle: true, centerLine: true, trousers: '$cloth', boots: true, hem: 262, flare: 4, cuffFill: '$cloth2', skirt: [[-50, 240], [50, 240], [58, 300], [30, 312], [0, 302], [-30, 312], [-58, 300]], palette: { $cloth: '#6a6f4e', $cloth2: '#a8222a', $leather: '#2e2418' } });

// ---------- toga (Caesar) ----------
add('garment', 'toga', 'Roman toga (white wrap with purple border)', {
  torso: [shape([[[-17, 124, 1], [-52, 138, 1], [-34, 152], [30, 232], [49, 238, 1], [49, 200], [10, 140], [17, 124, 1]]], { fill: '$cloth', ink: W_INK }),
    shape([[[-38, 146, 1], [-52, 138, 1], [-34, 152, 1]]], { fill: '$trim', ink: 0 }),
    shape([[[-52, 138, 1], [-34, 152], [30, 232], [38, 232], [-28, 148], [-48, 134, 1]]], { fill: '$trim', ink: 1.6 })],
  skirt: [shape([[[-50, 222, 1], [50, 222, 1], [56, 290], [30, 304], [0, 294], [-30, 304], [-56, 290]]], { fill: '$cloth', ink: W_INK }),
    shape([[[-56, 290, 1], [-30, 304], [0, 294], [30, 304], [56, 290, 1], [56, 296], [30, 310], [0, 300], [-30, 310], [-56, 296]]], { fill: '$trim', ink: 1.4 }),
    ...[-34, -18, 0, 18, 34].map((x) => line([[x, 232], [x * 1.1, 292]], 1.1, { front: true }))],
  over: [line([[-34, 152], [-10, 186], [20, 214]], 1.2, { front: true }), line([[-26, 150], [0, 182], [28, 210]], 1.1, { front: true })],
  armU: [], armF: [],
}, { palette: { $cloth: '#f1eee6', $trim: '#7a2a8c' } });

// ---------- kimono / hakama (samurai) ----------
add('garment', 'kimono', 'Kimono with kataginu shoulders, obi and hakama', {
  torso: [shape([torsoPoly(246, 1)], { fill: '$cloth', ink: W_INK }),
    shape([[[-17, 124, 1], [-8, 124], [14, 222], [4, 226], [-16, 150]]], { fill: '$cloth3', ink: 1.6, front: true }),
    shape([[[17, 124, 1], [8, 124], [-10, 226], [4, 226], [20, 150]]], { fill: '$cloth3', ink: 1.6, front: true })],
  over: [shape([[[-49, 214, 1], [49, 214, 1], [49, 234, 1], [-49, 234, 1]]], { fill: '$trim', ink: W_INK }), line([[-49, 224], [49, 224]], 1.0, { alpha: 0.6 }),
    shape([[[-10, 130, 1], [-70, 136, 1], [-76, 168], [-60, 176], [-40, 150], [-22, 140]]], { fill: '$cloth2', ink: W_INK }),
    shape([[[10, 130, 1], [70, 136, 1], [76, 168], [60, 176], [40, 150], [22, 140]]], { fill: '$cloth2', ink: W_INK }),
    shape([ell(0, 160, 4.5, 4.5, 8)], { fill: '$white', ink: 1.3, front: true })],
  armU: [shape([[[-17, -5, 1], [17, -5, 1], [24, 30], [24, 58], [-24, 58], [-24, 30]]], { fill: '$cloth', ink: W_INK })],
  armF: [shape([[[-22, -2, 1], [22, -2, 1], [26, 28], [24, 60], [-24, 60], [-26, 28]]], { fill: '$cloth', ink: W_INK }), line([[-22, 56], [22, 56]], 1.4)],
  skirt: [shape([[[-48, 228, 1], [48, 228, 1], [60, 322, 1], [-60, 322, 1]]], { fill: '$cloth2', ink: W_INK }), ...[-36, -24, -12, 0, 12, 24, 36].map((x) => line([[x, 240], [x * 1.25, 320]], 1.1)), line([[-46, 240], [46, 240]], 1.4)],
}, { palette: { $cloth: '#3b4f6e', $cloth2: '#232a38', $cloth3: '#e8e4da', $trim: '#8a6a2a' } });

// ---------- Roman armour ----------
add('garment', 'armour_roman', 'Segmented Roman cuirass with leather pteruges', {
  torso: [shape([[[-17, 124, 1], [-52, 138, 1], [-48, 160], [-46, 236, 1], [46, 236, 1], [48, 160], [52, 138, 1], [17, 124, 1], [0, 130]]], { fill: '$metal', ink: W_INK }),
    ...[176, 190, 204, 218].map((y) => line([[-47, y], [0, y + 4], [47, y]], 1.4, { front: true })),
    line([[-24, 148], [-8, 160], [0, 170], [8, 160], [24, 148]], 1.3, { front: true }), line([[0, 134], [0, 172]], 1.2, { front: true })],
  over: [shape([[[-18, 122, 1], [18, 122, 1], [20, 128, 1], [-20, 128, 1]]], { fill: '$cloth', ink: 1.8 }),
    ...[-1, 1].flatMap((s) => [shape([[[s * 34, 134, 1], [s * 66, 140], [s * 70, 158, 1], [s * 40, 160]]], { fill: '$metal', ink: 1.9 }), line([[s * 40, 146], [s * 68, 150]], 1.1)])],
  skirt: [...Array.from({ length: 9 }, (_, i) => { const x = -44 + i * 11; return shape([[[x, 232, 1], [x + 11, 232, 1], [x + 12, 268, 1], [x + 1, 272], [x - 1, 268, 1]]], { fill: '$leather', ink: 1.6 }); })],
  armU: [], armF: [shape([[[-14, 2, 1], [14, 2, 1], [13, 44, 1], [-13, 44, 1]]], { fill: '$leather', ink: 1.8 }), line([[-14, 14], [14, 14]], 1.0), line([[-14, 28], [14, 28]], 1.0)],
}, { palette: { $metal: '#b4b9c2', $leather: '#6a4426', $cloth: '#a8222a' } });

// ---------- pharaoh ----------
add('garment', 'pharaoh', 'Pharaoh: shendyt kilt, usekh collar, arm bands', {
  torso: [],
  over: [shape([[[-34, 126, 1], [34, 126, 1], [44, 150], [36, 174], [0, 184], [-36, 174], [-44, 150]]], { fill: '$trim', ink: W_INK }),
    ...[0, 1, 2].map((i) => shape([arc(0, 128, 28 + i * 7, 22 + i * 11, 0.1, Math.PI - 0.1, 10)], { ink: 1.3 })),
    ...Array.from({ length: 9 }, (_, i) => { const a = 0.25 + i * 0.29; return line([[Math.cos(a) * 30, 128 + Math.sin(a) * 24], [Math.cos(a) * 44, 128 + Math.sin(a) * 42]], 1.0, { front: true }); }),
    shape([[[-48, 214, 1], [48, 214, 1], [48, 228, 1], [-48, 228, 1]]], { fill: '$trim', ink: 1.8 }), shape([[[-6, 213, 1], [6, 213, 1], [6, 229, 1], [-6, 229, 1]]], { fill: '$cloth2', ink: 1.5, front: true })],
  skirt: [shape([[[-47, 226, 1], [47, 226, 1], [56, 292, 1], [-56, 292, 1]]], { fill: '$cloth', ink: W_INK }), ...[-40, -28, -16, -4, 8, 20, 32, 44].map((x) => line([[x, 236], [x * 1.18, 290]], 1.0)), shape([[[-6, 226, 1], [6, 226, 1], [14, 266, 1], [-14, 266, 1]]], { fill: '$cloth2', ink: 1.4, front: true })],
  armU: [shape([[[-15, 16, 1], [15, 16, 1], [15, 25, 1], [-15, 25, 1]]], { fill: '$trim', ink: 1.6 })],
  armF: [shape([[[-12.5, 38, 1], [12.5, 38, 1], [12.5, 47, 1], [-12.5, 47, 1]]], { fill: '$trim', ink: 1.6 })],
}, { palette: { $cloth: '#f3efe4', $trim: '#d4a437', $cloth2: '#2b4f8c' } });

// ---------- steppe robe (khan / dynastic) ----------
add('garment', 'deel', 'Belted steppe robe (deel) with fur collar and cuffs', {
  torso: [shape([torsoPoly(250, 2)], { fill: '$cloth', ink: W_INK }),
    line([[17, 124], [34, 150], [30, 190], [10, 240]], 1.8, { front: true }), btn(28, 150), btn(30, 172), btn(24, 196)],
  over: [shape([[[-20, 112, 1], [20, 112, 1], [32, 130], [0, 142], [-32, 130]]], { fill: '$cloth3', ink: W_INK }), ...[-22, -10, 2, 14, 26].map((x) => line([[x, 118], [x * 1.15, 134]], 1.0)),
    shape([[[-49, 212, 1], [49, 212, 1], [49, 228, 1], [-49, 228, 1]]], { fill: '$sash', ink: W_INK })],
  skirt: [shape([[[-50, 234, 1], [50, 234, 1], [60, 326, 1], [-60, 326, 1]]], { fill: '$cloth', ink: W_INK }), line([[10, 234], [4, 326]], 1.5, { front: true }), line([[-56, 318], [56, 318]], 1.3)],
  armU: [armTube('$cloth')], armF: [foreTube('$cloth'), shape([[[-15, 34, 1], [15, 34, 1], [16, 50, 1], [-16, 50, 1]]], { fill: '$cloth3', ink: W_INK }), ...[-9, -3, 3, 9].map((x) => line([[x, 36], [x, 48]], 0.9))],
}, { palette: { $cloth: '#7a2a2a', $cloth2: '#5e1f1f', $cloth3: '#c9c0ae', $sash: '#2b4f8c' } });

// ---------- medals ----------
const medal = (x, y, c = '$trim', rib = '$red') => [shape([[[x - 3, y - 12, 1], [x + 3, y - 12, 1], [x + 3, y, 1], [x - 3, y, 1]]], { fill: rib, ink: 1.2, front: true }), shape([ell(x, y + 5, 5.5, 5.5, 10)], { fill: c, ink: 1.4, front: true }), shape([ell(x, y + 5, 2.2, 2.2, 6)], { ink: 0.9, front: true })];
add('medal', 'medals_row', 'Row of four medals on the left breast', { over: [...[16, 26, 36, 46].flatMap((x, i) => medal(x, 164 + (i % 2) * 2, i === 1 ? '$metal' : '$trim', ['$red', '$cloth', '$leaf', '$red'][i]))] });
add('medal', 'medal_star', 'Large order star on the chest', { over: [shape([Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 9 : 17; return [32 + Math.cos(a) * r, 172 + Math.sin(a) * r, 1]; })], { fill: '$metal', ink: 1.5, front: true }), shape([ell(32, 172, 6, 6, 10)], { fill: '$red', ink: 1.3, front: true })] });
add('medal', 'sash_diagonal', 'Ceremonial sash across the chest with order star', { over: [shape([[[-30, 130, 1], [-14, 124, 1], [50, 214, 1], [32, 224, 1]]], { fill: '$sash', ink: W_INK }), shape([ell(40, 214, 8, 8, 10)], { fill: '$trim', ink: 1.5, front: true })] });
