// RUN EPISODE: painted sheets for the 1667 treaty hall (src/films/run/hall.ts). Every sheet is a PHYSICAL object's texture (a parchment map, a contract
// page, a banner, a rug, the plank floor, a night view through the window): hand-drawn look on canvas, deterministic (seeded), tileable where it tiles.
import * as THREE from 'three';
import { rng } from '../../engine/util';

const SERIF = '"Caladea","Bitstream Charter","DejaVu Serif",serif';
const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const toTex = (c: HTMLCanvasElement, srgb = true, repeat = false, aniso = 16) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
/** a wobbling hand-drawn closed/open path through pts (Catmull-Rom smoothed), amp = wobble in px */
function wob(g: CanvasRenderingContext2D, pts: [number, number][], r: () => number, amp: number, closed = true) {
  const p = pts.map(([x, y]) => [x + (r() - 0.5) * amp, y + (r() - 0.5) * amp] as [number, number]);
  const n = p.length;
  const at = (i: number) => p[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  g.beginPath(); g.moveTo(at(0)[0], at(0)[1]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  if (closed) g.closePath();
}

// ------------------------------------------------------------------------------------------------------ the parchment world map (2.6 x 1.05 m)
/** canvas fractions: x 0..1 left (west, North America) to right (east, the Moluccas), y 0..1 far edge to near edge of the table. Home marks of the two models: */
export const MAP_MARK = { manhattan: [0.115, 0.235] as [number, number], run: [0.885, 0.235] as [number, number] };
export function paintMap(W = 4096, H = 1654) {
  const c = mk(W, H), g = c.getContext('2d')!, r = rng(1667);
  const X = (u: number) => u * W, Y = (v: number) => v * H, S = W / 4096;
  // aged vellum: warm base, big soft stains, fibre speckle, burnt edges
  g.fillStyle = '#b8955a'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) { const x = r() * W, y = r() * H, rr = (120 + r() * 380) * S, gr = g.createRadialGradient(x, y, 0, x, y, rr); const dark = r() < 0.55; gr.addColorStop(0, dark ? 'rgba(150,100,45,0.13)' : 'rgba(255,240,200,0.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  // sea: pale blue-grey wash (cartographer's watercolour) with wavy hatch lines
  g.fillStyle = 'rgba(70,128,150,0.55)'; g.fillRect(X(0.02), Y(0.03), X(0.96), Y(0.94));
  g.strokeStyle = 'rgba(40,76,96,0.42)'; g.lineWidth = 2.6 * S;
  for (let y = Y(0.05); y < Y(0.97); y += 22 * S) { g.beginPath(); for (let x = X(0.03); x < X(0.97); x += 14 * S) { const yy = y + Math.sin(x * 0.02 + y * 0.05) * 3 * S + Math.sin(x * 0.007) * 2 * S; if (x === X(0.03)) g.moveTo(x, yy); else g.lineTo(x, yy); } g.stroke(); }
  // rhumb lines from two compass roses
  g.strokeStyle = 'rgba(120,48,40,0.20)'; g.lineWidth = 2 * S;
  for (const [cx, cy] of [[0.30, 0.78], [0.66, 0.62]]) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; g.beginPath(); g.moveTo(X(cx), Y(cy)); g.lineTo(X(cx) + Math.cos(a) * W * 0.9, Y(cy) + Math.sin(a) * W * 0.9); g.stroke(); }
  // land helper: coast water-line halo, parchment-green wash, hatched shore, ink outline
  const land = (pts: [number, number][], tone = 'rgba(206,182,118,0.97)', closed = true) => {
    const q = pts.map(([u, v]) => [X(u), Y(v)] as [number, number]);
    for (const [lw, col] of [[26, 'rgba(90,130,140,0.18)'], [14, 'rgba(90,130,140,0.22)']] as [number, string][]) { wob(g, q, rng(5), 6 * S, closed); g.strokeStyle = col; g.lineWidth = lw * S; g.lineJoin = 'round'; g.stroke(); }
    wob(g, q, rng(5), 6 * S, closed); g.fillStyle = tone; g.fill();
    wob(g, q, rng(5), 6 * S, closed); g.save(); g.clip();
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, 'rgba(120,160,70,0.42)'); gr.addColorStop(1, 'rgba(200,130,60,0.30)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // little mountain hachures inland
    const rr = rng(Math.floor(q[0][0]) + 3);
    let xmin = 1e9, xmax = -1e9, ymin = 1e9, ymax = -1e9; q.forEach(([x, y]) => { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); });
    g.strokeStyle = 'rgba(70,52,30,0.55)'; g.lineWidth = 2.4 * S;
    for (let i = 0; i < ((xmax - xmin) * (ymax - ymin)) / (9000 * S * S); i++) { const x = xmin + rr() * (xmax - xmin), y = ymin + rr() * (ymax - ymin), s = (16 + rr() * 14) * S; g.beginPath(); g.moveTo(x - s, y + s * 0.7); g.lineTo(x, y - s * 0.5); g.lineTo(x + s, y + s * 0.7); g.moveTo(x, y - s * 0.5); g.lineTo(x + s * 0.2, y + s * 0.7); g.stroke(); }
    g.restore();
    wob(g, q, rng(5), 6 * S, closed); g.strokeStyle = '#22140a'; g.lineWidth = 5 * S; g.lineJoin = 'round'; g.stroke();
  };
  // North America (west coast of the Atlantic), the long bite of Hudson's river, Long Island
  land([[-0.02, -0.02], [0.16, -0.02], [0.17, 0.07], [0.15, 0.13], [0.135, 0.19], [0.148, 0.215], [0.125, 0.232], [0.1, 0.24], [0.085, 0.26], [0.115, 0.275], [0.15, 0.27], [0.185, 0.255], [0.168, 0.3], [0.19, 0.36], [0.21, 0.44], [0.19, 0.52], [0.215, 0.6], [0.2, 0.7], [0.225, 0.78], [0.2, 0.88], [0.22, 1.02], [-0.02, 1.02]]);
  land([[0.17, 0.258], [0.205, 0.246], [0.235, 0.255], [0.215, 0.268], [0.185, 0.272]], 'rgba(206,182,118,0.97)');
  // Europe and Africa, hinted at the top and bottom middle
  land([[0.38, -0.02], [0.47, -0.02], [0.49, 0.06], [0.46, 0.11], [0.43, 0.14], [0.40, 0.11], [0.395, 0.06]]);
  land([[0.42, 0.62], [0.47, 0.6], [0.5, 0.7], [0.52, 0.82], [0.5, 0.95], [0.5, 1.02], [0.4, 1.02], [0.41, 0.85], [0.395, 0.72]]);
  // Indonesia: Sumatra, Borneo, Sulawesi, Java, the Moluccas, the Banda isles and New Guinea
  land([[0.58, 0.40], [0.60, 0.33], [0.645, 0.24], [0.69, 0.17], [0.705, 0.185], [0.675, 0.27], [0.64, 0.36], [0.61, 0.43]]);
  land([[0.72, 0.03], [0.77, -0.02], [0.82, 0.02], [0.83, 0.1], [0.80, 0.19], [0.75, 0.21], [0.715, 0.14], [0.705, 0.08]]);
  land([[0.86, 0.04], [0.89, 0.06], [0.875, 0.1], [0.9, 0.14], [0.885, 0.17], [0.86, 0.12], [0.845, 0.08]]);
  land([[0.60, 0.50], [0.68, 0.475], [0.76, 0.49], [0.80, 0.51], [0.75, 0.53], [0.67, 0.52], [0.61, 0.525]]);
  land([[0.93, 0.28], [0.97, 0.26], [1.02, 0.3], [1.02, 0.55], [0.99, 0.62], [0.95, 0.54], [0.94, 0.42]]);
  for (const [u, v, s] of [[0.915, 0.07, 0.012], [0.93, 0.13, 0.014], [0.89, 0.21, 0.008], [0.905, 0.255, 0.01], [0.865, 0.255, 0.011], [0.875, 0.29, 0.008], [0.845, 0.31, 0.012], [0.8, 0.3, 0.01], [0.78, 0.36, 0.012]]) land([[u - s, v], [u, v - s * 1.4], [u + s, v], [u, v + s * 1.4]], 'rgba(206,182,118,0.97)');
  // sea monster and two sailing ships (the Atlantic crossing), drawn in brown ink
  const ship = (x: number, y: number, s: number, flip = 1) => {
    g.save(); g.translate(X(x), Y(y)); g.scale(s * S * flip, s * S); g.strokeStyle = '#3a2616'; g.fillStyle = '#e9d9ac'; g.lineWidth = 3.4;
    g.beginPath(); g.moveTo(-60, 0); g.quadraticCurveTo(-40, 34, 0, 36); g.quadraticCurveTo(46, 34, 66, -6); g.lineTo(-60, 0); g.closePath(); g.fillStyle = '#7a4a28'; g.fill(); g.stroke();
    for (const mx of [-26, 6, 34]) { g.beginPath(); g.moveTo(mx, 0); g.lineTo(mx, -92 + Math.abs(mx) * 0.4); g.stroke(); g.fillStyle = '#efe3bd'; g.beginPath(); g.moveTo(mx + 2, -86 + Math.abs(mx) * 0.4); g.quadraticCurveTo(mx + 34, -52, mx + 4, -14); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#b4332a'; g.fillRect(mx + 5, -60 + Math.abs(mx) * 0.2, 17, 3); }
    g.beginPath(); g.moveTo(6, -92); g.lineTo(26, -98); g.lineTo(6, -104); g.fillStyle = '#d0482b'; g.fill(); g.stroke(); g.restore();
  };
  ship(0.33, 0.45, 1.15); ship(0.56, 0.78, 0.95, -1); ship(0.75, 0.3, 0.7);
  g.save(); g.translate(X(0.45), Y(0.3)); g.scale(S * 1.2, S * 1.2); g.strokeStyle = '#3a2616'; g.lineWidth = 4; g.fillStyle = '#6e8a62';
  for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(k * 56, 20, 26, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); }
  g.beginPath(); g.moveTo(-26, 20); g.bezierCurveTo(-60, -50, -20, -90, 20, -70); g.bezierCurveTo(50, -64, 34, -20, 30, 0); g.lineWidth = 14; g.stroke(); g.strokeStyle = '#6e8a62'; g.lineWidth = 8; g.stroke();
  g.fillStyle = '#6e8a62'; g.strokeStyle = '#3a2616'; g.lineWidth = 4; g.beginPath(); g.ellipse(26, -72, 22, 14, 0.3, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(30, -78, 4.5, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(31, -78, 2.2, 0, 7); g.fill(); g.restore();
  // compass rose (bottom middle), 16 points, red and cream
  const rose = (cx: number, cy: number, rad: number) => {
    g.save(); g.translate(X(cx), Y(cy)); g.scale(S, S);
    g.strokeStyle = '#3a2616'; g.lineWidth = 3.5; g.fillStyle = 'rgba(240,226,190,0.9)'; g.beginPath(); g.arc(0, 0, rad * 0.62, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.arc(0, 0, rad * 0.5, 0, 7); g.stroke();
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2 - Math.PI / 2, L = k % 4 === 0 ? rad : k % 2 === 0 ? rad * 0.78 : rad * 0.58, w = k % 4 === 0 ? 0.17 : 0.12; g.fillStyle = k % 4 === 0 ? '#a8302a' : k % 2 === 0 ? '#2d5a68' : '#c9a24a'; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a - w) * L * 0.3, Math.sin(a - w) * L * 0.3); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.lineTo(Math.cos(a + w) * L * 0.3, Math.sin(a + w) * L * 0.3); g.closePath(); g.fill(); g.stroke(); }
    g.fillStyle = '#3a2616'; g.font = `bold ${rad * 0.17}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', 0, -rad * 1.12); g.restore();
  };
  rose(0.30, 0.78, 150); rose(0.66, 0.66, 120);
  // red circles on the two stars of the story and their ribbons
  const mark = (u: number, v: number, name: string, sub: string, side: 'below' | 'above') => {
    const x = X(u), y = Y(v); g.save(); g.lineWidth = 7 * S; g.strokeStyle = '#a8302a'; g.beginPath(); g.arc(x, y, 86 * S, 0, 7); g.stroke(); g.setLineDash([14 * S, 10 * S]); g.lineWidth = 4 * S; g.beginPath(); g.arc(x, y, 106 * S, 0, 7); g.stroke(); g.setLineDash([]);
    const ty = side === 'below' ? y + 190 * S : y - 168 * S;
    g.fillStyle = 'rgba(244,228,190,0.94)'; g.strokeStyle = '#3a2616'; g.lineWidth = 4 * S; const bw = 520 * S, bh = 118 * S; g.beginPath(); g.roundRect(x - bw / 2, ty - bh / 2, bw, bh, 18 * S); g.fill(); g.stroke();
    g.fillStyle = '#a8302a'; g.font = `bold ${64 * S}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x, ty - 12 * S); g.fillStyle = '#3a2616'; g.font = `italic ${30 * S}px ${SERIF}`; g.fillText(sub, x, ty + 34 * S);
    g.strokeStyle = '#a8302a'; g.lineWidth = 5 * S; g.beginPath(); g.moveTo(x, side === 'below' ? y + 106 * S : y - 106 * S); g.lineTo(x, side === 'below' ? ty - bh / 2 : ty + bh / 2); g.stroke(); g.restore();
  };
  mark(MAP_MARK.manhattan[0], MAP_MARK.manhattan[1], 'MANHATTAN', 'Nieuw Amsterdam · Dutch', 'below');
  mark(MAP_MARK.run[0], MAP_MARK.run[1], 'RUN', 'Pulau Run · Banda Isles · English', 'below');
  // lettering: ocean names, regions, scale bar, cartouche
  const label = (txt: string, u: number, v: number, size: number, col = '#2a1a0c', rot = 0, sp = 0) => { g.save(); g.translate(X(u), Y(v)); g.rotate(rot); g.fillStyle = col; g.font = `italic ${size * S}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; (g as unknown as { letterSpacing: string }).letterSpacing = `${sp * S}px`; g.fillText(txt, 0, 0); g.restore(); };
  label('M A R E   A T L A N T I C U M', 0.32, 0.12, 78, 'rgba(56,84,92,0.85)', 0.03); label('NOVA BELGICA', 0.095, 0.55, 74, '#5a3a22', -1.5707 + 0.12, 8); label('O C E A N U S   I N D I C U S', 0.7, 0.9, 70, 'rgba(56,84,92,0.85)', -0.02);
  label('S U M A T R A', 0.62, 0.31, 40, '#4a3220', -0.78); label('BORNEO', 0.765, 0.115, 52); label('CELEBES', 0.87, 0.085, 28); label('JAVA', 0.69, 0.5, 38); label('ARCHIPELAGO', 0.8, 0.4, 44, 'rgba(56,84,92,0.85)', 0.0, 8); label('EUROPA', 0.435, 0.07, 44); label('AFRICA', 0.455, 0.78, 44);
  label('INSULAE BANDA · NUCES MOSCHATAE', 0.885, 0.43, 34, '#6b2a22');
  // cartouche with scroll corners (bottom right): title
  g.save(); g.translate(X(0.835), Y(0.8)); g.scale(S, S); g.fillStyle = 'rgba(244,228,190,0.95)'; g.strokeStyle = '#3a2616'; g.lineWidth = 5; g.beginPath(); g.roundRect(-300, -92, 600, 184, 26); g.fill(); g.stroke(); g.lineWidth = 2.5; g.beginPath(); g.roundRect(-284, -76, 568, 152, 16); g.stroke();
  g.fillStyle = '#3a2616'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 52px ${SERIF}`; g.fillText('TABULA NUCIS MOSCHATAE', 0, -26); g.font = `italic 34px ${SERIF}`; g.fillText('the Spice Isle and the Muddy Isle', 0, 26); g.font = `italic 26px ${SERIF}`; g.fillText('Anno Domini MDCLXVII', 0, 62); g.restore();
  // graticule ticks all round + a double border
  g.strokeStyle = '#3a2616'; g.lineWidth = 6 * S; g.strokeRect(X(0.014), Y(0.03), X(0.972), Y(0.94)); g.lineWidth = 2.5 * S; g.strokeRect(X(0.02), Y(0.045), X(0.96), Y(0.91));
  for (let i = 0; i <= 64; i++) { const x = X(0.02) + (i / 64) * X(0.96); g.beginPath(); g.moveTo(x, Y(0.03)); g.lineTo(x, Y(0.03) + (i % 4 === 0 ? 16 : 8) * S); g.moveTo(x, Y(0.97)); g.lineTo(x, Y(0.97) - (i % 4 === 0 ? 16 : 8) * S); g.stroke(); }
  // fibres, grain and burnt edges
  for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,60,25' : '255,245,215'},${0.02 + r() * 0.05})`; g.fillRect(r() * W, r() * H, (1 + r() * 3) * S, (1 + r() * 2) * S); }
  const edge = (x0: number, y0: number, x1: number, y1: number, hor: boolean) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(70,38,14,0.62)'); gr.addColorStop(1, 'rgba(70,38,14,0)'); g.fillStyle = gr; g.fillRect(hor ? 0 : x0, hor ? y0 : 0, hor ? W : Math.abs(x1 - x0), hor ? Math.abs(y1 - y0) : H); };
  edge(0, 0, 0, 90 * S, true); edge(0, H, 0, H - 90 * S, true); const l = g.createLinearGradient(0, 0, 110 * S, 0); l.addColorStop(0, 'rgba(70,38,14,0.62)'); l.addColorStop(1, 'rgba(70,38,14,0)'); g.fillStyle = l; g.fillRect(0, 0, 110 * S, H); const rt = g.createLinearGradient(W, 0, W - 110 * S, 0); rt.addColorStop(0, 'rgba(70,38,14,0.62)'); rt.addColorStop(1, 'rgba(70,38,14,0)'); g.fillStyle = rt; g.fillRect(W - 110 * S, 0, 110 * S, H);
  // fold creases (the sheet was folded in four, then flattened)
  g.strokeStyle = 'rgba(70,44,20,0.20)'; g.lineWidth = 3 * S; for (const u of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(X(u), 0); g.lineTo(X(u) + 4 * S, H); g.stroke(); g.strokeStyle = 'rgba(255,245,215,0.16)'; g.beginPath(); g.moveTo(X(u) + 5 * S, 0); g.lineTo(X(u) + 9 * S, H); g.stroke(); g.strokeStyle = 'rgba(70,44,20,0.20)'; }
  g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2 + 3 * S); g.stroke();
  return c;
}
/** a soft wrinkle bump for the parchment (greyscale) */
export function paintWrinkle(W = 1024, H = 420) {
  const c = mk(W, H), g = c.getContext('2d')!, r = rng(99);
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { const x = r() * W, y = r() * H, rr = 30 + r() * 120, gr = g.createRadialGradient(x, y, 0, x, y, rr); const v = r() < 0.5 ? 255 : 0; gr.addColorStop(0, `rgba(${v},${v},${v},0.14)`); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  for (const u of [0.25, 0.5, 0.75]) { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(u * W, 0); g.lineTo(u * W, H); g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(u * W + 4, 0); g.lineTo(u * W + 4, H); g.stroke(); }
  return c;
}

// ------------------------------------------------------------------------------------------------------ the contract (portrait page 0.30 x 0.42 m)
function paper(g: CanvasRenderingContext2D, W: number, H: number, seed: number, tone = '#d8c28e') {
  const r = rng(seed);
  g.fillStyle = tone; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) { const x = r() * W, y = r() * H, rr = 40 + r() * 140, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, r() < 0.6 ? 'rgba(170,120,60,0.10)' : 'rgba(255,250,230,0.14)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '110,80,40' : '255,248,225'},${0.03 + r() * 0.05})`; g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 2); }
  const eg = (x0: number, y0: number, x1: number, y1: number) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(120,76,30,0.45)'); gr.addColorStop(1, 'rgba(120,76,30,0)'); return gr; };
  g.fillStyle = eg(0, 0, 0, 40); g.fillRect(0, 0, W, 40); g.fillStyle = eg(0, H, 0, H - 40); g.fillRect(0, H - 40, W, 40); g.fillStyle = eg(0, 0, 40, 0); g.fillRect(0, 0, 40, H); g.fillStyle = eg(W, 0, W - 40, 0); g.fillRect(W - 40, 0, 40, H);
}
/** a line of 'handwriting': a wavering ink stroke with loops; deterministic per line */
function scribble(g: CanvasRenderingContext2D, x: number, y: number, w: number, r: () => number, size = 15, col = '#3b2a1c') {
  g.strokeStyle = col; g.lineWidth = 2.1; g.lineCap = 'round'; g.lineJoin = 'round';
  let cx = x; g.beginPath(); g.moveTo(cx, y);
  while (cx < x + w) {
    const wl = (4 + r() * 12) * (size / 15);
    if (r() < 0.15) { cx += wl * 1.6; g.moveTo(cx, y); continue; }
    const up = (r() < 0.35 ? 1.7 : 0.85) * size * 0.5, dn = r() < 0.2 ? size * 0.5 : 0;
    g.bezierCurveTo(cx + wl * 0.2, y - up, cx + wl * 0.5, y - up * 0.9, cx + wl * 0.55, y); g.bezierCurveTo(cx + wl * 0.6, y + dn, cx + wl * 0.9, y + dn * 0.3, cx + wl, y); cx += wl;
  }
  g.stroke();
}
export function paintContract(side: 'front' | 'back', W = 768, H = 1075) {
  const c = mk(W, H), g = c.getContext('2d')!, r = rng(side === 'front' ? 31 : 77);
  paper(g, W, H, side === 'front' ? 5 : 8, side === 'front' ? '#d6bf8a' : '#d2bb86');
  // double ruled border with corner florets
  g.strokeStyle = '#6b2a22'; g.lineWidth = 5; g.strokeRect(34, 34, W - 68, H - 68); g.lineWidth = 2; g.strokeRect(46, 46, W - 92, H - 92);
  for (const [x, y] of [[46, 46], [W - 46, 46], [46, H - 46], [W - 46, H - 46]]) { g.fillStyle = '#b8892f'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.strokeStyle = '#3b2a1c'; g.lineWidth = 2; g.stroke(); }
  g.fillStyle = '#2b1c12'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (side === 'front') {
    g.font = `bold 64px ${SERIF}`; g.fillText('TREATY', W / 2, 130); g.font = `bold 52px ${SERIF}`; g.fillText('OF BREDA', W / 2, 192);
    g.strokeStyle = '#b8892f'; g.lineWidth = 4; g.beginPath(); g.moveTo(150, 232); g.lineTo(W - 150, 232); g.stroke(); g.fillStyle = '#b8892f'; g.beginPath(); g.arc(W / 2, 232, 8, 0, 7); g.fill();
    g.fillStyle = '#2b1c12'; g.font = `italic 28px ${SERIF}`; g.fillText('Anno Domini 31 July 1667', W / 2, 276);
    g.textAlign = 'left'; g.font = `bold 30px ${SERIF}`; g.fillStyle = '#6b2a22'; g.fillText('I.', 84, 340); g.fillText('II.', 84, 548);
    g.fillStyle = '#2b1c12'; g.font = `italic 27px ${SERIF}`;
    g.fillText('The ISLAND OF RUN, with all its nutmeg,', 128, 340); g.fillText('shall be held by the Dutch, forever.', 128, 376);
    g.fillText('NEW AMSTERDAM, a muddy village,', 128, 548); g.fillText('shall be held by the English. Ha!', 128, 584);
    for (let k = 0; k < 4; k++) scribble(g, 90, 410 + k * 30, 590 - (k === 3 ? 240 : 0), r);
    for (let k = 0; k < 3; k++) scribble(g, 90, 618 + k * 30, 590 - (k === 2 ? 300 : 0), r);
    for (let k = 0; k < 5; k++) scribble(g, 90, 720 + k * 30, 590 - (k === 4 ? 200 : 0), r);
    // signature lines
    g.strokeStyle = '#2b1c12'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(84, 930); g.lineTo(330, 930); g.moveTo(W - 330, 930); g.lineTo(W - 84, 930); g.stroke();
    g.font = `italic 22px ${SERIF}`; g.fillStyle = '#2b1c12'; g.textAlign = 'center'; g.fillText('for the Dutch', 207, 958); g.fillText('for the Crown', W - 207, 958);
    scribble(g, 100, 910, 210, r, 34, '#20305a'); scribble(g, W - 310, 908, 210, r, 34, '#6b2a22');
  } else {
    g.font = `bold 46px ${SERIF}`; g.fillText('TREATY OF BREDA', W / 2, 128); g.font = `italic 34px ${SERIF}`; g.fillStyle = '#a8302a'; g.fillText('(corrected copy)', W / 2, 184);
    g.strokeStyle = '#b8892f'; g.lineWidth = 4; g.beginPath(); g.moveTo(150, 222); g.lineTo(W - 150, 222); g.stroke();
    g.textAlign = 'left'; g.fillStyle = '#6b2a22'; g.font = `bold 30px ${SERIF}`; g.fillText('I.', 84, 300); g.fillText('II.', 84, 508);
    g.fillStyle = '#2b1c12'; g.font = `italic 27px ${SERIF}`;
    g.fillText('The ISLAND OF RUN, golden and sparkling,', 128, 300); g.fillText('shall now go to the ENGLISH crown.', 128, 336);
    g.fillText('NEW AMSTERDAM, still muddy,', 128, 508); g.fillText('shall be kept by the Dutch. Oops!', 128, 544);
    for (let k = 0; k < 4; k++) scribble(g, 90, 370 + k * 30, 590 - (k === 3 ? 260 : 0), r);
    for (let k = 0; k < 3; k++) scribble(g, 90, 578 + k * 30, 590 - (k === 2 ? 280 : 0), r);
    // a frantic hand-written correction in the margin, with an arrow
    g.save(); g.translate(W / 2, 760); g.rotate(-0.05); g.fillStyle = '#a8302a'; g.font = `bold italic 46px ${SERIF}`; g.textAlign = 'center'; g.fillText('swapped!', 0, 0); g.strokeStyle = '#a8302a'; g.lineWidth = 5; g.beginPath(); g.moveTo(-170, 34); g.quadraticCurveTo(0, 62, 170, 30); g.stroke(); g.beginPath(); g.moveTo(170, 30); g.lineTo(146, 18); g.moveTo(170, 30); g.lineTo(150, 50); g.stroke(); g.restore();
    for (let k = 0; k < 4; k++) scribble(g, 90, 830 + k * 30, 590 - (k === 3 ? 200 : 0), r);
    g.strokeStyle = '#2b1c12'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(84, 966); g.lineTo(330, 966); g.moveTo(W - 330, 966); g.lineTo(W - 84, 966); g.stroke();
  }
  return c;
}
/** the red wax seal + its ink splatter, a decal of 512 px: transparent outside */
export function paintSeal(kind: 'wax' | 'splat') {
  const c = mk(512, 512), g = c.getContext('2d')!, r = rng(kind === 'wax' ? 4 : 6);
  g.clearRect(0, 0, 512, 512);
  if (kind === 'splat') {
    // ink splat: a ragged blot with radiating droplets
    g.fillStyle = 'rgba(96,14,18,0.9)'; g.beginPath(); for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2, rr = 118 + Math.sin(a * 5 + 1) * 14 + (r() - 0.5) * 20; const x = 256 + Math.cos(a) * rr, y = 256 + Math.sin(a) * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); g.fill();
    for (let i = 0; i < 34; i++) { const a = r() * 6.283, d = 140 + r() * 100, s = 3 + r() * 13; g.fillStyle = `rgba(96,14,18,${0.6 + r() * 0.35})`; g.beginPath(); g.ellipse(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, s * 1.6, s, a, 0, 7); g.fill(); g.strokeStyle = `rgba(96,14,18,0.55)`; g.lineWidth = s * 0.6; g.beginPath(); g.moveTo(256 + Math.cos(a) * 120, 256 + Math.sin(a) * 120); g.lineTo(256 + Math.cos(a) * (d - s), 256 + Math.sin(a) * (d - s)); g.stroke(); }
    return c;
  }
  // wax: a coin of dark red with a raised rim and an engraved galleon-and-nutmeg emblem (bump from the same sheet: lighter = higher)
  const gr = g.createRadialGradient(236, 236, 20, 256, 256, 240); gr.addColorStop(0, '#d23a2c'); gr.addColorStop(0.75, '#a02218'); gr.addColorStop(1, '#6c140e'); g.fillStyle = gr; g.beginPath(); g.arc(256, 256, 236, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,170,150,0.85)'; g.lineWidth = 14; g.beginPath(); g.arc(256, 256, 206, 0, 7); g.stroke(); g.strokeStyle = 'rgba(70,6,4,0.7)'; g.lineWidth = 6; g.beginPath(); g.arc(256, 256, 190, 0, 7); g.stroke();
  g.fillStyle = 'rgba(70,6,4,0.8)'; g.font = `bold 40px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283 - Math.PI / 2; g.save(); g.translate(256 + Math.cos(a) * 168, 256 + Math.sin(a) * 168); g.rotate(a + Math.PI / 2); g.fillText('·', 0, 0); g.restore(); }
  g.strokeStyle = 'rgba(255,190,170,0.9)'; g.fillStyle = 'rgba(255,170,150,0.9)'; g.lineWidth = 12; g.lineCap = 'round';
  g.beginPath(); g.moveTo(150, 300); g.quadraticCurveTo(256, 360, 362, 300); g.stroke(); g.beginPath(); g.moveTo(256, 300); g.lineTo(256, 130); g.stroke(); g.beginPath(); g.moveTo(256, 140); g.quadraticCurveTo(330, 190, 300, 270); g.lineTo(256, 270); g.closePath(); g.fill(); g.beginPath(); g.moveTo(250, 160); g.quadraticCurveTo(190, 200, 210, 262); g.lineTo(250, 262); g.closePath(); g.fill();
  g.beginPath(); g.ellipse(256, 392, 40, 26, 0, 0, 7); g.stroke(); g.beginPath(); g.moveTo(256, 366); g.lineTo(256, 418); g.moveTo(216, 392); g.lineTo(296, 392); g.stroke();
  return c;
}

// ------------------------------------------------------------------------------------------------------ tiled surfaces
/** plank floor: 0.2 m boards, staggered butt joints, grain, nail heads, scuffs; tiles seamlessly (exactly 2.4 x 2.4 m per tile) */
export function paintFloor(N = 1024) {
  const c = mk(N, N), g = c.getContext('2d')!, r = rng(1234);
  const rows = 12, rh = N / rows;
  for (let i = 0; i < rows; i++) {
    const y = i * rh; let x = -r() * 300;
    while (x < N) {
      const len = 260 + r() * 340, v = (r() - 0.5) * 20, base = [122 + v, 82 + v * 0.8, 46 + v * 0.6];
      for (const o of [0, -N, N]) {
        const xx = x + o; if (xx > N || xx + len < 0) continue;
        const gr = g.createLinearGradient(0, y, 0, y + rh); gr.addColorStop(0, `rgb(${base[0] + 14},${base[1] + 10},${base[2] + 6})`); gr.addColorStop(1, `rgb(${base[0] - 10},${base[1] - 8},${base[2] - 5})`); g.fillStyle = gr; g.fillRect(xx, y, len, rh);
        g.save(); g.beginPath(); g.rect(xx, y, len, rh); g.clip();
        for (let k = 0; k < 9; k++) { const yy = y + 4 + r() * (rh - 8); g.strokeStyle = `rgba(${r() < 0.5 ? '58,34,16' : '170,120,70'},${0.18 + r() * 0.2})`; g.lineWidth = 1 + r() * 1.6; g.beginPath(); g.moveTo(xx, yy); g.bezierCurveTo(xx + len * 0.3, yy + (r() - 0.5) * 7, xx + len * 0.7, yy + (r() - 0.5) * 7, xx + len, yy + (r() - 0.5) * 4); g.stroke(); }
        if (r() < 0.35) { const kx = xx + 30 + r() * (len - 60), ky = y + rh / 2; g.strokeStyle = 'rgba(50,28,12,0.55)'; for (let q = 1; q < 4; q++) { g.lineWidth = 1.6; g.beginPath(); g.ellipse(kx, ky, q * 7, q * 3.2, 0, 0, 7); g.stroke(); } }
        g.restore();
        g.fillStyle = 'rgba(26,14,6,0.85)'; g.fillRect(xx, y, 3, rh); g.fillStyle = 'rgba(255,220,170,0.12)'; g.fillRect(xx + 3, y, 2, rh);
        g.fillStyle = 'rgba(54,34,18,0.9)'; g.beginPath(); g.arc(xx + 12, y + rh * 0.3, 2.4, 0, 7); g.arc(xx + 12, y + rh * 0.7, 2.4, 0, 7); g.fill();
      }
      x += len;
    }
    g.fillStyle = 'rgba(26,14,6,0.85)'; g.fillRect(0, y, N, 3); g.fillStyle = 'rgba(255,220,170,0.12)'; g.fillRect(0, y + 3, N, 2);
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(20,10,4,${0.03 + r() * 0.06})`; const x = r() * N, y = r() * N; for (const [ox, oy] of [[0, 0], [-N, 0], [N, 0], [0, -N], [0, N]]) g.fillRect(x + ox, y + oy, 10 + r() * 30, 1.5); }
  return c;
}
/** a Turkish-style carpet under the table (deep red, indigo and gold) */
export function paintRug(W = 1400, H = 1000) {
  const c = mk(W, H), g = c.getContext('2d')!, r = rng(21);
  g.fillStyle = '#7a1f22'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '40,6,8' : '200,90,70'},${0.03 + r() * 0.05})`; g.fillRect(r() * W, r() * H, 3, 2); }
  const rect = (m: number, col: string, lw: number) => { g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(m, m, W - 2 * m, H - 2 * m); };
  rect(24, '#d1a64a', 12); rect(60, '#1b2a56', 70); rect(106, '#d1a64a', 6); rect(120, '#d1a64a', 5);
  for (let i = 0; i < 28; i++) { const x = 90 + (i / 27) * (W - 180); for (const y of [60, H - 60]) { g.fillStyle = i % 2 ? '#d1a64a' : '#e8d8a8'; g.beginPath(); g.moveTo(x, y - 20); g.lineTo(x + 14, y); g.lineTo(x, y + 20); g.lineTo(x - 14, y); g.closePath(); g.fill(); } }
  for (let i = 0; i < 20; i++) { const y = 90 + (i / 19) * (H - 180); for (const x of [60, W - 60]) { g.fillStyle = i % 2 ? '#d1a64a' : '#e8d8a8'; g.beginPath(); g.moveTo(x - 20, y); g.lineTo(x, y + 14); g.lineTo(x + 20, y); g.lineTo(x, y - 14); g.closePath(); g.fill(); } }
  g.fillStyle = '#1b2a56'; g.beginPath(); g.moveTo(W / 2, 150); g.lineTo(W - 190, H / 2); g.lineTo(W / 2, H - 150); g.lineTo(190, H / 2); g.closePath(); g.fill(); g.strokeStyle = '#d1a64a'; g.lineWidth = 8; g.stroke();
  g.fillStyle = '#7a1f22'; g.beginPath(); g.moveTo(W / 2, 240); g.lineTo(W - 330, H / 2); g.lineTo(W / 2, H - 240); g.lineTo(330, H / 2); g.closePath(); g.fill();
  g.strokeStyle = '#e8d8a8'; g.lineWidth = 5; g.stroke();
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; g.fillStyle = '#d1a64a'; g.beginPath(); g.ellipse(W / 2 + Math.cos(a) * 120, H / 2 + Math.sin(a) * 120, 34, 15, a, 0, 7); g.fill(); g.fillStyle = '#1b2a56'; g.beginPath(); g.ellipse(W / 2 + Math.cos(a) * 120, H / 2 + Math.sin(a) * 120, 14, 6, a, 0, 7); g.fill(); }
  g.fillStyle = '#e8d8a8'; g.beginPath(); g.arc(W / 2, H / 2, 54, 0, 7); g.fill(); g.fillStyle = '#7a1f22'; g.beginPath(); g.arc(W / 2, H / 2, 36, 0, 7); g.fill(); g.fillStyle = '#d1a64a'; g.beginPath(); g.arc(W / 2, H / 2, 16, 0, 7); g.fill();
  for (const [x, y] of [[250, 250], [W - 250, 250], [250, H - 250], [W - 250, H - 250]]) { g.fillStyle = '#d1a64a'; for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283; g.beginPath(); g.ellipse(x + Math.cos(a) * 34, y + Math.sin(a) * 34, 22, 10, a, 0, 7); g.fill(); } g.fillStyle = '#1b2a56'; g.beginPath(); g.arc(x, y, 18, 0, 7); g.fill(); }
  return c;
}
/** teal damask wall (tiles 0.8 x 0.8 m, seamless) with a gold-leaf motif */
export function paintDamask(N = 512) {
  const c = mk(N, N), g = c.getContext('2d')!, r = rng(8);
  g.fillStyle = '#34605a'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '10,30,26' : '120,170,150'},${0.03 + r() * 0.04})`; const x = r() * N, y = r() * N; for (const [ox, oy] of [[0, 0], [-N, 0], [N, 0], [0, -N], [0, N]]) g.fillRect(x + ox, y + oy, 3, 3); }
  const motif = (cx: number, cy: number, col: string) => {
    g.save(); g.translate(cx, cy); g.fillStyle = col;
    g.beginPath(); g.moveTo(0, -96); g.bezierCurveTo(52, -52, 56, 14, 0, 60); g.bezierCurveTo(-56, 14, -52, -52, 0, -96); g.fill();
    g.beginPath(); g.moveTo(0, 62); g.bezierCurveTo(60, 70, 96, 40, 100, -2); g.bezierCurveTo(70, 26, 40, 30, 0, 62); g.fill(); g.beginPath(); g.moveTo(0, 62); g.bezierCurveTo(-60, 70, -96, 40, -100, -2); g.bezierCurveTo(-70, 26, -40, 30, 0, 62); g.fill();
    g.fillStyle = '#34605a'; g.beginPath(); g.moveTo(0, -60); g.bezierCurveTo(26, -34, 26, -2, 0, 22); g.bezierCurveTo(-26, -2, -26, -34, 0, -60); g.fill(); g.restore();
  };
  for (const [ox, oy] of [[0, 0], [-N, 0], [N, 0], [0, -N], [0, N], [-N, -N], [N, N], [N, -N], [-N, N]]) { motif(N * 0.25 + ox, N * 0.25 + oy, 'rgba(184,150,70,0.55)'); motif(N * 0.75 + ox, N * 0.75 + oy, 'rgba(184,150,70,0.55)'); motif(N * 0.75 + ox, N * 0.25 + oy, 'rgba(70,120,106,0.45)'); motif(N * 0.25 + ox, N * 0.75 + oy, 'rgba(70,120,106,0.45)'); }
  return c;
}
/** a banner: 'dutch' (orange, white, blue with a VOC roundel) or 'english' (St George's cross on white, gold border, Tudor rose). 512 x 1024, top = the rod */
export function paintBanner(kind: 'dutch' | 'english') {
  const W = 512, H = 1024, c = mk(W, H), g = c.getContext('2d')!, r = rng(kind === 'dutch' ? 2 : 3);
  if (kind === 'dutch') { g.fillStyle = '#e9702b'; g.fillRect(0, 0, W, H / 3); g.fillStyle = '#f3ecd8'; g.fillRect(0, H / 3, W, H / 3); g.fillStyle = '#2b4f9a'; g.fillRect(0, (2 * H) / 3, W, H / 3); }
  else { g.fillStyle = '#f1e9d6'; g.fillRect(0, 0, W, H); g.fillStyle = '#c3262b'; g.fillRect(W / 2 - 64, 0, 128, H); g.fillRect(0, H * 0.4 - 64, W, 128); }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '40,20,10' : '255,240,210'},${0.03 + r() * 0.05})`; g.fillRect(r() * W, r() * H, 2, 6); }
  const cx = W / 2, cy = kind === 'dutch' ? H / 2 : H * 0.4;
  if (kind === 'dutch') {
    g.fillStyle = '#f3ecd8'; g.beginPath(); g.arc(cx, cy, 150, 0, 7); g.fill(); g.strokeStyle = '#b8892f'; g.lineWidth = 12; g.stroke(); g.strokeStyle = '#2b4f9a'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, 130, 0, 7); g.stroke();
    g.fillStyle = '#2b1c12'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 120px ${SERIF}`; g.fillText('V', cx - 8, cy - 2); g.font = `900 72px ${SERIF}`; g.fillText('O', cx - 74, cy + 36); g.fillText('C', cx + 62, cy + 36);
  } else {
    g.fillStyle = '#b8892f'; g.beginPath(); g.arc(cx, cy, 116, 0, 7); g.fill(); g.fillStyle = '#f1e9d6'; g.beginPath(); g.arc(cx, cy, 96, 0, 7); g.fill();
    for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 - 1.57; g.fillStyle = '#c3262b'; g.beginPath(); g.arc(cx + Math.cos(a) * 52, cy + Math.sin(a) * 52, 36, 0, 7); g.fill(); g.strokeStyle = '#7a1a1e'; g.lineWidth = 3; g.stroke(); }
    g.fillStyle = '#f1e9d6'; for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 - 1.57 + 0.63; g.beginPath(); g.arc(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30, 22, 0, 7); g.fill(); g.stroke(); }
    g.fillStyle = '#d6a82a'; g.beginPath(); g.arc(cx, cy, 20, 0, 7); g.fill();
  }
  g.strokeStyle = '#b8892f'; g.lineWidth = 26; g.strokeRect(13, 13, W - 26, H - 26); g.strokeStyle = '#6b4a14'; g.lineWidth = 3; g.strokeRect(26, 26, W - 52, H - 52);
  return c;
}
/** the night outside the arched window: deep blue sky, a big moon, stars, a Dutch canal town of gables and masts with a few lit windows */
export function paintNight(W = 1024, H = 1536) {
  const c = mk(W, H), g = c.getContext('2d')!, r = rng(1667);
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0c1a4a'); gr.addColorStop(0.55, '#26408a'); gr.addColorStop(0.85, '#4a5ea8'); gr.addColorStop(1, '#6a74b0'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { const x = r() * W, y = r() * H * 0.7, s = r() < 0.1 ? 3.2 : 1.6; g.fillStyle = `rgba(255,245,215,${0.35 + r() * 0.6})`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
  const mg = g.createRadialGradient(W * 0.66, H * 0.3, 10, W * 0.66, H * 0.3, 240); mg.addColorStop(0, 'rgba(255,248,215,0.95)'); mg.addColorStop(0.28, 'rgba(235,235,255,0.35)'); mg.addColorStop(1, 'rgba(130,150,255,0)'); g.fillStyle = mg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff6d6'; g.beginPath(); g.arc(W * 0.66, H * 0.3, 72, 0, 7); g.fill(); g.fillStyle = 'rgba(200,190,150,0.45)'; for (const [dx, dy, s] of [[-20, -10, 14], [18, 14, 10], [-4, 26, 9], [26, -22, 7]]) { g.beginPath(); g.arc(W * 0.68 + dx, H * 0.22 + dy, s, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(30,50,110,0.55)'; for (let k = 0; k < 4; k++) { const y = H * (0.45 + k * 0.05); g.beginPath(); g.ellipse(W * (0.2 + k * 0.22), y, 220, 18, 0, 0, 7); g.fill(); }
  // canal town: stepped Dutch gables, windows lit warm
  let x = -20; g.fillStyle = '#121a3a';
  while (x < W) {
    const w = 70 + r() * 70, h = 330 + r() * 300, y0 = H - h - 60;
    g.fillStyle = r() < 0.5 ? '#121a3a' : '#1a2348'; g.beginPath(); g.moveTo(x, H); g.lineTo(x, y0 + 60);
    const steps = 3; for (let s = 0; s < steps; s++) { g.lineTo(x + (w / 2) * (s / steps), y0 + 60 - s * 24); g.lineTo(x + (w / 2) * ((s + 1) / steps), y0 + 60 - s * 24); g.lineTo(x + (w / 2) * ((s + 1) / steps), y0 + 36 - s * 24); }
    g.lineTo(x + w / 2, y0 + 8); for (let s = steps - 1; s >= 0; s--) { g.lineTo(x + w - (w / 2) * ((s + 1) / steps), y0 + 36 - s * 24); g.lineTo(x + w - (w / 2) * ((s + 1) / steps), y0 + 60 - s * 24); g.lineTo(x + w - (w / 2) * (s / steps), y0 + 60 - s * 24); }
    g.lineTo(x + w, y0 + 60); g.lineTo(x + w, H); g.closePath(); g.fill();
    for (let wy = y0 + 80; wy < H - 90; wy += 56) for (let wx = x + 12; wx < x + w - 24; wx += 30) if (r() < 0.45) { g.fillStyle = r() < 0.7 ? 'rgba(255,196,96,0.9)' : 'rgba(255,230,160,0.95)'; g.fillRect(wx, wy, 14, 24); g.fillStyle = 'rgba(30,20,10,0.6)'; g.fillRect(wx + 6, wy, 2, 24); }
    x += w + 4 + r() * 8;
  }
  g.strokeStyle = '#0c1230'; g.lineWidth = 5; for (const mx of [W * 0.1, W * 0.42, W * 0.9]) { g.beginPath(); g.moveTo(mx, H - 40); g.lineTo(mx, H * 0.55); g.stroke(); g.lineWidth = 3; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(mx - 60 + k * 6, H * 0.6 + k * 52); g.lineTo(mx + 60 - k * 6, H * 0.6 + k * 52); g.stroke(); } g.lineWidth = 5; }
  return c;
}
/** soft round-ish puff (dust), fluffy edge, white */
export function paintPuff() {
  const c = mk(128, 128), g = c.getContext('2d')!, r = rng(5);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, x = 64 + Math.cos(a) * 18, y = 64 + Math.sin(a) * 18, rr = 24 + r() * 8, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 40); gr.addColorStop(0, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return c;
}
/** a soft four-point sparkle star */
export function paintSparkle() {
  const c = mk(128, 128), g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 38); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,240,180,0.7)'); gr.addColorStop(1, 'rgba(255,220,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  for (const [lx, ly, w] of [[62, 3, 3.2], [3, 62, 3.2]] as [number, number, number][]) { const horiz = lx < ly; const lg = g.createLinearGradient(horiz ? 0 : 64, horiz ? 64 : 0, horiz ? 128 : 64, horiz ? 64 : 128); lg.addColorStop(0, 'rgba(255,235,160,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,235,160,0)'); g.fillStyle = lg; if (horiz) { g.beginPath(); g.moveTo(0, 64); g.quadraticCurveTo(64, 64 - w, 128, 64); g.quadraticCurveTo(64, 64 + w, 0, 64); g.fill(); } else { g.beginPath(); g.moveTo(64, 0); g.quadraticCurveTo(64 - w, 64, 64, 128); g.quadraticCurveTo(64 + w, 64, 64, 0); g.fill(); } }
  return c;
}
/** a soft vertical light-beam gradient (moonlight shaft) */
export function paintBeam() {
  const c = mk(64, 256), g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  const hz = g.createLinearGradient(0, 0, 64, 0); hz.addColorStop(0, 'rgba(0,0,0,1)'); hz.addColorStop(0.3, 'rgba(0,0,0,0)'); hz.addColorStop(0.7, 'rgba(0,0,0,0)'); hz.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = hz; g.fillRect(0, 0, 64, 256);
  return c;
}
/** diamond lead-came lattice (alpha cutout) for the window glazing */
export function paintLattice(W = 512, H = 1024) {
  const c = mk(W, H), g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H); g.strokeStyle = '#242426'; g.lineWidth = 7; g.lineCap = 'round';
  const s = 64;
  for (let x = -H; x < W + H; x += s) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + H * 0.62, H); g.stroke(); g.beginPath(); g.moveTo(x + H * 0.62, 0); g.lineTo(x, H); g.stroke(); }
  return c;
}
