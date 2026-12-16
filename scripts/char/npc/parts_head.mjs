// Head-attached layers: beards, moustaches, hair, hats, glasses, scars. Canonical front px (see dsl.mjs).
// Face geometry (sheet px, relative to axis x / head top y): eyes (+-20, 62); nose bar x~+11, y 64..93, foot to x -10 at y 93; mouth line y~104 (x -14..+18);
// jaw narrows to ~34 half-width at y 112-120, chin ~y 122. Skull half-width 46 at y 56.
import { shape, line, dot, ell, arc, sym, mirrorPts, mirrorRev, poly, W_INK, W_FINE, INK } from './dsl.mjs';

const F = (sh) => ((sh.face = true), sh); // face-attached
const faceAll = (arr) => arr.map(F);
const win = (x0 = -19, y0 = 99, x1 = 23, y1 = 117) => [[x0, y0 + 4], [x0 + 5, y0], [x1 - 5, y0], [x1, y0 + 4], [x1, y1 - 4], [x1 - 5, y1], [x0 + 5, y1], [x0, y1 - 4]]; // mouth window (a hole)
const strands = (list, w = 1.3) => list.map((p) => F(line(p, w)));

export const E = {};
const add = (cat, id, name, parts, meta = {}) => (E[id] = { id, cat, name, parts, ...meta });

// ============ BEARDS ============
const beardOuter = [[-39, 56, 1], [-33, 72], [-27, 87], [-17, 94], [0, 96], [17, 94], [27, 87], [33, 72], [39, 56, 1], [44, 66], [42, 88], [38, 106], [35, 120], [30, 134], [19, 145], [0, 150], [-19, 145], [-30, 134], [-35, 120], [-38, 106], [-42, 88], [-44, 66]];
add('beard', 'beard_full', 'Full beard', { head: faceAll([
  shape([beardOuter, { pts: win(), closed: true }], { fill: '$hair', ink: W_INK, rule: 'evenodd' }),
  ...strands([[[-34, 104], [-30, 120], [-26, 134]], [[34, 104], [30, 120], [26, 134]], [[-12, 126], [-10, 138], [-8, 146]], [[12, 126], [10, 138], [8, 146]], [[0, 122], [0, 134], [0, 146]]]),
]) });
const bushyOuter = [[-41, 50, 1], [-36, 70], [-29, 88], [-17, 94], [0, 96], [17, 94], [29, 88], [36, 70], [41, 50, 1], [51, 66], [52, 92], [48, 118], [42, 140], [28, 158], [0, 166], [-28, 158], [-42, 140], [-48, 118], [-52, 92], [-51, 66]];
add('beard', 'beard_bushy', 'Bushy beard (wide, wild)', { head: faceAll([
  shape([bushyOuter, { pts: win(-20, 99, 24, 118), closed: true }], { fill: '$hair', ink: W_INK, rule: 'evenodd' }),
  ...strands([[[-44, 96], [-40, 116], [-34, 140]], [[44, 96], [40, 116], [34, 140]], [[-22, 130], [-20, 146], [-16, 158]], [[22, 130], [20, 146], [16, 158]], [[0, 126], [0, 142], [0, 160]], [[-48, 70], [-47, 86]], [[48, 70], [47, 86]]]),
]) });
add('beard', 'beard_goatee', 'Goatee', { head: faceAll([
  shape([[[-13, 109, 1], [-17, 119], [-15, 134], [-7, 146], [0, 150], [7, 146], [15, 134], [17, 119], [13, 109, 1], [0, 112]]], { fill: '$hair', ink: W_INK }),
  ...strands([[[-6, 118], [-6, 134], [-3, 143]], [[6, 118], [6, 134], [3, 143]], [[0, 116], [0, 140]]]),
]) });
add('beard', 'beard_pointed', 'Pointed Van Dyke', { head: faceAll([
  shape([[[-12, 109, 1], [-15, 121], [-12, 136], [-5, 152], [0, 164, 1], [5, 152], [12, 136], [15, 121], [12, 109, 1], [0, 112]]], { fill: '$hair', ink: W_INK }),
  ...strands([[[0, 116], [0, 150]], [[-6, 120], [-4, 140]], [[6, 120], [4, 140]]]),
]) });
add('beard', 'beard_chinstrap', 'Chin curtain (Lincoln)', { head: faceAll([
  shape([[[-39, 56, 1], [-44, 66], [-42, 88], [-38, 106], [-35, 120], [-30, 134], [-19, 145], [0, 149], [19, 145], [30, 134], [35, 120], [38, 106], [42, 88], [44, 66], [39, 56, 1], [34, 62], [35, 88], [32, 108], [30, 121], [25, 131], [15, 139], [0, 142], [-15, 139], [-25, 131], [-30, 121], [-32, 108], [-35, 88], [-34, 62]]], { fill: '$hair', ink: W_INK }),
  ...strands([[[-40, 80], [-37, 100], [-33, 120]], [[40, 80], [37, 100], [33, 120]], [[-10, 134], [-8, 144]], [[10, 134], [8, 144]]]),
]) });
add('beard', 'beard_muttonchops', 'Mutton chops', { head: faceAll([
  shape([[[-37, 44, 1], [-44, 56], [-46, 78], [-43, 98], [-36, 108], [-31, 98], [-33, 74], [-35, 56]]], { fill: '$hair', ink: W_INK }),
  shape([[[37, 44, 1], [44, 56], [46, 78], [43, 98], [36, 108], [31, 98], [33, 74], [35, 56]]], { fill: '$hair', ink: W_INK }),
  ...strands([[[-40, 62], [-40, 84], [-37, 100]], [[40, 62], [40, 84], [37, 100]]]),
]) });
add('beard', 'beard_pharaoh', 'Ceremonial pharaoh beard (plaited, curved tip)', { head: faceAll([
  shape([[[-9, 120, 1], [-9, 150], [-8, 176], [-4, 192], [5, 198], [11, 190], [9, 176], [9, 150], [9, 120, 1]]], { fill: '$trim', ink: W_INK }),
  ...[132, 144, 156, 168].map((y) => F(line([[-9, y], [9, y]], W_FINE))),
  F(line([[-9, 117], [9, 117]], W_INK)),
]) });
add('beard', 'beard_stubble', 'Five-o-clock stubble', { head: faceAll([
  ...[[-30, 90], [-24, 98], [-34, 100], [-28, 108], [-20, 112], [-30, 118], [-22, 122], [-14, 126], [-6, 128], [0, 124], [6, 128], [14, 126], [22, 122], [20, 112], [28, 108], [30, 118], [34, 100], [24, 98], [30, 90], [-12, 114], [12, 114], [-6, 118], [8, 120], [0, 132]].map(([x, y]) => F(dot(x, y, 1.1))),
]) });

