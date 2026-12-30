// GATE SET: painted sheets (canvas, deterministic, seeded). Every sheet is the texture of a PHYSICAL object: the carved tax board, the painted OPEN sign,
// the stone plaque (built ONLY when the reveal time is reached), the dirt road, the velvet cushion, the stone grain. No flat overlays anywhere.
import * as THREE from 'three';
import { rng } from '../../engine/util';

const SERIF = '"Caladea","Bitstream Charter","DejaVu Serif",serif';
const SANS = '"Inter","DejaVu Sans",sans-serif';
export const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const toTex = (c: HTMLCanvasElement, srgb = true, repeat = false, aniso = 16) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
type G = CanvasRenderingContext2D;

/** vertical planks with grain, knots, nail heads; returns nothing (draws into g) */
function planks(g: G, W: number, H: number, seed: number, base: [number, number, number], n: number, vertical = true) {
  const r = rng(seed);
  const pw = (vertical ? W : H) / n;
  for (let i = 0; i < n; i++) {
    const k = 0.86 + r() * 0.26, col = `rgb(${Math.round(base[0] * k)},${Math.round(base[1] * k)},${Math.round(base[2] * k)})`;
    g.fillStyle = col;
    if (vertical) g.fillRect(i * pw, 0, pw + 1, H); else g.fillRect(0, i * pw, W, pw + 1);
    // grain lines
    for (let j = 0; j < 22; j++) {
      const off = r() * pw, a = 0.05 + r() * 0.1;
      g.strokeStyle = r() > 0.5 ? `rgba(60,30,10,${a})` : `rgba(255,225,170,${a * 0.8})`; g.lineWidth = 1 + r() * 1.6;
      g.beginPath();
      if (vertical) { let x = i * pw + off; g.moveTo(x, 0); for (let y = 0; y <= H; y += 40) { x += (r() - 0.5) * 2.2; g.lineTo(x, y); } }
      else { let y = i * pw + off; g.moveTo(0, y); for (let x = 0; x <= W; x += 40) { y += (r() - 0.5) * 2.2; g.lineTo(x, y); } }
      g.stroke();
    }
    // knot
    if (r() < 0.55) {
      const kx = vertical ? i * pw + pw * (0.3 + r() * 0.4) : r() * W, ky = vertical ? r() * H : i * pw + pw * (0.3 + r() * 0.4);
      for (let q = 3; q >= 0; q--) { g.strokeStyle = `rgba(50,24,8,${0.18 + q * 0.06})`; g.lineWidth = 2; g.beginPath(); g.ellipse(kx, ky, (4 + q * 5) * (vertical ? 0.8 : 1.5), (4 + q * 5) * (vertical ? 1.5 : 0.8), 0, 0, 7); g.stroke(); }
    }
    // seam
    g.fillStyle = 'rgba(30,14,4,0.55)';
    if (vertical) g.fillRect(i * pw - 1, 0, 3, H); else g.fillRect(0, i * pw - 1, W, 3);
  }
}

/** carved lettering: dark recess, light lower-right lip, soft upper-left inner shadow; also writes the bump (dark = deep) */
function carve(g: G, b: G, text: string, x: number, y: number, size: number, o: { font?: string; weight?: string; align?: CanvasTextAlign; track?: number; maxW?: number } = {}) {
  let fs = size;
  const font = (s: number) => `${o.weight ?? 'bold'} ${s}px ${o.font ?? SERIF}`;
  g.font = font(fs);
  if (o.maxW) while (g.measureText(text).width > o.maxW && fs > 10) { fs -= 2; g.font = font(fs); }
  b.font = g.font; g.textAlign = b.textAlign = o.align ?? 'center'; g.textBaseline = b.textBaseline = 'middle';
  const d = Math.max(2, fs * 0.045);
  g.fillStyle = 'rgba(255,226,170,0.55)'; g.fillText(text, x + d, y + d * 1.2);
  g.fillStyle = 'rgba(20,8,2,0.5)'; g.fillText(text, x - d * 0.5, y - d * 0.6);
  g.fillStyle = '#2a1407'; g.fillText(text, x, y);
  b.fillStyle = '#000'; b.fillText(text, x, y);
}
const bumpBase = (b: G, W: number, H: number) => { b.fillStyle = '#bcbcbc'; b.fillRect(0, 0, W, H); };

