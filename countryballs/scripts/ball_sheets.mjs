// node scripts/ball_sheets.mjs -> out/ball2/sheet_*.png (turnaround sheets of every flag/hat/weapon/eye/prop/state)
import { renderJobs } from './ball_check.mjs';
const T = (s, x, y) => ({ t: 'text', s, x, y, font: '13px sans-serif' });
const grid = (n, cols, w, h, x0 = 0) => Array.from({ length: n }, (_, i) => ({ x: x0 + (i % cols) * w + w / 2, y: Math.floor(i / cols) * h + h * 0.78, ly: Math.floor(i / cols) * h + h - 6, lx: x0 + (i % cols) * w + 8 }));
const jobs = {};
{ // flags
  const names = ['ID', 'NL', 'UK', 'PT', 'JP', 'MY', 'SG', 'IT', 'FR', 'ES', 'AT'], g = grid(names.length, 6, 230, 260);
  jobs.sheet_flags = { w: 1380, h: 520, S: 1, ocean: '#4B597E', items: names.flatMap((n, i) => [{ t: 'ball', b: { x: g[i].x, y: g[i].y, d: 190, flag: n, eyes: { kind: 'neutral' } } }, T(n, g[i].lx, g[i].ly)]) };
}
{ // hats
  const names = ['tophat', 'dutch', 'morion', 'imperial', 'blangkon', 'garuda', 'tanjak', 'bicorne', 'tyrolean'], g = grid(names.length, 5, 280, 330);
  const fl = { tophat: 'UK', dutch: 'NL', morion: 'PT', imperial: 'JP', blangkon: 'ID', garuda: 'ID', tanjak: 'MY', bicorne: 'FR', tyrolean: 'AT' };
  jobs.sheet_hats = { w: 1400, h: 660, S: 1, items: names.flatMap((n, i) => [{ t: 'ball', b: { x: g[i].x, y: g[i].y, d: 170, flag: fl[n], hat: n, eyes: { kind: 'angry', brow: 1 } } }, T(n, g[i].lx, g[i].ly)]) };
}
{ // weapons
  const names = ['cutlass', 'sabre', 'rapier', 'katana', 'keris', 'bambu'], g = grid(6, 3, 420, 380);
  jobs.sheet_weapons = { w: 1260, h: 760, S: 1, items: names.flatMap((n, i) => [{ t: 'ball', b: { x: g[i].x - 40, y: g[i].y, d: 170, flag: ['NL', 'UK', 'PT', 'JP', 'ID', 'ID'][i], eyes: { kind: 'angry', look: 0.4 }, weapon: { kind: n, angle: -1.15, side: 1, knob: n === 'rapier' ? '#3C8E2F' : undefined } } }, T(n, g[i].lx, g[i].ly)]) };
}
{ // eyes
  const kinds = [['neutral', {}], ['angry', {}], ['angry', { brow: 1 }], ['angry', { look: -1 }], ['bored', {}], ['halflid', {}], ['dome', {}], ['shock', {}], ['closed', {}], ['happy', {}], ['squint', {}], ['vscar', {}], ['lens', { open: 1 }], ['lens', { open: 0.3 }], ['angry', { open: 0.35 }], ['neutral', { look: 1 }]], g = grid(16, 8, 200, 250);
  jobs.sheet_eyes = { w: 1600, h: 500, S: 1, items: kinds.flatMap((k, i) => [{ t: 'ball', b: { x: g[i].x, y: g[i].y, d: 160, flag: ['ID', 'NL', 'MY', 'IT'][i % 4], eyes: Object.assign({ kind: k[0] }, k[1]), rot: k[0] === 'vscar' ? Math.PI / 2 : 0 } }, T(k[0] + (k[1].brow ? '+brow' : '') + (k[1].look ? ' look' + k[1].look : '') + (k[1].open !== undefined ? ' open' + k[1].open : ''), g[i].lx, g[i].ly)]) };
}
jobs.sheet_props = { w: 1200, h: 360, S: 1, items: [{ t: 'prop', p: { kind: 'indomie', x: 200, y: 300, s: 260, steam: 0.3 } }, { t: 'prop', p: { kind: 'rendang', x: 600, y: 300, s: 300 } }, { t: 'prop', p: { kind: 'sack', x: 980, y: 320, s: 260 } }] };
{ // states
  const B = (o, label, x) => [{ t: 'ball', b: Object.assign({ y: 260, d: 130, flag: 'NL', eyes: { kind: 'angry', brow: 1 } }, o, { x }) }, T(label, x - 60, 340)];
  jobs.sheet_states = { w: 1500, h: 360, S: 1, items: [
    ...B({ sx: 1.43, sy: 0.71, flag: 'PT' }, 'knockback 1.43x0.71', 110), ...B({ sx: 1.2, sy: 0.86 }, 'landing 1.20x0.86', 270), ...B({ sx: 0.93, sy: 1.17, lift: 60 }, 'flight lift 60', 430),
    ...B({ blur: { x: 50, y: 0 }, flag: 'PT', sx: 1.2, sy: 0.84 }, 'blur 50px', 600), ...B({ flash: 0.7 }, 'flash 0.7', 770), ...B({ bandage: 0.35, eyes: { kind: 'closed' } }, 'bandage .35', 920),
    ...B({ bandage: 0.7, eyes: { kind: 'bored' } }, 'bandage .7', 1070), ...B({ bandage: 1, eyes: { kind: 'squint' }, hat: 'dutch', hatOff: { dx: 40, dy: -50, rot: 0.9 } }, 'bandage 1 + hat pop', 1230), ...B({ rot: Math.PI / 2, eyes: { kind: 'vscar' }, y: 262 }, 'lying rot 90', 1400),
  ] };
}
await renderJobs(jobs);