// ============ MOUSTACHES ============ (sit between nose foot y~93 and mouth y~104)
const must = (half, o = {}) => shape([sym(half)], { fill: '$hair', ink: W_INK, ...o });
add('moustache', 'mou_handlebar', 'Handlebar', { head: faceAll([
  must([[0, 95], [10, 93.5], [22, 96], [34, 95], [42, 88], [47, 78, 1], [44, 90], [38, 101], [26, 103], [14, 101], [0, 100]]),
  F(line([[4, 97], [16, 98], [30, 98]], 1.1)), F(line([[-4, 97], [-16, 98], [-30, 98]], 1.1)),
]) });
add('moustache', 'mou_walrus', 'Walrus', { head: faceAll([
  must([[0, 94], [12, 93], [26, 95], [34, 101], [36, 114], [31, 120, 1], [24, 111], [14, 104], [0, 102]]),
  F(line([[8, 98], [22, 102], [30, 112]], 1.1)), F(line([[-8, 98], [-22, 102], [-30, 112]], 1.1)),
]) });
add('moustache', 'mou_pencil', 'Pencil line', { head: faceAll([
  shape([[[-17, 97.5, 1], [-8, 95.5], [0, 95.5], [8, 95.5], [17, 97.5, 1], [8, 99.5], [0, 99.5], [-8, 99.5]]], { fill: '$hair', ink: 1.5 }),
]) });
add('moustache', 'mou_toothbrush', 'Toothbrush', { head: faceAll([
  shape([poly([[-10, 94], [10, 94], [10, 102], [-10, 102]])], { fill: '$hair', ink: W_INK }),
]) });
add('moustache', 'mou_chevron', 'Chevron', { head: faceAll([
  must([[0, 93], [12, 92.5], [24, 94], [30, 100, 1], [22, 103], [10, 101], [0, 100]]),
  F(line([[4, 96], [16, 97]], 1.1)), F(line([[-4, 96], [-16, 97]], 1.1)),
]) });
add('moustache', 'mou_fumanchu', 'Fu Manchu (long drooping)', { head: faceAll([
  shape([[[-4, 94], [-14, 95], [-22, 99], [-26, 112], [-27, 130], [-26, 148], [-24, 168, 1], [-21, 148], [-19, 128], [-18, 112], [-10, 104], [-2, 101]]], { fill: '$hair', ink: W_INK }),
  shape([[[4, 94], [14, 95], [22, 99], [26, 112], [27, 130], [26, 148], [24, 168, 1], [21, 148], [19, 128], [18, 112], [10, 104], [2, 101]]], { fill: '$hair', ink: W_INK }),
]) });
add('moustache', 'mou_imperial', 'Waxed imperial (upswept points)', { head: faceAll([
  must([[0, 95.5], [12, 94.5], [24, 96], [36, 91], [48, 79, 1], [40, 95], [28, 101], [14, 100.5], [0, 100]], { ink: 2 }),
]) });
add('moustache', 'mou_bushy', 'Heavy bushy', { head: faceAll([
  must([[0, 93], [14, 91.5], [28, 94], [36, 102], [36, 114], [30, 121, 1], [22, 113], [12, 106], [0, 105]]),
  ...[[6, 99, 14, 102], [18, 99, 26, 106], [28, 103, 32, 113]].map(([a, b, c, d]) => F(line([[a, b], [c, d]], 1.1))), ...[[-6, 99, -14, 102], [-18, 99, -26, 106], [-28, 103, -32, 113]].map(([a, b, c, d]) => F(line([[a, b], [c, d]], 1.1))),
]) });