/** a carved coin: ring + dent */
function carveCoin(g: G, b: G, x: number, y: number, rad: number) {
  g.fillStyle = 'rgba(255,226,170,0.5)'; g.beginPath(); g.arc(x + 2.5, y + 3, rad, 0, 7); g.fill();
  g.fillStyle = '#2a1407'; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  g.fillStyle = '#7a4a1c'; g.beginPath(); g.arc(x, y, rad * 0.78, 0, 7); g.fill();
  g.fillStyle = '#2a1407'; g.font = `bold ${rad * 1.15}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', x, y + 1);
  b.fillStyle = '#000'; b.beginPath(); b.arc(x, y, rad, 0, 7); b.fill(); b.fillStyle = '#555'; b.beginPath(); b.arc(x, y, rad * 0.78, 0, 7); b.fill();
}

/** the carved wooden TAX BOARD (1.7 x 2.1 m, arched top); returns map + bump canvases. Text is physical (carved into the planks). Safe words only. */
export function paintTaxBoard(W = 1024, H = 1264) {
  const c = mk(W, H), b = mk(W, H), g = c.getContext('2d')!, bg = b.getContext('2d')!;
  bumpBase(bg, W, H);
  planks(g, W, H, 11, [150, 100, 58], 5);
  // darker framed border (raised frame: lighter in the bump)
  g.strokeStyle = '#3a1f0c'; g.lineWidth = 30; g.strokeRect(28, 28, W - 56, H - 56);
  g.strokeStyle = 'rgba(255,214,150,0.28)'; g.lineWidth = 5; g.strokeRect(46, 46, W - 92, H - 92);
  bg.strokeStyle = '#eee'; bg.lineWidth = 30; bg.strokeRect(28, 28, W - 56, H - 56);
  // heading plate (slightly darker plank band)
  carve(g, bg, 'TAX:', W / 2, 150, 120, { maxW: 800 });
  carve(g, bg, '9 GOLD', W / 2, 290, 170, { maxW: 800 });
  carve(g, bg, 'PER SACK!', W / 2, 410, 118, { maxW: 800 });
  g.strokeStyle = '#2a1407'; g.lineWidth = 8; g.beginPath(); g.moveTo(130, 488); g.lineTo(W - 130, 488); g.stroke(); bg.strokeStyle = '#000'; bg.lineWidth = 8; bg.beginPath(); bg.moveTo(130, 488); bg.lineTo(W - 130, 488); bg.stroke();
  carveCoin(g, bg, 150, 150, 52); carveCoin(g, bg, W - 150, 150, 52);
  carve(g, bg, 'PEPPER  x10', W / 2, 590, 100, { maxW: 800 });
  const rows: [string, string][] = [['CLOVES', '8'], ['CUMIN', '6'], ['SAFFRON', '20'], ['CINNAMON', '9']];
  rows.forEach(([n, p], i) => {
    const y = 700 + i * 98;
    carve(g, bg, n, 140, y, 70, { align: 'left', weight: '600' }); carve(g, bg, p, W - 150, y, 78, { align: 'right' });
    g.fillStyle = '#2a1407'; for (let x = 470; x < 780; x += 24) { g.beginPath(); g.arc(x, y + 14, 3.5, 0, 7); g.fill(); bg.fillStyle = '#000'; bg.beginPath(); bg.arc(x, y + 14, 3.5, 0, 7); bg.fill(); }
  });
  carve(g, bg, 'NO HAGGLING!', W / 2, 1130, 78, { maxW: 820, weight: '800' });
  // nails
  for (const [x, y] of [[80, 80], [W - 80, 80], [80, H - 80], [W - 80, H - 80], [W / 2, 74]] as [number, number][]) { g.fillStyle = '#1f1a1a'; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x - 3, y - 3, 4, 0, 7); g.fill(); }
  return { map: c, bump: b };
}

/** the friendly painted OPEN / DISCOUNT SPICE sign (1.7 x 1.45 m, simple plank board) */
export function paintOpenSign(W = 1024, H = 880) {
  const c = mk(W, H), g = c.getContext('2d')!, r = rng(23);
  planks(g, W, H, 31, [236, 205, 140], 4, false);
  // soft warm wash so it reads as bright paint, not raw wood
  g.fillStyle = 'rgba(255,244,205,0.55)'; g.fillRect(0, 0, W, H);
  planks(g, W, H, 31, [236, 205, 140], 4, false); g.globalAlpha = 0.22; g.globalAlpha = 1;
  g.fillStyle = 'rgba(255,246,214,0.62)'; g.fillRect(0, 0, W, H);
  // seams again, lightly
  g.fillStyle = 'rgba(120,76,36,0.45)'; for (let i = 1; i < 4; i++) g.fillRect(0, (H / 4) * i - 1, W, 3);
  // border: green scallops + red band
  g.strokeStyle = '#2f8a46'; g.lineWidth = 34; g.strokeRect(24, 24, W - 48, H - 48);
  g.strokeStyle = '#fff6dc'; g.lineWidth = 8; g.strokeRect(44, 44, W - 88, H - 88);
  const paintText = (t: string, x: number, y: number, s: number, fill: string, stroke: string, maxW: number) => {
    let fs = s; g.font = `900 ${fs}px ${SANS}`; while (g.measureText(t).width > maxW && fs > 12) { fs -= 2; g.font = `900 ${fs}px ${SANS}`; }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = stroke; g.lineWidth = fs * 0.2; g.strokeText(t, x, y + fs * 0.05); g.fillStyle = fill; g.fillText(t, x, y);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.save(); g.beginPath(); g.rect(x - 600, y - fs * 0.6, 1200, fs * 0.4); g.clip(); g.fillText(t, x, y - 3); g.restore();
  };
  paintText('OPEN!', W / 2, 250, 330, '#2fa24f', '#12502a', 820);
  paintText('DISCOUNT', W / 2, 520, 150, '#d6362a', '#6b140e', 800);
  paintText('SPICE', W / 2, 668, 150, '#d6362a', '#6b140e', 800);
  // smiling pepper doodles in the corners
  const pepper = (x: number, y: number, rot: number) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = '#c8281e'; g.strokeStyle = '#5a0e0a'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(-28, -30); g.bezierCurveTo(40, -44, 52, 40, -10, 78); g.bezierCurveTo(-34, 60, -50, 10, -28, -30); g.fill(); g.stroke();
    g.fillStyle = '#2f8a46'; g.beginPath(); g.moveTo(-28, -30); g.lineTo(-48, -52); g.lineTo(-16, -48); g.lineTo(2, -62); g.lineTo(0, -34); g.fill(); g.stroke();
    g.fillStyle = '#3a0a06'; g.beginPath(); g.arc(-4, 8, 5, 0, 7); g.arc(16, 12, 5, 0, 7); g.fill();
    g.strokeStyle = '#3a0a06'; g.lineWidth = 5; g.beginPath(); g.arc(8, 22, 12, 0.15, 2.9); g.stroke();
    g.restore();
  };
  pepper(130, 770, -0.3); pepper(W - 130, 770, 0.3);
  // little stars
  g.fillStyle = '#ffcf33'; g.strokeStyle = '#8a5a00'; g.lineWidth = 5;
  for (const [x, y, s] of [[130, 190, 38], [W - 130, 190, 38], [W - 110, 400, 26]] as [number, number, number][]) {
    g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 - 1.57, rr = i % 2 ? s * 0.45 : s; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); g.stroke();
  }
  // nail heads + paint chips
  for (const [x, y] of [[84, 84], [W - 84, 84], [84, H - 84], [W - 84, H - 84]] as [number, number][]) { g.fillStyle = '#4a3a30'; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); }
  for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(150,100,50,0.18)'; g.fillRect(r() * W, r() * H, 3 + r() * 9, 2 + r() * 4); }
  return c;
}

/** the heavy carved STONE PLAQUE (3.4 x 2.0 m): ONLY called when the reveal time is reached. Dark weathered stone, deep-cut gold-leaf lettering. */
export function paintPlaque(W = 1700, H = 1000) {
  const c = mk(W, H), b = mk(W, H), g = c.getContext('2d')!, bg = b.getContext('2d')!, r = rng(1453);
  g.fillStyle = '#6f6454'; g.fillRect(0, 0, W, H); bumpBase(bg, W, H);
  for (let i = 0; i < 3400; i++) { const x = r() * W, y = r() * H, s = 1 + r() * 3.4; g.fillStyle = r() > 0.5 ? 'rgba(30,24,18,0.16)' : 'rgba(255,240,210,0.13)'; g.fillRect(x, y, s, s); }
  for (let i = 0; i < 46; i++) { const x = r() * W, y = r() * H, rr = 60 + r() * 220, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, r() > 0.5 ? 'rgba(40,32,24,0.18)' : 'rgba(255,238,205,0.14)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  g.strokeStyle = '#3d352a'; g.lineWidth = 26; g.strokeRect(34, 34, W - 68, H - 68); bg.strokeStyle = '#2a2a2a'; bg.lineWidth = 26; bg.strokeRect(34, 34, W - 68, H - 68);
  g.strokeStyle = '#d4a944'; g.lineWidth = 7; g.strokeRect(66, 66, W - 132, H - 132); bg.strokeStyle = '#555'; bg.lineWidth = 7; bg.strokeRect(66, 66, W - 132, H - 132);
  const stone = (t: string, y: number, s: number, maxW: number) => {
    let fs = s; g.font = `bold ${fs}px ${SERIF}`; while (g.measureText(t).width > maxW && fs > 12) { fs -= 2; g.font = `bold ${fs}px ${SERIF}`; }
    g.textAlign = bg.textAlign = 'center'; g.textBaseline = bg.textBaseline = 'middle'; bg.font = g.font;
    const d = Math.max(3, fs * 0.04);
    g.fillStyle = 'rgba(255,240,205,0.55)'; g.fillText(t, W / 2 + d, y + d * 1.4);
    g.fillStyle = 'rgba(15,10,5,0.7)'; g.fillText(t, W / 2 - d * 0.7, y - d * 0.8);
    const gr = g.createLinearGradient(0, y - fs * 0.5, 0, y + fs * 0.5); gr.addColorStop(0, '#f3d27a'); gr.addColorStop(0.5, '#d9a93a'); gr.addColorStop(1, '#a87a1e');
    g.fillStyle = gr; g.fillText(t, W / 2, y);
    bg.fillStyle = '#000'; bg.fillText(t, W / 2, y);
  };
  stone('OTTOMAN EMPIRE', 350, 200, 1440);
  const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(212,169,68,0)'); gr.addColorStop(0.5, 'rgba(230,190,90,1)'); gr.addColorStop(1, 'rgba(212,169,68,0)'); g.fillStyle = gr; g.fillRect(260, 505, W - 520, 12);
  bg.fillStyle = '#222'; bg.fillRect(260, 505, W - 520, 12);
  stone('CONSTANTINOPLE', 690, 176, 1500);
  return { map: c, bump: b };
}

/** the dirt road tile (4 m): ruts run along u (x), pebbles, tufts; tileable */
export function paintDirt(N = 1024) {
  const c = mk(N, N), g = c.getContext('2d')!, r = rng(5);
  g.fillStyle = '#a98456'; g.fillRect(0, 0, N, N);
  const wrapRect = (x: number, y: number, w: number, h: number, fill: string) => { g.fillStyle = fill; for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) g.fillRect(x + dx, y + dy, w, h); };
  for (let i = 0; i < 90; i++) { const x = r() * N, y = r() * N, rr = 40 + r() * 140, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, r() > 0.5 ? 'rgba(100,70,36,0.3)' : 'rgba(236,206,146,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.save(); g.translate(dx, dy); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); g.restore(); } }
  // two wheel ruts (dark, with lighter ridge between and outside)
  for (const cy of [0.27, 0.73]) {
    const y0 = cy * N;
    for (let k = 0; k < 3; k++) wrapRect(0, y0 - 40 + k * 4, N, 80 - k * 8, `rgba(${90 - k * 10},${62 - k * 8},${34 - k * 6},${0.2 + k * 0.1})`);
    wrapRect(0, y0 - 52, N, 6, 'rgba(250,224,168,0.35)'); wrapRect(0, y0 + 46, N, 6, 'rgba(250,224,168,0.3)');
  }
  wrapRect(0, 0.5 * N - 22, N, 44, 'rgba(95,120,60,0.2)'); // grass strip between the ruts
  for (let i = 0; i < 700; i++) { const x = r() * N, y = r() * N, s = 2 + r() * 6; g.fillStyle = r() > 0.5 ? `rgba(110,92,70,${0.35 + r() * 0.3})` : `rgba(235,214,170,${0.3 + r() * 0.3})`; for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.beginPath(); g.ellipse(x + dx, y + dy, s, s * 0.7, r() * 3, 0, 7); g.fill(); } }
  return c;
}
export function paintDirtBump(N = 1024) {
  const c = mk(N, N), g = c.getContext('2d')!, r = rng(5);
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, N, N);
  for (const cy of [0.27, 0.73]) { const y0 = cy * N; const gr = g.createLinearGradient(0, y0 - 46, 0, y0 + 46); gr.addColorStop(0, '#9a9a9a'); gr.addColorStop(0.25, '#555'); gr.addColorStop(0.75, '#555'); gr.addColorStop(1, '#9a9a9a'); g.fillStyle = gr; g.fillRect(0, y0 - 46, N, 92); }
  for (let i = 0; i < 700; i++) { const x = r() * N, y = r() * N, s = 2 + r() * 6; g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.3})`; for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.beginPath(); g.ellipse(x + dx, y + dy, s, s * 0.7, 0, 0, 7); g.fill(); } }
  return c;
}

