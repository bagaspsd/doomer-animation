// Procedural canvas art for the 2026 room: modern wall prints, royal oil portraits, the monitor, the keyboard and the phone screen.
// Everything is drawn from scratch with Canvas2D (flat cel shapes: base + shade band + highlight), seeded, no external images.
// Text appears ONLY as the phone's / monitor's own screen content, on plaques, or on a print's own label.
import * as THREE from 'three';
import { canvasTex, roundRect } from '../../engine/kit/interiors_geo';

type G = CanvasRenderingContext2D;
const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const lin = (g: G, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
  const q = g.createLinearGradient(x0, y0, x1, y1);
  for (const [t, c] of stops) q.addColorStop(t, c);
  return q;
};
const ell = (g: G, x: number, y: number, rx: number, ry: number, fill: string, rot = 0) => {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  g.fill();
};
const INK = '#1d1626';

// ====================================================================== modern wall prints (normal variant)
export type PrintKind = 'city' | 'mountain' | 'synth' | 'space' | 'beach' | 'arches';
export function printTex(kind: PrintKind, w = 512, h = 640, seed = 3) {
  return canvasTex(w, h, (g, W, H) => {
    const r = rng(seed * 31 + kind.length);
    if (kind === 'city') {
      g.fillStyle = lin(g, 0, 0, 0, H, [[0, '#2a2f7a'], [0.5, '#a84a8c'], [0.8, '#ff9a6a'], [1, '#ffd08a']]);
      g.fillRect(0, 0, W, H);
      ell(g, W * 0.68, H * 0.52, W * 0.09, W * 0.09, '#fff0c8');
      for (let i = 0; i < 9; i++) {
        const bw = W * (0.09 + r() * 0.07), bx = (i / 9) * W * 1.05 - 8, bh = H * (0.22 + r() * 0.32);
        g.fillStyle = i % 2 ? '#241a4a' : '#31225e';
        g.fillRect(bx, H - bh, bw, bh);
        g.fillStyle = '#ffd27a';
        for (let y = H - bh + 14; y < H - 14; y += 22) for (let x = bx + 8; x < bx + bw - 10; x += 16) if (r() < 0.38) g.fillRect(x, y, 8, 11);
      }
    } else if (kind === 'mountain') {
      g.fillStyle = lin(g, 0, 0, 0, H, [[0, '#1c3a78'], [0.55, '#f08a7a'], [1, '#ffd9a0']]);
      g.fillRect(0, 0, W, H);
      ell(g, W * 0.5, H * 0.46, W * 0.13, W * 0.13, '#fff3d0');
      const ridge = (base: number, amp: number, col: string, sd: number) => {
        const q = rng(sd);
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(0, H);
        let y = base;
        for (let x = 0; x <= W; x += 26) { y = base - amp * (0.4 + 0.6 * q()); g.lineTo(x, y); }
        g.lineTo(W, H);
        g.fill();
      };
      ridge(H * 0.62, 150, '#8a5a9c', 5); ridge(H * 0.74, 130, '#4a3a86', 9); ridge(H * 0.88, 110, '#241c52', 13);
    } else if (kind === 'synth') {
      g.fillStyle = lin(g, 0, 0, 0, H, [[0, '#12063a'], [0.55, '#7a1fa8'], [1, '#ff4f9a']]);
      g.fillRect(0, 0, W, H);
      const cy = H * 0.55;
      g.save();
      g.beginPath(); g.arc(W / 2, cy, W * 0.3, 0, Math.PI * 2); g.clip();
      g.fillStyle = lin(g, 0, cy - W * 0.3, 0, cy + W * 0.3, [[0, '#ffe45e'], [1, '#ff3d8b']]);
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#7a1fa8';
      for (let i = 0; i < 6; i++) g.fillRect(0, cy + i * 24 - 8, W, 3 + i * 2.6);
      g.restore();
      g.fillStyle = '#12063a'; g.fillRect(0, cy + W * 0.3 - 6, W, H);
      g.strokeStyle = '#5ee8ff'; g.lineWidth = 2.5;
      for (let i = -8; i <= 8; i++) { g.beginPath(); g.moveTo(W / 2 + i * 12, cy + W * 0.3 - 6); g.lineTo(W / 2 + i * 90, H); g.stroke(); }
      for (let i = 1; i < 7; i++) { const y = cy + W * 0.3 - 6 + (i * i) * 5.4; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    } else if (kind === 'space') {
      g.fillStyle = lin(g, 0, 0, W, H, [[0, '#070b2e'], [1, '#2b1560']]);
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff';
      for (let i = 0; i < 90; i++) g.fillRect(r() * W, r() * H, 2 + r() * 2.5, 2 + r() * 2.5);
      ell(g, W * 0.38, H * 0.42, W * 0.26, W * 0.26, '#e8934a');
      g.save(); g.beginPath(); g.arc(W * 0.38, H * 0.42, W * 0.26, 0, Math.PI * 2); g.clip();
      ell(g, W * 0.52, H * 0.5, W * 0.26, W * 0.26, '#a24c52'); // night side
      g.fillStyle = '#f7c07a'; g.fillRect(0, H * 0.36, W, 14); g.fillRect(0, H * 0.46, W, 22);
      g.restore();
      g.strokeStyle = '#d8d0ff'; g.lineWidth = 9; g.beginPath(); g.ellipse(W * 0.38, H * 0.42, W * 0.4, W * 0.08, -0.35, Math.PI, Math.PI * 2); g.stroke();
      ell(g, W * 0.76, H * 0.72, W * 0.07, W * 0.07, '#9ad8ff');
    } else if (kind === 'beach') {
      g.fillStyle = lin(g, 0, 0, 0, H, [[0, '#6fc1ff'], [0.52, '#ffd9b0'], [0.52, '#2e9bd0'], [1, '#165a9a']]);
      g.fillRect(0, 0, W, H);
      ell(g, W * 0.75, H * 0.3, W * 0.07, W * 0.07, '#fffbe0');
      g.fillStyle = '#f2d9a0'; g.beginPath(); g.moveTo(0, H); g.lineTo(0, H * 0.82); g.quadraticCurveTo(W * 0.5, H * 0.7, W, H * 0.86); g.lineTo(W, H); g.fill();
      g.strokeStyle = '#5a3a1e'; g.lineWidth = 9; g.beginPath(); g.moveTo(W * 0.2, H * 0.86); g.quadraticCurveTo(W * 0.26, H * 0.6, W * 0.32, H * 0.42); g.stroke();
      g.fillStyle = '#2f9a52';
      for (let i = 0; i < 6; i++) { const a = -0.4 + i * 0.5; g.beginPath(); g.moveTo(W * 0.32, H * 0.42); g.quadraticCurveTo(W * 0.32 + Math.cos(a) * 60, H * 0.36 + Math.sin(a) * 30 - 30, W * 0.32 + Math.cos(a) * 120, H * 0.42 + Math.sin(a) * 60 + 20); g.quadraticCurveTo(W * 0.32 + Math.cos(a) * 60, H * 0.42 + Math.sin(a) * 30, W * 0.32, H * 0.42); g.fill(); }
    } else {
      g.fillStyle = '#f1e4cc'; g.fillRect(0, 0, W, H);
      const cols = ['#d85a3a', '#2f6f8a', '#e9b44c', '#3d4a8a'];
      for (let i = 0; i < 4; i++) {
        const x = W * (0.12 + i * 0.2), top = H * (0.22 + (i % 2) * 0.08);
        g.fillStyle = cols[i];
        g.beginPath(); g.moveTo(x, H * 0.85); g.lineTo(x, top + W * 0.09); g.arc(x + W * 0.09, top + W * 0.09, W * 0.09, Math.PI, 0); g.lineTo(x + W * 0.18, H * 0.85); g.fill();
      }
      ell(g, W * 0.5, H * 0.14, W * 0.07, W * 0.07, '#d85a3a');
    }
    // a soft print-light gradient so the cel bands read, not a flat swatch
    g.fillStyle = lin(g, 0, 0, W, H, [[0, 'rgba(255,255,255,0.10)'], [0.5, 'rgba(255,255,255,0)'], [1, 'rgba(10,0,40,0.18)']]);
    g.fillRect(0, 0, W, H);
  });
}

// ====================================================================== royal portraits (altered variant)
export type RoyalKind = 'king' | 'queen' | 'emperor' | 'tsar' | 'sultan';
const GOLD = ['#f6d36a', '#d6a63a', '#8a5a1c'];
function crown(g: G, cx: number, y: number, w: number, kind: 'king' | 'queen' | 'emperor' | 'tsar') {
  const h = w * 0.42;
  // velvet cap (red) rising behind the band
  g.fillStyle = '#8a1f2e';
  g.beginPath(); g.moveTo(cx - w * 0.44, y); g.quadraticCurveTo(cx - w * 0.5, y - h * 1.5, cx, y - h * 1.55); g.quadraticCurveTo(cx + w * 0.5, y - h * 1.5, cx + w * 0.44, y); g.fill();
  g.fillStyle = '#b02a3c'; g.beginPath(); g.moveTo(cx - w * 0.44, y); g.quadraticCurveTo(cx - w * 0.5, y - h * 1.5, cx - w * 0.05, y - h * 1.55); g.quadraticCurveTo(cx - w * 0.3, y - h * 0.8, cx - w * 0.2, y); g.fill();
  // arches (meeting at the top) for emperor / king / tsar
  g.strokeStyle = GOLD[1]; g.lineWidth = w * 0.045; g.lineCap = 'round';
  if (kind !== 'queen') {
    g.beginPath(); g.moveTo(cx - w * 0.42, y - h * 0.55); g.quadraticCurveTo(cx - w * 0.2, y - h * 1.95, cx, y - h * 1.75); g.stroke();
    g.beginPath(); g.moveTo(cx + w * 0.42, y - h * 0.55); g.quadraticCurveTo(cx + w * 0.2, y - h * 1.95, cx, y - h * 1.75); g.stroke();
    ell(g, cx, y - h * 1.82, w * 0.06, w * 0.06, GOLD[0]);
    g.fillStyle = GOLD[0]; g.fillRect(cx - w * 0.012, y - h * 2.18, w * 0.024, w * 0.16); g.fillRect(cx - w * 0.055, y - h * 2.08, w * 0.11, w * 0.024); // cross
  }
  // fleurons
  g.fillStyle = GOLD[0];
  const n = kind === 'queen' ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const x = cx - w * 0.46 + (i / (n - 1)) * w * 0.92;
    const mid = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2);
    const th = h * (kind === 'queen' ? 0.7 : 0.55) * (1 - mid * 0.35);
    g.beginPath(); g.moveTo(x - w * 0.055, y - h * 0.3); g.quadraticCurveTo(x - w * 0.07, y - h * 0.3 - th * 0.6, x, y - h * 0.3 - th); g.quadraticCurveTo(x + w * 0.07, y - h * 0.3 - th * 0.6, x + w * 0.055, y - h * 0.3); g.fill();
    ell(g, x, y - h * 0.3 - th - w * 0.018, w * 0.022, w * 0.022, '#fff6dc');
  }
  // the band: gold base with a shade strip and jewels
  g.fillStyle = lin(g, 0, y - h * 0.3, 0, y + h * 0.15, [[0, GOLD[0]], [0.55, GOLD[1]], [1, GOLD[2]]]);
  roundRect(g, cx - w * 0.47, y - h * 0.32, w * 0.94, h * 0.5, 6); g.fill();
  g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke();
  const jew = ['#d02a3e', '#2a6fd0', '#2fa862', '#d02a3e', '#2a6fd0'];
  for (let i = 0; i < 5; i++) { const x = cx - w * 0.36 + i * w * 0.18; ell(g, x, y - h * 0.07, w * 0.045, w * 0.055, jew[i]); ell(g, x - w * 0.012, y - h * 0.1, w * 0.014, w * 0.014, 'rgba(255,255,255,0.8)'); }
  for (let i = 0; i < 14; i++) ell(g, cx - w * 0.43 + i * w * 0.0665, y + h * 0.1, w * 0.012, w * 0.012, '#fff6dc');
  // ermine rim
  g.fillStyle = '#f4eee2'; roundRect(g, cx - w * 0.5, y + h * 0.16, w, h * 0.24, 9); g.fill();
  g.fillStyle = INK;
  for (let i = 0; i < 9; i++) { g.beginPath(); const x = cx - w * 0.44 + i * w * 0.11; g.ellipse(x, y + h * 0.29, w * 0.012, w * 0.03, 0, 0, Math.PI * 2); g.fill(); }
}
function ermineCollar(g: G, cx: number, y: number, w: number, h: number, seed: number) {
  const r = rng(seed);
  g.fillStyle = '#f3ecdf';
  g.beginPath(); g.moveTo(cx - w * 0.52, y + h * 0.35); g.quadraticCurveTo(cx - w * 0.4, y - h * 0.12, cx, y - h * 0.08); g.quadraticCurveTo(cx + w * 0.4, y - h * 0.12, cx + w * 0.52, y + h * 0.35); g.quadraticCurveTo(cx, y + h * 0.5, cx - w * 0.52, y + h * 0.35); g.fill();
  g.fillStyle = 'rgba(120,110,160,0.35)'; g.beginPath(); g.moveTo(cx + w * 0.1, y - h * 0.05); g.quadraticCurveTo(cx + w * 0.42, y - h * 0.1, cx + w * 0.52, y + h * 0.35); g.quadraticCurveTo(cx + w * 0.3, y + h * 0.32, cx + w * 0.1, y + h * 0.1); g.fill();
  g.fillStyle = INK;
  for (let i = 0; i < 26; i++) {
    const x = cx + (r() - 0.5) * w * 0.9, yy = y + h * 0.04 + r() * h * 0.34;
    g.beginPath(); g.moveTo(x, yy - 7); g.lineTo(x + 3.5, yy + 5); g.lineTo(x - 3.5, yy + 5); g.fill(); g.fillRect(x - 1.2, yy + 3, 2.4, 6);
  }
}
export function royalTex(kind: RoyalKind, w = 640, h = 832, seed = 1) {
  return canvasTex(w, h, (g, W, H) => {
    const r = rng(seed * 977 + kind.length * 13);
    const pal = {
      king: { bg: ['#4a1c34', '#9a3a58'], robe: ['#a31f34', '#6e1424', '#d84a58'], hair: '#8a8a94', face: ['#f2cdac', '#e2b08e'] },
      queen: { bg: ['#1c3c5e', '#4a86a8'], robe: ['#2a5fa8', '#1a3c74', '#5a8ad8'], hair: '#5a3a28', face: ['#f6d6bc', '#e8b898'] },
      emperor: { bg: ['#1f4a30', '#4f9068'], robe: ['#1f4a9a', '#142e66', '#4a78c8'], hair: '#6a5a4a', face: ['#f0caa6', '#dba886'] },
      tsar: { bg: ['#3a2a5c', '#7a5cb0'], robe: ['#2f7a4a', '#1c5030', '#58a878'], hair: '#9a7a54', face: ['#f2d0b4', '#e0ae90'] },
      sultan: { bg: ['#5a3818', '#b07a38'], robe: ['#c8a02a', '#8a6a12', '#f0d060'], hair: '#2a2024', face: ['#e6b88e', '#cf9a72'] },
    }[kind];
    // the dark oil-painting ground with a warm glow behind the head and a drape on one side
    g.fillStyle = pal.bg[0]; g.fillRect(0, 0, W, H);
    const rg = g.createRadialGradient(W * 0.5, H * 0.34, 10, W * 0.5, H * 0.34, W * 0.75);
    rg.addColorStop(0, pal.bg[1]); rg.addColorStop(1, pal.bg[0]);
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    g.fillStyle = lin(g, 0, 0, W * 0.3, 0, [[0, 'rgba(0,0,0,0.55)'], [0.4, 'rgba(0,0,0,0.15)'], [0.7, 'rgba(255,255,255,0.05)'], [1, 'rgba(0,0,0,0.3)']]);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 0.3, 0); g.quadraticCurveTo(W * 0.2, H * 0.4, W * 0.28, H); g.lineTo(0, H); g.fill();
    // a column / window frame on the right
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(W * 0.84, 0, W * 0.16, H);
    const cx = W * 0.5, headY = H * 0.36, headW = W * 0.21, headH = W * 0.265;
    // robe + shoulders
    g.fillStyle = pal.robe[1];
    g.beginPath(); g.moveTo(cx - W * 0.5, H); g.quadraticCurveTo(cx - W * 0.46, H * 0.62, cx - W * 0.2, H * 0.58); g.lineTo(cx + W * 0.2, H * 0.58); g.quadraticCurveTo(cx + W * 0.46, H * 0.62, cx + W * 0.5, H); g.fill();
    g.fillStyle = pal.robe[0];
    g.beginPath(); g.moveTo(cx - W * 0.5, H); g.quadraticCurveTo(cx - W * 0.46, H * 0.62, cx - W * 0.2, H * 0.58); g.lineTo(cx + W * 0.02, H * 0.58); g.quadraticCurveTo(cx - W * 0.06, H * 0.8, cx - W * 0.1, H); g.fill();
    g.strokeStyle = pal.robe[2]; g.lineWidth = 4; g.globalAlpha = 0.5;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(cx - W * (0.42 - i * 0.07), H); g.quadraticCurveTo(cx - W * (0.38 - i * 0.07), H * 0.74, cx - W * (0.2 - i * 0.02), H * 0.6); g.stroke(); }
    g.globalAlpha = 1;
    if (kind === 'emperor' || kind === 'tsar') {
      // gold-fringed epaulettes, a sash and a star
      g.fillStyle = GOLD[1]; ell(g, cx - W * 0.36, H * 0.66, W * 0.1, W * 0.04, GOLD[1], 0.35); ell(g, cx + W * 0.36, H * 0.66, W * 0.1, W * 0.04, GOLD[1], -0.35);
      g.strokeStyle = '#d8d2c6'; g.lineWidth = W * 0.05;
      g.beginPath(); g.moveTo(cx - W * 0.3, H * 0.62); g.lineTo(cx + W * 0.34, H); g.stroke();
      for (let i = 0; i < 3; i++) { const ox = cx + W * (0.14 + i * 0.08), oy = H * (0.82 + i * 0.05); ell(g, ox, oy, 11, 11, GOLD[0]); ell(g, ox, oy, 6, 6, '#c02a3a'); }
    }
    if (kind === 'sultan') { g.strokeStyle = '#2a8a6a'; g.lineWidth = 7; g.beginPath(); g.moveTo(cx - W * 0.3, H * 0.62); g.quadraticCurveTo(cx, H * 0.8, cx + W * 0.3, H * 0.62); g.stroke(); }
    // chain of office with a medallion
    g.strokeStyle = GOLD[1]; g.lineWidth = 6; g.setLineDash([9, 5]);
    g.beginPath(); g.moveTo(cx - W * 0.2, H * 0.6); g.quadraticCurveTo(cx, H * 0.84, cx + W * 0.2, H * 0.6); g.stroke(); g.setLineDash([]);
    if (kind !== 'emperor' && kind !== 'tsar') { ell(g, cx, H * 0.755, 22, 22, GOLD[0]); ell(g, cx, H * 0.755, 12, 12, '#2a6fd0'); }
    if (kind === 'king' || kind === 'queen' || kind === 'emperor') ermineCollar(g, cx, H * 0.55, W * 0.82, H * 0.12, seed + 4);
    // neck
    g.fillStyle = pal.face[1]; g.fillRect(cx - headW * 0.26, headY + headH * 0.7, headW * 0.52, H * 0.12);
    // hair behind the head (queen: swept up; others: sides)
    if (kind === 'queen') { ell(g, cx, headY - headH * 0.05, headW * 1.08, headH * 0.95, pal.hair); ell(g, cx - headW * 0.9, headY + headH * 0.4, headW * 0.22, headH * 0.5, pal.hair); ell(g, cx + headW * 0.9, headY + headH * 0.4, headW * 0.22, headH * 0.5, pal.hair); }
    else if (kind !== 'sultan') { ell(g, cx, headY + headH * 0.1, headW * 1.12, headH * 0.98, pal.hair); }
    // ears
    ell(g, cx - headW * 0.98, headY + headH * 0.28, headW * 0.12, headH * 0.17, pal.face[1]); ell(g, cx + headW * 0.98, headY + headH * 0.28, headW * 0.12, headH * 0.17, pal.face[1]);
    // head: base + shadow crescent on the right (cel, two tones)
    ell(g, cx, headY + headH * 0.28, headW, headH, pal.face[0]);
    g.save(); g.beginPath(); g.ellipse(cx, headY + headH * 0.28, headW, headH, 0, 0, Math.PI * 2); g.clip();
    ell(g, cx - headW * 0.42, headY + headH * 0.2, headW * 1.15, headH * 1.2, pal.face[1]);
    ell(g, cx - headW * 0.55, headY + headH * 0.22, headW * 1.15, headH * 1.2, pal.face[0]);
    g.restore();
    { // soft painted modelling over the two cel tones: warm light from the upper left, a cool shadow under the brow, jaw and nose
      g.save(); g.beginPath(); g.ellipse(cx, headY + headH * 0.28, headW, headH, 0, 0, Math.PI * 2); g.clip();
      const fg = g.createRadialGradient(cx - headW * 0.35, headY + headH * 0.05, 4, cx - headW * 0.2, headY + headH * 0.3, headW * 1.5);
      fg.addColorStop(0, 'rgba(255,238,214,0.34)'); fg.addColorStop(0.55, 'rgba(255,238,214,0)'); fg.addColorStop(1, 'rgba(90,40,70,0.32)');
      g.fillStyle = fg; g.fillRect(cx - headW * 1.2, headY - headH, headW * 2.4, headH * 3);
      g.fillStyle = 'rgba(120,60,70,0.16)'; g.beginPath(); g.ellipse(cx, headY + headH * 1.1, headW * 0.9, headH * 0.22, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.strokeStyle = INK; g.lineWidth = 3.2; g.beginPath(); g.ellipse(cx, headY + headH * 0.28, headW, headH, 0, 0, Math.PI * 2); g.stroke();
    // brows, eyes, nose, mouth
    const ey = headY + headH * 0.2, ex = headW * 0.42;
    for (const s of [-1, 1]) {
      g.strokeStyle = pal.hair === '#2a2024' ? '#1a1214' : '#4a3a30'; g.lineWidth = 5.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx + s * (ex + headW * 0.2), ey - headH * 0.13 - (s > 0 ? 3 : 0)); g.lineTo(cx + s * (ex - headW * 0.2), ey - headH * 0.11); g.stroke();
      ell(g, cx + s * ex, ey, headW * 0.19, headH * 0.075, '#fbf6ee');
      ell(g, cx + s * ex + 2, ey, headW * 0.085, headW * 0.085, kind === 'queen' ? '#3a7aa8' : '#4a3626');
      ell(g, cx + s * ex + 2, ey, headW * 0.04, headW * 0.04, INK);
      ell(g, cx + s * ex - 1, ey - 4, 3, 3, '#fff');
      g.strokeStyle = INK; g.lineWidth = 2.6; g.beginPath(); g.ellipse(cx + s * ex, ey, headW * 0.19, headH * 0.075, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
    }
    g.strokeStyle = pal.face[1]; g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx + headW * 0.03, ey + headH * 0.05); g.quadraticCurveTo(cx - headW * 0.1, ey + headH * 0.35, cx - headW * 0.08, ey + headH * 0.47); g.quadraticCurveTo(cx + headW * 0.05, ey + headH * 0.52, cx + headW * 0.16, ey + headH * 0.46); g.stroke();
    ell(g, cx + headW * 0.5, ey + headH * 0.38, headW * 0.13, headH * 0.07, 'rgba(210,90,90,0.22)'); ell(g, cx - headW * 0.5, ey + headH * 0.38, headW * 0.13, headH * 0.07, 'rgba(210,90,90,0.22)');
    const my = headY + headH * 0.84;
    if (kind === 'king' || kind === 'emperor' || kind === 'tsar' || kind === 'sultan') {
      // moustache (+ beard for the king / tsar), same hair tone
      const mh = pal.hair === '#8a8a94' ? '#d8d8e0' : pal.hair;
      g.fillStyle = mh;
      if (kind === 'king' || kind === 'tsar') { g.beginPath(); g.moveTo(cx - headW * 0.82, my - headH * 0.2); g.quadraticCurveTo(cx - headW * 0.9, my + headH * 0.5, cx, my + headH * 0.62); g.quadraticCurveTo(cx + headW * 0.9, my + headH * 0.5, cx + headW * 0.82, my - headH * 0.2); g.quadraticCurveTo(cx, my + headH * 0.12, cx - headW * 0.82, my - headH * 0.2); g.fill(); }
      g.beginPath(); g.moveTo(cx, my - headH * 0.1); g.quadraticCurveTo(cx - headW * 0.5, my - headH * 0.16, cx - headW * 0.62, my + headH * 0.03); g.quadraticCurveTo(cx - headW * 0.3, my + headH * 0.02, cx, my - headH * 0.0); g.quadraticCurveTo(cx + headW * 0.3, my + headH * 0.02, cx + headW * 0.62, my + headH * 0.03); g.quadraticCurveTo(cx + headW * 0.5, my - headH * 0.16, cx, my - headH * 0.1); g.fill();
      g.strokeStyle = INK; g.lineWidth = 2.2; g.stroke();
    }
    g.strokeStyle = kind === 'queen' ? '#a8404a' : '#7a3030'; g.lineWidth = 4.2;
    g.beginPath(); g.moveTo(cx - headW * 0.22, my + (kind === 'queen' ? 0 : headH * 0.07)); g.quadraticCurveTo(cx, my + headH * 0.08 + (kind === 'queen' ? 0 : headH * 0.08), cx + headW * 0.22, my + (kind === 'queen' ? 0 : headH * 0.07)); g.stroke();
    // headwear
    if (kind === 'sultan') {
      g.fillStyle = '#efe6d0'; g.beginPath(); g.ellipse(cx, headY - headH * 0.38, headW * 1.2, headH * 0.64, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(120,100,150,0.3)'; g.beginPath(); g.ellipse(cx + headW * 0.3, headY - headH * 0.34, headW * 0.9, headH * 0.55, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#b8ac90'; g.lineWidth = 3.5; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(cx, headY - headH * 0.35, headW * (0.5 + i * 0.12), Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      ell(g, cx, headY - headH * 0.12, 18, 18, '#2a8a6a'); ell(g, cx, headY - headH * 0.12, 9, 9, '#f0d060');
      g.strokeStyle = '#f4efe2'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx, headY - headH * 0.12); g.quadraticCurveTo(cx + headW * 0.5, headY - headH * 1.5, cx + headW * 0.15, headY - headH * 1.45); g.stroke();
    } else {
      crown(g, cx, headY - headH * 0.62, headW * 1.7, kind);
    }
    if (kind === 'queen') { g.fillStyle = '#f4efe2'; for (let i = 0; i < 9; i++) { const a = Math.PI * 0.18 + i * 0.2; ell(g, cx + Math.cos(a) * headW * 0.7, H * 0.595 + Math.sin(a) * H * 0.07, 8, 8, '#f4efe2'); } }
    // faint oil-paint brush strokes over the whole canvas (low alpha, so they do not shimmer)
    { const rb = rng(seed * 7 + 5); g.lineCap = 'round'; for (let i = 0; i < 260; i++) { const x = rb() * W, y = rb() * H, l = 20 + rb() * 50, a = -0.7 + rb() * 0.5; g.strokeStyle = rb() < 0.5 ? 'rgba(255,240,220,0.05)' : 'rgba(20,0,30,0.06)'; g.lineWidth = 3 + rb() * 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }
    // gilded canvas vignette + a little craquelure-free paint grain (kept quiet: it must not shimmer)
    const vg = g.createRadialGradient(W / 2, H * 0.45, W * 0.3, W / 2, H * 0.5, W * 0.9);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,0,20,0.28)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    void r;
  });
}
/** a royal coat of arms: quartered shield under a crown between laurel branches (for the small landscape slot) */
export function crestTex(w = 512, h = 320) {
  return canvasTex(w, h, (g, W, H) => {
    g.fillStyle = lin(g, 0, 0, W, H, [[0, '#4a1c34'], [1, '#2a1228']]); g.fillRect(0, 0, W, H);
    const rg = g.createRadialGradient(W / 2, H * 0.55, 10, W / 2, H * 0.55, W * 0.5); rg.addColorStop(0, 'rgba(255,200,120,0.28)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
    // laurel branches
    for (const sd of [-1, 1]) for (let i = 0; i < 9; i++) { const a = 0.25 + i * 0.2, x = W / 2 + sd * (Math.cos(a) * W * 0.27 + 10), y = H * 0.62 - Math.sin(a) * H * 0.42 + 38; g.save(); g.translate(x, y); g.rotate(sd * (-a + 1.2)); g.fillStyle = i % 2 ? '#4aa860' : '#6ac47e'; g.beginPath(); g.ellipse(0, 0, 8, 20, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    // shield
    const sx = W / 2, sy = H * 0.56, sw = W * 0.19, sh = H * 0.36;
    g.save(); g.beginPath(); g.moveTo(sx - sw, sy - sh); g.lineTo(sx + sw, sy - sh); g.lineTo(sx + sw, sy + sh * 0.1); g.quadraticCurveTo(sx + sw, sy + sh * 0.85, sx, sy + sh); g.quadraticCurveTo(sx - sw, sy + sh * 0.85, sx - sw, sy + sh * 0.1); g.closePath(); g.clip();
    g.fillStyle = '#c02a3e'; g.fillRect(sx - sw, sy - sh, sw, sh); g.fillStyle = '#e8c452'; g.fillRect(sx, sy - sh, sw, sh); g.fillStyle = '#2a5fa8'; g.fillRect(sx - sw, sy, sw, sh * 1.1); g.fillStyle = '#f2ecdc'; g.fillRect(sx, sy, sw, sh * 1.1);
    g.fillStyle = '#e8c452'; ell(g, sx - sw / 2, sy + sh * 0.45, sw * 0.28, sw * 0.28, '#e8c452'); g.fillStyle = '#c02a3e'; g.fillRect(sx + sw * 0.25, sy - sh * 0.8, sw * 0.5, sh * 0.5);
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.moveTo(sx - sw, sy - sh); g.lineTo(sx + sw, sy - sh); g.lineTo(sx + sw, sy + sh * 0.1); g.quadraticCurveTo(sx + sw, sy + sh * 0.85, sx, sy + sh); g.quadraticCurveTo(sx - sw, sy + sh * 0.85, sx - sw, sy + sh * 0.1); g.closePath(); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(sx, sy - sh); g.lineTo(sx, sy + sh); g.moveTo(sx - sw, sy); g.lineTo(sx + sw, sy); g.stroke();
    crown(g, sx, sy - sh - 6, sw * 1.6, 'king');
  });
}
export function plaqueTex(text: string, w = 256, h = 64) {
  return canvasTex(w, h, (g, W, H) => {
    g.fillStyle = lin(g, 0, 0, 0, H, [[0, '#f0d27a'], [0.5, '#c8962e'], [1, '#8a5a1c']]);
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#6a4210'; g.lineWidth = 3; g.strokeRect(4, 4, W - 8, H - 8);
    g.fillStyle = '#3a2208'; g.font = '800 26px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, W / 2, H / 2 + 1);
  });
}

// ====================================================================== screens
/** a dusk-lit video editor / desktop: coloured clips on a timeline, a preview pane and tiny code bars (no readable words) */
export function monitorTex(w = 1024, h = 600) {
  return canvasTex(w, h, (g, W, H) => {
    g.fillStyle = '#141224'; g.fillRect(0, 0, W, H);
    // preview
    g.fillStyle = lin(g, 0, 0, 0, H * 0.55, [[0, '#2a2f7a'], [0.6, '#c2587e'], [1, '#ffab72']]);
    roundRect(g, 24, 26, W * 0.58, H * 0.5, 12); g.fill();
    ell(g, W * 0.37, H * 0.38, 46, 46, '#ffe9b8');
    g.fillStyle = '#231a4e'; for (let i = 0; i < 8; i++) g.fillRect(24 + i * 62, H * 0.5 - 20 - ((i * 53) % 90), 54, H * 0.2 + ((i * 53) % 90));
    // inspector bars
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 3 === 0 ? '#5ee8ff' : '#6b6a9a'; roundRect(g, W * 0.64, 30 + i * 28, 60 + ((i * 37) % 160), 10, 5); g.fill(); g.fillStyle = '#3a3860'; roundRect(g, W * 0.64 + 230, 30 + i * 28, 70, 10, 5); g.fill(); }
    // timeline
    g.fillStyle = '#1d1a34'; g.fillRect(0, H * 0.62, W, H * 0.38);
    const cols = ['#5ee8ff', '#9b6bff', '#ff7ab0', '#ffd25e', '#5ee8ff'];
    for (let tr = 0; tr < 4; tr++) {
      let x = 20;
      for (let i = 0; i < 5; i++) { const cw = 60 + ((i * 97 + tr * 41) % 150); g.fillStyle = cols[(i + tr) % 5]; g.globalAlpha = 0.85; roundRect(g, x, H * 0.66 + tr * 34, cw, 26, 5); g.fill(); g.globalAlpha = 1; x += cw + 8; }
    }
    g.fillStyle = '#fff'; g.fillRect(W * 0.46, H * 0.62, 3, H * 0.38);
    g.fillStyle = 'rgba(255,255,255,0.05)'; for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  });
}
export function keyboardTex(w = 1024, h = 330) {
  return canvasTex(w, h, (g, W, H) => {
    g.fillStyle = '#e9e6f2'; g.fillRect(0, 0, W, H);
    const rows = [14, 14, 13, 12, 8];
    const kh = (H - 40) / 5;
    rows.forEach((n, ri) => {
      let x = 16;
      const kw = (W - 32) / n;
      for (let i = 0; i < n; i++) {
        const accent = (ri === 0 && i === 0) || (ri === 3 && i === n - 1) || (ri === 2 && i === n - 1);
        const wide = ri === 4 && i === 3;
        const w2 = wide ? kw * 3.2 : kw;
        g.fillStyle = accent ? '#ff7ab0' : '#faf8ff'; roundRect(g, x + 3, 20 + ri * kh + 3, w2 - 8, kh - 8, 8); g.fill();
        g.fillStyle = 'rgba(70,60,120,0.18)'; roundRect(g, x + 3, 20 + ri * kh + kh * 0.6, w2 - 8, kh * 0.25, 6); g.fill();
        x += w2;
        if (wide) i += 3;
      }
    });
  });
}
export type PhoneState = 'nogps' | 'gps' | 'lock';
/** the phone's own screen: a maps app. nogps = grey grid, a dim blue dot with a slash through the pin and a "No GPS signal" card */
export function phoneTex(state: PhoneState, w = 1024, h = 2128) {
  return canvasTex(w, h, (g, W, H) => {
    const sb = (dark: boolean, bars: number, txt: string) => {
      g.fillStyle = dark ? '#f3f3f8' : '#2a2a34'; g.font = '700 46px Inter, Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText('9:41', 78, 74);
      // signal bars (empty when there is no service)
      for (let i = 0; i < 4; i++) { g.fillStyle = i < bars ? (dark ? '#f3f3f8' : '#2a2a34') : (dark ? 'rgba(243,243,248,0.28)' : 'rgba(42,42,52,0.25)'); g.fillRect(W - 300 + i * 26, 88 - 12 - i * 10, 16, 12 + i * 10); }
      g.fillStyle = dark ? '#f3f3f8' : '#2a2a34'; g.font = '600 34px Inter, Arial, sans-serif'; g.textAlign = 'right'; g.fillText(txt, W - 78, 74);
    };
    if (state === 'lock') {
      g.fillStyle = lin(g, 0, 0, W, H, [[0, '#2a2f7a'], [0.6, '#7a3a9a'], [1, '#ff7a8a']]); g.fillRect(0, 0, W, H);
      sb(true, 4, '5G');
      g.fillStyle = '#fff'; g.font = '300 260px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.fillText('9:41', W / 2, 520);
      return;
    }
    // ---- the map: pale base, blocks, parks, roads
    const bad = state === 'nogps';
    g.fillStyle = bad ? '#171a26' : '#ece7da'; g.fillRect(0, 0, W, H);
    const r = rng(11);
    // street grid (grey when there is no data)
    g.fillStyle = bad ? '#222738' : '#e3dccb';
    for (let gx = 0; gx < 7; gx++) for (let gy = 0; gy < 13; gy++) {
      const bx = 40 + gx * 150 + (gy % 2) * 6, by = 160 + gy * 150;
      if (r() < 0.8) { roundRect(g, bx, by, 118, 118, 10); g.fill(); }
    }
    if (!bad) { g.fillStyle = '#bfe0b0'; roundRect(g, 560, 700, 330, 260, 18); g.fill(); g.fillStyle = '#a8d2e8'; g.beginPath(); g.moveTo(0, 1400); g.quadraticCurveTo(300, 1300, 560, 1500); g.quadraticCurveTo(800, 1640, W, 1560); g.lineTo(W, 1760); g.lineTo(0, 1760); g.fill(); }
    // main roads
    g.strokeStyle = bad ? '#33394e' : '#ffffff'; g.lineWidth = 36; g.lineCap = 'round';
    for (const [x0, y0, x1, y1] of [[-20, 640, W + 20, 560], [330, 120, 400, H], [-20, 1180, W + 20, 1240], [760, 150, 700, H]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
    g.strokeStyle = bad ? '#4a5170' : '#f2c25e'; g.lineWidth = 6; g.setLineDash(bad ? [24, 20] : []);
    g.beginPath(); g.moveTo(-20, 640); g.lineTo(W + 20, 560); g.stroke(); g.setLineDash([]);
    // ---- the location dot (normal: bright blue + accuracy disc; no GPS: dim, grey-blue, pin slashed)
    const dx = W * 0.5, dy = H * 0.46;
    if (bad) {
      ell(g, dx, dy, 250, 250, 'rgba(110,140,230,0.14)');
      g.strokeStyle = 'rgba(130,160,240,0.4)'; g.lineWidth = 5; g.setLineDash([16, 14]); g.beginPath(); g.arc(dx, dy, 250, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      ell(g, dx, dy, 56, 56, '#aab4d8'); ell(g, dx, dy, 42, 42, '#4a62b0'); // dim blue dot
      g.strokeStyle = '#ff5a6a'; g.lineWidth = 12; g.beginPath(); g.moveTo(dx - 96, dy - 96); g.lineTo(dx + 96, dy + 96); g.stroke(); // slash through the dot
    } else {
      ell(g, dx, dy, 230, 230, 'rgba(40,120,255,0.16)'); ell(g, dx, dy, 56, 56, '#fff'); ell(g, dx, dy, 42, 42, '#2a78ff');
    }
    // ---- search bar
    g.fillStyle = bad ? '#262b3d' : '#ffffff'; g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 24; g.shadowOffsetY = 6; roundRect(g, 54, 150, W - 108, 116, 58); g.fill(); g.shadowBlur = 0; g.shadowOffsetY = 0;
    ell(g, 126, 208, 22, 22, 'rgba(0,0,0,0)'); g.strokeStyle = bad ? '#8a92b0' : '#8a8a9a'; g.lineWidth = 8; g.beginPath(); g.arc(122, 204, 20, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(138, 220); g.lineTo(158, 242); g.stroke();
    g.fillStyle = bad ? '#8a92b0' : '#7a7a8a'; g.font = '500 42px Inter, Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('Search here', 190, 210);
    sb(bad, bad ? 0 : 4, bad ? 'No service' : '5G');
    // ---- bottom card
    if (bad) {
      g.fillStyle = '#2a3045'; g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 40; g.shadowOffsetY = -6; roundRect(g, 40, H - 640, W - 80, 560, 56); g.fill(); g.shadowBlur = 0; g.shadowOffsetY = 0;
      g.fillStyle = '#d23a4a'; ell(g, 150, H - 520, 52, 52, '#d23a4a'); g.strokeStyle = '#fff'; g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.moveTo(150, H - 548); g.lineTo(150, H - 512); g.stroke(); g.beginPath(); g.moveTo(150, H - 494); g.lineTo(150, H - 492); g.stroke();
      g.fillStyle = '#f2f3fa'; g.font = '800 68px Inter, Arial, sans-serif'; g.textAlign = 'left'; g.fillText('No GPS signal', 230, H - 520);
      g.fillStyle = '#9aa2c0'; g.font = '500 42px Inter, Arial, sans-serif'; g.fillText('Location unavailable.', 112, H - 400); g.fillText('Searching for satellites...', 112, H - 340);
      g.fillStyle = '#3a4260'; roundRect(g, 112, H - 270, W - 224, 118, 59); g.fill();
      g.fillStyle = '#dfe4ff'; g.font = '700 46px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.fillText('Retry', W / 2, H - 210);
    } else {
      g.fillStyle = '#ffffff'; g.shadowColor = 'rgba(30,30,60,0.35)'; g.shadowBlur = 40; g.shadowOffsetY = -6; roundRect(g, 40, H - 380, W - 80, 300, 56); g.fill(); g.shadowBlur = 0; g.shadowOffsetY = 0;
      g.fillStyle = '#23232e'; g.font = '800 62px Inter, Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('Your location', 112, H - 290);
      g.fillStyle = '#2a78ff'; roundRect(g, 112, H - 220, 360, 100, 50); g.fill(); g.fillStyle = '#fff'; g.font = '700 44px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.fillText('Directions', 292, H - 168);
    }
    // home bar
    g.fillStyle = bad ? '#8a92b0' : '#23232e'; roundRect(g, W / 2 - 160, H - 36, 320, 12, 6); g.fill();
  });
}
export function pulseTex() {
  return canvasTex(256, 256, (g, W) => {
    const q = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    q.addColorStop(0, 'rgba(110,150,255,0.0)'); q.addColorStop(0.55, 'rgba(110,150,255,0.0)'); q.addColorStop(0.8, 'rgba(110,150,255,0.55)'); q.addColorStop(1, 'rgba(110,150,255,0)');
    g.fillStyle = q; g.fillRect(0, 0, W, W);
  });
}
export const asMat = (t: THREE.Texture, o: { rough?: number; emissive?: number } = {}) => {
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: o.rough ?? 0.7 });
  if (o.emissive) { m.emissiveMap = t; m.emissive = new THREE.Color(1, 1, 1); m.emissiveIntensity = o.emissive; m.color = new THREE.Color(0.2, 0.2, 0.2); }
  return m;
};