// ============ HAIR ============ (head attach: skull. 'back' attach is drawn BEHIND the body/head)
const skullR = [[0, -2], [14, -1], [27, 6], [37, 18], [43, 32], [46, 48], [46, 60]];
const sk = (grow) => [[0, -2 - grow], [14, -1 - grow], [27, 6 - grow * 0.8], [37, 17 - grow * 0.5], [43 + grow * 0.5, 32], [46 + grow * 0.7, 48], [46 + grow * 0.7, 60]];
add('hair', 'hair_baldsides', 'Balding, hair at the sides', { head: [
  shape([[[-43, 34, 1], [-48, 44], [-49, 62], [-46, 78], [-43, 76], [-44, 60], [-43, 46]]], { fill: '$hair', ink: W_INK }),
  shape([[[43, 34, 1], [48, 44], [49, 62], [46, 78], [43, 76], [44, 60], [43, 46]]], { fill: '$hair', ink: W_INK }),
  line([[-30, 18], [-14, 12], [0, 11], [14, 12], [30, 18]], 1.2, { alpha: 0.7 }),
  line([[-26, 24], [-12, 18], [0, 17]], 1.0), line([[12, 19], [24, 23]], 1.0),
] });
const capShape = (hairline, grow = 2.5) => shape([[...sym(sk(grow)).slice(0, 7), ...sym(sk(grow)).slice(7), ...hairline]], { fill: '$hair', ink: W_INK });
const cap = (hl, grow = 2.5) => {
  // outer skull outline from left temple over the top to right temple, then the hairline back
  const half = sk(grow);
  const right = half.slice(0, 7);
  const outer = [...mirrorRev(right.slice(1)), ...right];
  return shape([[...outer, ...hl]], { fill: '$hair', ink: W_INK });
};
add('hair', 'hair_combed', 'Short combed side parting', { head: [
  cap([[44, 55], [38, 40], [30, 27], [14, 19], [-4, 20], [-22, 26], [-34, 38], [-44, 55]]),
  line([[-14, 8], [-18, 18]], 1.4), line([[-22, 6], [-30, 16]], 1.2), line([[8, 3], [4, 16]], 1.2), line([[20, 6], [18, 20]], 1.2),
] });
add('hair', 'hair_forelock', 'Swept forelock with comma curl (Napoleonic)', { head: [
  cap([[44, 55], [40, 40], [32, 30], [16, 27], [4, 33], [-8, 36], [-22, 30], [-33, 38], [-44, 55]]),
  shape([[[-30, 26, 1], [-24, 22], [-10, 24], [2, 32], [-4, 40], [-14, 38], [-12, 31], [-22, 30]]], { fill: '$hair', ink: W_FINE }),
  line([[-12, 6], [-20, 16]], 1.3), line([[6, 2], [-4, 14]], 1.3), line([[22, 8], [12, 18]], 1.3),
] });
const curlPts = (rx, ry, cy, n, amp, a0 = Math.PI, a1 = Math.PI * 2) => {
  const p = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const r = i % 2 === 0 ? 1 + amp : 1 - amp * 0.2;
    p.push([Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
  }
  return p;
};
add('hair', 'hair_curls', 'Wild curly mop (Beethoven / Newton)', { head: [
  shape([[...curlPts(54, 52, 28, 16, 0.12), [50, 46], [52, 60], [47, 76], [43, 66], [43, 50], [36, 30], [22, 20], [4, 18], [-14, 20], [-32, 30], [-43, 50], [-43, 66], [-47, 76], [-52, 60], [-50, 46]]], { fill: '$hair', ink: W_INK }),
  ...[[-30, 4], [-14, -10], [6, -14], [26, -6], [40, 8], [-40, 18], [48, 26]].map(([x, y]) => line(arc(x, y, 6, 5, 0.5, 5, 6), 1.2)),
] });
add('hair', 'hair_wig', 'Powdered wig with side curls (18th c.)', { head: [
  cap([[46, 58], [44, 42], [34, 30], [18, 22], [0, 24], [-18, 22], [-34, 30], [-44, 42], [-46, 58]], 5),
  ...[[-47, 60], [47, 60], [-48, 76], [48, 76]].map(([x, y]) => shape([ell(x, y, 8, 7.5, 10)], { fill: '$hair', ink: W_INK })),
  ...[[-47, 60], [47, 60], [-48, 76], [48, 76]].map(([x, y]) => line(arc(x, y, 4, 3.5, 0, 5.2, 7), 1.1)),
  line([[-30, 8], [-20, 14]], 1.1), line([[0, 3], [0, 12]], 1.1), line([[30, 8], [20, 14]], 1.1),
], back: [shape([[[-30, 50], [-40, 90], [-34, 126], [-16, 136], [0, 128], [16, 136], [34, 126], [40, 90], [30, 50]]], { fill: '$hair', ink: W_INK })] });
add('hair', 'hair_long', 'Long hair past the shoulders', { head: [
  cap([[44, 58], [40, 40], [30, 28], [14, 22], [-6, 22], [-24, 28], [-36, 40], [-44, 58]], 3),
  line([[-10, 8], [-22, 22]], 1.2), line([[12, 6], [22, 22]], 1.2),
  shape([[[43, 56], [50, 80], [52, 120], [48, 160], [40, 168], [42, 130], [41, 90]]], { fill: '$hair', ink: W_INK }),
  shape([[[-43, 56], [-50, 80], [-52, 120], [-48, 160], [-40, 168], [-42, 130], [-41, 90]]], { fill: '$hair', ink: W_INK }),
], back: [shape([[[-46, 40], [-54, 80], [-56, 130], [-50, 172], [-30, 182], [0, 176], [30, 182], [50, 172], [56, 130], [54, 80], [46, 40]]], { fill: '$hair', ink: W_INK })] });
add('hair', 'hair_bun', 'Hair swept back into a bun', { head: [
  cap([[44, 52], [38, 36], [26, 26], [8, 22], [-10, 22], [-26, 26], [-38, 36], [-44, 52]], 2.5),
  shape([ell(0, -18, 16, 14, 10)], { fill: '$hair', ink: W_INK }), line(arc(0, -18, 9, 8, 0.4, 5.6, 8), 1.2),
  line([[-8, 2], [-10, 18]], 1.2), line([[8, 2], [10, 18]], 1.2),
] });
add('hair', 'hair_topknot', 'Shaved pate with a topknot (chonmage)', { head: [
  shape([[[-44, 40, 1], [-49, 54], [-48, 72], [-44, 74], [-44, 58], [-42, 46]]], { fill: '$hair', ink: W_INK }),
  shape([[[44, 40, 1], [49, 54], [48, 72], [44, 74], [44, 58], [42, 46]]], { fill: '$hair', ink: W_INK }),
  shape([[[-6, 3, 1], [8, 2], [24, -12], [36, -22, 1], [34, -28], [20, -26], [4, -16], [-6, -10]]], { fill: '$hair', ink: W_INK }),
  line([[12, -6], [30, -22]], 1.0),
] });
add('hair', 'hair_crew', 'Cropped hair', { head: [
  cap([[44, 50], [38, 32], [26, 22], [8, 18], [-10, 18], [-26, 22], [-38, 32], [-44, 50]], 1.5),
  ...[[-30, 12], [-18, 6], [0, 4], [18, 6], [30, 12], [-36, 24], [36, 24], [-8, 12], [10, 12]].map(([x, y]) => dot(x, y, 1)),
] });
add('hair', 'hair_bowl', 'Bowl cut with fringe', { head: [
  shape([[...mirrorRev(sk(3.5).slice(1, 7)), ...sk(3.5).slice(0, 7), [47, 58], [40, 40], [30, 38], [14, 36], [0, 38], [-14, 36], [-30, 38], [-40, 40], [-47, 58]]], { fill: '$hair', ink: W_INK }),
  line([[-20, 20], [-18, 36]], 1.2), line([[0, 18], [0, 37]], 1.2), line([[20, 20], [18, 36]], 1.2),
] });

// ============ HATS ============ (attach: head -> skull; base of the hat sits on the forehead ~y 16)
const band = (y, h, hw) => poly([[-hw, y], [hw, y], [hw, y + h], [-hw, y + h]]);
add('hat', 'hat_tophat', 'Top hat', { head: [
  shape([ell(0, 16, 64, 10, 16)], { fill: '$cloth', ink: W_INK }),
  shape([[[-40, 15, 1], [-41, -40], [-40, -78, 1], [-30, -82], [30, -82], [40, -78, 1], [41, -40], [40, 15, 1], [20, 24], [0, 26], [-20, 24]]], { fill: '$cloth', ink: W_INK }),
  shape([[[-40.5, 0, 1], [40.5, 0, 1], [40, 15, 1], [20, 24], [0, 26], [-20, 24], [-40, 15, 1]]], { fill: '$cloth2', ink: W_INK }),
  line([[-33, -70], [-33, -20]], 1.2, { alpha: 0.6 }),
] });
add('hat', 'hat_bicorn', 'Bicorn (worn side-on)', { head: [
  shape([[[-82, 24, 1], [-70, 6], [-46, -14], [-22, -30], [0, -34], [22, -30], [46, -14], [70, 6], [82, 24, 1], [62, 30], [30, 22], [0, 20], [-30, 22], [-62, 30]]], { fill: '$cloth', ink: W_INK }),
  line([[-76, 22], [-54, 2], [-26, -22], [0, -27], [26, -22], [54, 2], [76, 22]], 1.7, { }),
  shape([ell(0, 8, 8, 8, 8)], { fill: '$white', ink: 1.6, front: true }), shape([ell(0, 8, 3.5, 3.5, 6)], { fill: '$red', ink: 1, front: true }),
  line([[-62, 28], [-30, 20], [0, 18], [30, 20], [62, 28]], 2, {}),
] });
add('hat', 'hat_tricorn', 'Tricorn', { head: [
  shape([[[-70, 18, 1], [-44, 4], [-18, -4], [0, -26], [18, -4], [44, 4], [70, 18, 1], [52, 30], [0, 22], [-52, 30]]], { fill: '$cloth', ink: W_INK }),
  line([[-62, 20], [-30, 6], [0, -2], [30, 6], [62, 20]], 1.6),
  shape([ell(0, 14, 5, 5, 8)], { fill: '$trim', ink: 1.4, front: true }),
] });
add('hat', 'hat_helmet', 'Steel helmet (WWI/WWII)', { head: [
  shape([[[-54, 26, 1], [-52, 6], [-42, -14], [-22, -26], [0, -29], [22, -26], [42, -14], [52, 6], [54, 26, 1], [30, 21], [0, 19], [-30, 21]]], { fill: '$cloth', ink: W_INK }),
  line([[-50, 18], [0, 14], [50, 18]], 1.4), shape([ell(0, 0, 6, 6, 8)], { fill: '$trim', ink: 1.3, front: true }),
] });
add('hat', 'hat_pickelhaube', 'Spiked Prussian helmet (Pickelhaube)', { head: [
  shape([[[-46, 20, 1], [-45, 2], [-36, -20], [-18, -32], [0, -35], [18, -32], [36, -20], [45, 2], [46, 20, 1], [24, 17], [0, 16], [-24, 17]]], { fill: '$cloth', ink: W_INK }),
  shape([[[-48, 20, 1], [48, 20, 1], [62, 28], [0, 34], [-62, 28]]], { fill: '$cloth', ink: W_INK }), // front visor
  shape([[[-3, -34, 1], [-3, -50], [0, -62, 1], [3, -50], [3, -34, 1]]], { fill: '$trim', ink: W_INK }), shape([ell(0, -35, 8, 3, 8)], { fill: '$trim', ink: W_INK }),
  shape([[[0, -2], [8, 5], [6, 14], [0, 18], [-6, 14], [-8, 5]]], { fill: '$trim', ink: 1.5, front: true }),
] });
add('hat', 'hat_roman', 'Roman centurion helmet with crest', { head: [
  shape([[[-46, 30, 1], [-47, 4], [-36, -16], [-16, -26], [0, -28], [16, -26], [36, -16], [47, 4], [46, 30, 1], [40, 40], [34, 20], [0, 16], [-34, 20], [-40, 40]]], { fill: '$trim', ink: W_INK }),
  shape([[[-30, -22, 1], [-34, -48], [-20, -64], [0, -70], [20, -64], [34, -48], [30, -22, 1], [0, -26]]], { fill: '$red', ink: W_INK }),
  ...[-20, -10, 0, 10, 20].map((x) => line([[x * 1.2, -28], [x, -64 + Math.abs(x) * 0.3]], 1.1)),
  line([[-44, 10], [0, 12], [44, 10]], 1.3),
] });
const crownPts = [[-34, 16, 1], [-38, -14], [-26, -4], [-16, -30, 1], [-8, -8], [0, -36, 1], [8, -8], [16, -30, 1], [26, -4], [38, -14], [34, 16, 1], [0, 20]];
add('hat', 'hat_crown', 'Gold crown', { head: [
  shape([poly(crownPts.map(([x, y]) => [x, y]))], { fill: '$trim', ink: W_INK }),
  line([[-35, 4], [0, 8], [35, 4]], 1.3),
  ...[[-16, -30], [0, -36], [16, -30]].map(([x, y]) => shape([ell(x, y - 3, 3, 3, 6)], { fill: '$red', ink: 1.2, front: true })),
  shape([ell(0, 8, 4, 4, 6)], { fill: '$red', ink: 1.2, front: true }),
] });
add('hat', 'hat_turban', 'Turban', { head: [
  shape([[[-50, 22, 1], [-56, 0], [-48, -26], [-26, -46], [0, -52], [26, -46], [48, -26], [56, 0], [50, 22, 1], [24, 26], [0, 22], [-24, 26]]], { fill: '$cloth', ink: W_INK }),
  line([[-52, 14], [-26, -14], [4, -38]], 1.4), line([[-54, 4], [-30, -24], [-6, -46]], 1.4), line([[-40, 20], [-8, -8], [24, -34]], 1.4), line([[-10, 22], [18, -2], [46, -22]], 1.4), line([[20, 24], [42, 6], [54, -8]], 1.4),
  shape([ell(0, 8, 6, 8, 8)], { fill: '$trim', ink: 1.4, front: true }), line([[0, 0], [2, -16], [8, -30]], 1.4, { front: true }),
] });
add('hat', 'hat_fez', 'Fez with tassel', { head: [
  shape([[[-34, 20, 1], [-30, -4], [-26, -30, 1], [26, -30, 1], [30, -4], [34, 20, 1], [0, 24]]], { fill: '$cloth', ink: W_INK }),
  line([[0, -30], [14, -28], [24, -14], [28, 8]], 1.4), shape([[[24, 8], [32, 8], [34, 34], [22, 34]]], { fill: '$trim', ink: 1.2 }),
  shape([ell(0, -30, 26, 4, 12)], { fill: '$cloth', ink: 1.5 }),
] });
add('hat', 'hat_kepi', 'Kepi (French/US officer cap)', { head: [
  shape([[[-44, 24, 1], [-40, -4], [-30, -24, 1], [26, -26, 1], [40, -4], [44, 24, 1], [0, 28]]], { fill: '$cloth', ink: W_INK }),
  shape([ell(-2, -25, 29, 5, 12)], { fill: '$cloth2', ink: W_INK }),
  shape([[[-46, 22, 1], [46, 22, 1], [58, 30], [0, 36], [-58, 30]]], { fill: '$leather', ink: W_INK }),
  shape([ell(0, 10, 6, 6, 8)], { fill: '$trim', ink: 1.2, front: true }), line([[-44, 14], [44, 14]], 1.3),
] });
add('hat', 'hat_ushanka', 'Fur ushanka with star', { head: [
  shape([[[-48, 40, 1], [-52, 10], [-44, -20], [-24, -34], [0, -38], [24, -34], [44, -20], [52, 10], [48, 40, 1], [42, 62], [34, 62], [32, 20], [0, 14], [-32, 20], [-34, 62], [-42, 62]]], { fill: '$cloth', ink: W_INK }),
  shape([[[-36, 22, 1], [36, 22, 1], [34, 32], [0, 36], [-34, 32]]], { fill: '$cloth2', ink: W_INK }),
  ...[[-40, -10], [-28, -26], [-14, -32], [10, -33], [26, -26], [40, -10], [46, 8], [-46, 8]].map(([x, y]) => line([[x, y], [x * 0.88, y + 8]], 1.1)),
  shape([[[0, 0, 1], [3, 7], [10, 7, 1], [4, 12], [6, 19, 1], [0, 15], [-6, 19, 1], [-4, 12], [-10, 7, 1], [-3, 7]]], { fill: '$red', ink: 1.2, front: true }),
] });
add('hat', 'hat_laurel', 'Laurel wreath', { head: (() => {
  const L = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 10; const a = Math.PI * (0.98 - t * 0.96);
    // leaf pairs along the brow arc from left temple over the forehead to right temple (front view)
    const x = Math.cos(Math.PI - a * 0) * 0; // (unused)
    const px = -44 + t * 88, py = 20 - Math.sin(t * Math.PI) * 14 + 8 * Math.abs(t - 0.5) ** 2 * 2;
    L.push(shape([ell(px, py - 3, 9, 4, 8, 0.4)], { fill: '$leaf', ink: 1.3 }));
    L.push(shape([ell(px, py + 4, 9, 4, 8, -0.4)], { fill: '$leaf', ink: 1.3 }));
  }
  return [line([[-46, 26], [-30, 14], [0, 8], [30, 14], [46, 26]], 1.6), ...L];
})() });
add('hat', 'hat_peaked', 'Officer peaked cap', { head: [
  shape([[[-44, 22, 1], [-46, 8], [-62, -2], [-58, -14], [-30, -22], [0, -24], [30, -22], [58, -14], [62, -2], [46, 8], [44, 22, 1], [0, 26]]], { fill: '$cloth', ink: W_INK }),
  shape([band(8, 14, 45)], { fill: '$cloth2', ink: W_INK }),
  shape([[[-46, 21, 1], [46, 21, 1], [54, 30], [0, 36], [-54, 30]]], { fill: '$leather', ink: W_INK }),
  shape([[[0, -2, 1], [3, 5], [10, 5, 1], [4, 10], [6, 17, 1], [0, 13], [-6, 17, 1], [-4, 10], [-10, 5, 1], [-3, 5]]], { fill: '$red', ink: 1.2, front: true }),
  line([[-30, -14], [0, -17], [30, -14]], 1.2, { alpha: 0.7 }),
] });
add('hat', 'hat_nemes', 'Pharaoh nemes headcloth with cobra', { head: [
  shape([[[-44, 26, 1], [-48, 0], [-40, -26], [-20, -38], [0, -42], [20, -38], [40, -26], [48, 0], [44, 26, 1], [30, 14], [0, 10], [-30, 14]]], { fill: '$cloth', ink: W_INK }),
  shape([[[-46, 26, 1], [-54, 60], [-58, 100], [-50, 132, 1], [-36, 128], [-34, 90], [-36, 46, 1]]], { fill: '$cloth', ink: W_INK }),
  shape([[[46, 26, 1], [54, 60], [58, 100], [50, 132, 1], [36, 128], [34, 90], [36, 46, 1]]], { fill: '$cloth', ink: W_INK }),
  ...[-44, -36].map((x) => line([[x * 1.1, 40], [x * 1.18, 120]], 1.2)), ...[44, 36].map((x) => line([[x * 1.1, 40], [x * 1.18, 120]], 1.2)),
  ...[-26, -14, -2, 10, 22].map((x) => line([[x, -36], [x * 1.4, 10]], 1.1)),
  shape([[[-4, 14, 1], [0, 2], [6, -8], [2, -14], [-2, -8, 1], [-4, 2]]], { fill: '$trim', ink: 1.4, front: true }),
  line([[-46, 12], [-20, 6], [0, 6], [20, 6], [46, 12]], 1.8),
] });
add('hat', 'hat_khan', 'Fur-trimmed conical steppe hat with flaps', { head: [
  shape([[[-40, 10, 1], [-30, -30], [-12, -56], [0, -62, 1], [12, -56], [30, -30], [40, 10, 1], [0, 14]]], { fill: '$cloth', ink: W_INK }),
  shape([[[-50, 26, 1], [-52, 4], [-42, -2], [-20, 2], [0, 4], [20, 2], [42, -2], [52, 4], [50, 26, 1], [36, 20], [20, 26], [0, 22], [-20, 26], [-36, 20]]], { fill: '$cloth2', ink: W_INK }),
  ...[-40, -24, -8, 8, 24, 40].map((x) => line([[x, 4], [x * 0.96, 20]], 1.0)),
  shape([[[-48, 20, 1], [-54, 44], [-50, 66], [-40, 62], [-40, 34]]], { fill: '$cloth2', ink: W_INK }),
  shape([[[48, 20, 1], [54, 44], [50, 66], [40, 62], [40, 34]]], { fill: '$cloth2', ink: W_INK }),
  shape([[[0, -62, 1], [6, -74], [-2, -82], [-8, -70]]], { fill: '$cloth2', ink: 1.3 }),
] });
add('hat', 'hat_kabuto', 'Samurai kabuto helmet with crest', { head: [
  shape([[[-62, 40, 1], [-58, 22], [-46, 8], [-40, -14], [-22, -28], [0, -32], [22, -28], [40, -14], [46, 8], [58, 22], [62, 40, 1], [50, 36], [36, 22], [0, 16], [-36, 22], [-50, 36]]], { fill: '$cloth', ink: W_INK }),
  ...[-30, -18, -6, 6, 18, 30].map((x) => line([[x, -28], [x * 1.1, 14]], 1.1)),
  line([[-52, 30], [-34, 18], [0, 13], [34, 18], [52, 30]], 1.3),
  shape([[[-4, -30, 1], [-22, -48], [-34, -76, 1], [-16, -60], [0, -44], [16, -60], [34, -76, 1], [22, -48], [4, -30, 1]]], { fill: '$trim', ink: W_INK, front: true }),
  shape([ell(0, 4, 4, 4, 6)], { fill: '$trim', ink: 1.2, front: true }),
] });
add('hat', 'hat_bearskin', 'Tall bearskin cap', { head: [
  shape([[[-40, 18, 1], [-46, -20], [-40, -70], [-22, -86], [0, -90], [22, -86], [40, -70], [46, -20], [40, 18, 1], [0, 24]]], { fill: '$cloth', ink: W_INK }),
  ...[[-34, -60], [-18, -76], [0, -82], [18, -76], [34, -60], [-40, -30], [40, -30], [-22, -40], [22, -40], [0, -44], [-30, -8], [30, -8], [-10, -20], [10, -20]].map(([x, y]) => line([[x, y], [x * 0.95, y + 9]], 1.1)),
  line([[-40, 12], [0, 18], [40, 12]], 1.4), shape([[[0, 8, 1], [6, 14], [-6, 14]]], { fill: '$trim', ink: 1.1, front: true }),
] });
add('hat', 'hat_mitre', 'Bishop\'s mitre', { head: [
  shape([[[-34, 20, 1], [-36, -10], [-22, -46], [0, -72, 1], [22, -46], [36, -10], [34, 20, 1], [0, 24]]], { fill: '$cloth', ink: W_INK }),
  line([[0, -66], [0, 14]], 2.2, {}), line([[-34, 8], [0, 14], [34, 8]], 1.6),
  shape([[[-3, -50, 1], [3, -50, 1], [3, -30], [-3, -30]]], { fill: '$trim', ink: 1.2 }),
] });