/** a soft noise mask for the cobbled apron's irregular edge (alpha test) */
export function paintApronMask(W = 512, H = 512) {
  const c = mk(W, H), g = c.getContext('2d')!, r = rng(9);
  const im = g.createImageData(W, H);
  const f = (x: number, y: number) => { const u = x / W, v = y / H; const edge = Math.min(u, 1 - u) * 2.0; const edgeV = Math.min(v, 1 - v) * 2.0; return Math.min(edge * 0 + 1, 1) * (0.5 + 0.5 * Math.sin(u * 40 + Math.sin(v * 13) * 2)) * 0 + Math.min(1, Math.min(edge, edgeV) * 5); };
  const n: number[] = []; for (let i = 0; i < 400; i++) n.push(r());
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const wob = 0.045 * Math.sin(u * 61 + 1) + 0.03 * Math.sin(u * 157 + 2) + 0.03 * Math.sin(v * 83 + 4) + 0.02 * Math.sin(v * 211);
    const d = Math.min(u, 1 - u, v, 1 - v) - 0.05 - wob * 0.6;
    const a = d > 0 ? 255 : 0; const i = (y * W + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = a; im.data[i + 3] = 255;
  }
  void f; void n;
  g.putImageData(im, 0, 0);
  return c;
}

/** grain / strata for stone (greyscale-ish multiply), tileable */
export function paintGrain(N = 256) {
  const c = mk(N, N), g = c.getContext('2d')!, r = rng(77);
  g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 1800; i++) { const x = r() * N, y = r() * N, s = 1 + r() * 2.6; g.fillStyle = r() > 0.5 ? `rgba(60,50,40,${0.05 + r() * 0.1})` : `rgba(255,255,255,${0.1 + r() * 0.15})`; for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) g.fillRect(x + dx, y + dy, s, s); }
  for (let i = 0; i < 18; i++) { const y = r() * N; g.strokeStyle = `rgba(80,70,60,${0.04 + r() * 0.05})`; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(N * 0.3, y + (r() - 0.5) * 12, N * 0.7, y + (r() - 0.5) * 12, N, y + (r() - 0.5) * 6); g.stroke(); }
  return c;
}

/** striped red/white barrier pole (stripes run along v = the cylinder axis) */
export function paintStripes(N = 512) {
  const c = mk(64, N), g = c.getContext('2d')!, r = rng(3);
  const n = 14;
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#f3ead6' : '#c9322a'; g.fillRect(0, (i * N) / n, 64, N / n + 1); }
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(70,40,20,${0.04 + r() * 0.08})`; g.fillRect(r() * 64, r() * N, 1, 2 + r() * 14); }
  g.fillStyle = 'rgba(60,30,10,0.35)'; for (let i = 0; i <= n; i++) g.fillRect(0, (i * N) / n - 1, 64, 2);
  return c;
}

/** striped pennant (plain colours, NO symbols) */
export function paintPennant() {
  const c = mk(256, 128), g = c.getContext('2d')!;
  const cols = ['#b8302a', '#f0d9a0', '#b8302a', '#f0d9a0', '#b8302a'];
  cols.forEach((k, i) => { g.fillStyle = k; g.fillRect(0, (i * 128) / 5, 256, 128 / 5 + 1); });
  return c;
}
/** a hanging cloth for the plaque (dusty canvas, creased); the plaque's tarp */
export function paintTarp() {
  const c = mk(256, 256), g = c.getContext('2d')!, r = rng(61);
  g.fillStyle = '#d9cfb6'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) { const x = r() * 256; g.strokeStyle = `rgba(110,92,64,${0.10 + r() * 0.12})`; g.lineWidth = 2 + r() * 4; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 14, 80, x - 14, 170, x + 4, 256); g.stroke(); }
  for (let i = 0; i < 240; i += 3) { g.fillStyle = 'rgba(120,100,70,0.07)'; g.fillRect(i, 0, 1, 256); g.fillRect(0, i, 256, 1); }
  for (let i = 0; i < 500; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,250,235,0.14)' : 'rgba(80,60,30,0.1)'; g.fillRect(r() * 256, r() * 256, 2, 2); }
  return c;
}