// ============ GLASSES / EYEWEAR / FACE MARKS ============
const lens = (cx, r = 11) => shape([ell(cx, 62, r, r * 0.95, 14)], { ink: 1.7 });
add('eyewear', 'gl_round', 'Round wire spectacles', { head: faceAll([
  lens(-20), lens(20), line([[-9, 60], [-3, 57], [3, 57], [9, 60]], 1.6), line([[-31, 59], [-45, 52]], 1.4), line([[31, 59], [45, 52]], 1.4),
]) });
add('eyewear', 'gl_rect', 'Rectangular spectacles', { head: faceAll([
  shape([poly([[-32, 54], [-9, 54], [-9, 70], [-32, 70]])], { ink: 1.7 }), shape([poly([[9, 54], [32, 54], [32, 70], [9, 70]])], { ink: 1.7 }),
  line([[-9, 58], [9, 58]], 1.6), line([[-32, 58], [-45, 52]], 1.4), line([[32, 58], [45, 52]], 1.4),
]) });
add('eyewear', 'gl_pincenez', 'Pince-nez on a cord', { head: faceAll([
  shape([ell(-17, 63, 8.5, 9, 12)], { ink: 1.6 }), shape([ell(17, 63, 8.5, 9, 12)], { ink: 1.6 }), line([[-9, 58], [0, 55], [9, 58]], 1.5),
  line([[26, 66], [40, 80], [44, 110], [40, 134]], 0.9),
]) });
add('eyewear', 'gl_monocle', 'Monocle with chain', { head: faceAll([
  shape([ell(20, 62, 11.5, 11, 14)], { ink: 2 }), line([[24, 73], [32, 100], [34, 130], [28, 150]], 1.0),
]) });
add('eyewear', 'gl_dark', 'Dark round glasses', { head: faceAll([
  shape([ell(-20, 62, 11, 10, 14)], { fill: INK, ink: 1.5 }), shape([ell(20, 62, 11, 10, 14)], { fill: INK, ink: 1.5 }),
  line([[-9, 60], [0, 57], [9, 60]], 1.8), line([[-31, 58], [-45, 52]], 1.6), line([[31, 58], [45, 52]], 1.6),
]) });
add('eyewear', 'eyepatch', 'Eyepatch', { head: faceAll([
  shape([ell(-20, 62, 12, 10.5, 12)], { fill: INK, ink: 1.5 }), line([[-31, 58], [-44, 40], [-30, 12], [0, 6], [30, 14], [44, 40]], 1.5),
]) });
add('mark', 'scar_cheek', 'Scar across the cheek', { head: faceAll([
  line([[-36, 70], [-30, 82], [-24, 96], [-18, 110]], 1.8, { cap: 'round' }), ...[[-34, 80], [-29, 92], [-23, 103]].map(([x, y]) => line([[x - 3.5, y - 2], [x + 3.5, y + 2]], 1.3)),
]) });
add('mark', 'scar_brow', 'Scar through the brow', { head: faceAll([
  line([[-30, 26], [-27, 36], [-24, 46], [-22, 54]], 1.8, { cap: 'round' }), ...[[-28, 32], [-25, 41], [-23, 50]].map(([x, y]) => line([[x - 3, y - 1], [x + 3, y + 1]], 1.2)),
]) });
add('mark', 'scar_slash', 'Duelling scar (Schmiss)', { head: faceAll([
  line([[30, 66], [34, 80], [38, 94], [40, 104]], 1.8, { cap: 'round' }), ...[[32, 74], [35, 84], [38, 96]].map(([x, y]) => line([[x - 3, y], [x + 3, y]], 1.2)),
]) });
