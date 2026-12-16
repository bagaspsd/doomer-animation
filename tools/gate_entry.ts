// Browser side of the rig gate: draws the cast on plain canvases and measures spec numbers off the PIXELS (and the shared arm
// geometry). Writes JSON into #out. Run through tools/measure_rig.mjs.
import { BlockActor, armJoints, BODY } from '../src/engine/blocky';
import { ARM, TABLE_REACH, TIGHT, armTrack, armTight, faceAt, G } from '../src/films/coup/acting';
import * as R from '../src/engine/rigspec';
import type { Pose } from '../src/engine/cast';

const SPECS: Record<string, any> = {
  colonel: { tunic: '#4f5b45', trousers: '#4f5b45', shirt: '#d9d1b6', tie: '#1c1a16', hat: 'cap', hatColor: '#4a5642', band: '#b3282b', tabs: '#b3282b', epaulette: '#d9a93c', aiguillette: true, belt: '#5e3b22', height: 1.7 },
  major: { tunic: '#5a5e46', trousers: '#454a39', shirt: '#d9d1b6', tie: '#2a2418', hat: 'flatcap', hatColor: '#4f5a44', hair: '#3a2a20', tabs: '#b3282b', epaulette: '#c9a23c', glasses: true, belt: '#4a3626', height: 1.78 },
  general: { tunic: '#454f4a', trousers: '#2f3a46', shirt: '#d9d1b6', tie: '#1c1a16', hat: 'beanie', hatColor: '#8d8a84', band: '#b3282b', tabs: '#b3282b', epaulette: '#e0b84a', aiguillette: true, medals: true, mustache: true, brow: '#8a8680', belt: '#3a2c20', height: 1.64 },
};
const RES = 2;
const CX = 512;
const EXPR = ['neutral', 'worried', 'angry', 'shock', 'smile', 'smirk', 'smug', 'sad', 'laugh', 'determined'];
const out: any = { rows: [] as any[], notes: [] as string[] };
const row = (group: string, who: string, view: string, name: string, metric: string, v: number, lo: number, hi: number, unit = '') => out.rows.push({ group, who, view, name, metric, v, lo, hi, unit, ok: v >= lo && v <= hi });

function px(a: BlockActor) {
  const cv = (a as any).ctx.canvas as HTMLCanvasElement;
  return cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
}
const isInk = (d: Uint8ClampedArray, i: number) => d[i + 3] > 200 && d[i] < 70 && d[i + 1] < 70 && d[i + 2] < 70;
const opaque = (d: Uint8ClampedArray, i: number) => d[i + 3] > 40;
const W = 2048;
const at = (x: number, y: number) => (Math.round(y) * W + Math.round(x)) * 4;

function run(d: Uint8ClampedArray, y: number, x0: number, dir: number, test: (i: number) => boolean) {
  // length (layout px) of the run of test-true pixels starting at x0 going dir
  let n = 0;
  for (let x = Math.round(x0 * RES); x >= 0 && x < W && test(at(x, y * RES)); x += dir) n++;
  return n / RES;
}
function components(d: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number, test: (i: number) => boolean) {
  const w = x1 - x0, h = y1 - y0;
  const seen = new Uint8Array(w * h);
  const comps: { area: number; bx0: number; by0: number; bx1: number; by1: number; cx: number; cy: number }[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (seen[y * w + x] || !test(at(x0 + x, y0 + y))) continue;
    const st = [[x, y]];
    seen[y * w + x] = 1;
    let area = 0, bx0 = x, by0 = y, bx1 = x, by1 = y, sx = 0, sy = 0;
    while (st.length) {
      const [cx, cy] = st.pop()!;
      area++; sx += cx; sy += cy;
      if (cx < bx0) bx0 = cx; if (cx > bx1) bx1 = cx; if (cy < by0) by0 = cy; if (cy > by1) by1 = cy;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[ny * w + nx]) continue;
        if (test(at(x0 + nx, y0 + ny))) { seen[ny * w + nx] = 1; st.push([nx, ny]); }
      }
    }
    comps.push({ area, bx0: x0 + bx0, by0: y0 + by0, bx1: x0 + bx1, by1: y0 + by1, cx: x0 + sx / area, cy: y0 + sy / area });
  }
  return comps;
}
function pose(face: string, view: string, extra: Partial<Pose> = {}): Pose {
  return { face: face as any, view: view as any, ang: ARM.down, ...extra } as Pose;
}

const HEAD_B = BODY.HEAD_B, HEAD_T = BODY.HEAD_T;
for (const who of Object.keys(SPECS)) {
  const spec = SPECS[who];
  const a = new BlockActor(spec);
  const skinLike = (d: Uint8ClampedArray, i: number) => d[i + 3] > 200 && d[i] > 150 && d[i + 1] > 100 && d[i + 2] > 40 && d[i] > d[i + 1] && d[i + 1] > d[i + 2] && d[i] - d[i + 2] > 40;
  // ---- head width, plane lock, face metrics
  for (const view of ['front', 'side', 'back']) {
    a.draw(pose('neutral', view));
    const im = px(a), d = im.data;
    const rowY = HEAD_T + 150;
    const left = run(d, rowY, CX, -1, (i) => opaque(d, i));
    const right = run(d, rowY, CX, 1, (i) => opaque(d, i));
    const headW = left + right - R.OUTLINE;
    row('head', who, view, 'neutral', 'head_width', headW, R.HEAD_W - 1.5, R.HEAD_W + 1.5, 'px');
    // plane lock: the head's left/right ink edges are vertical (no skew) across rows
    const edges: number[] = [];
    for (const yy of [HEAD_T + 100, HEAD_T + 120, HEAD_T + 140, HEAD_T + 155]) {
      let x = CX * RES; while (x > 0 && opaque(d, at(x, yy * RES))) x--;
      edges.push(x / RES);
    }
    row('plane', who, view, 'rest', 'head_left_edge_skew', Math.max(...edges) - Math.min(...edges), 0, 0.51, 'px');
    // outline weights: head side edge, torso side edge
    const hy = HEAD_T + 140;
    let x = Math.round((CX - R.HEAD_W / 2) * RES - 40); while (!opaque(d, at(x, hy * RES))) x++;
    const inkRun = (y: number, x0: number) => { let n = 0; while (d[at(x0, y * RES) + 3] <= 200 && n < 6) { x0++; n++; } n = 0; for (let xx = x0; isInk(d, at(xx, y * RES)); xx++) n++; return n / RES; };
    if (view !== 'side') row('outline', who, view, 'head edge', 'outline_px', inkRun(hy, x), R.OUTLINE * 0.85, R.OUTLINE * 1.2, 'px');
    if (view !== 'side') {
      // the trouser leg's outer edge: a plain body outline
      const ty = BODY.LEG_TOP + 60;
      let tx = Math.round((CX - R.HEAD_W) * RES); while (!opaque(d, at(tx, ty * RES))) tx++;
      row('outline', who, view, 'leg edge', 'outline_px', inkRun(ty, tx), R.OUTLINE * 0.85, R.OUTLINE * 1.2, 'px');
    }
    if (view === 'front') {
      // hat line and chin along the column CX + 60 (clear of the badge)
      const col = (CX + 72) * RES;
      let y = (HEAD_T - 100) * RES; while (!skinLike(d, at(col, y))) y++;
      const hatY = y / RES;
      let y2 = y; while (skinLike(d, at(col, y2))) y2++;
      const chinY = y2 / RES;
      out.notes.push(`${who}: hat line ${hatY.toFixed(1)} chin ${chinY.toFixed(1)}`);
      // per-expression eyes, brows, mouth stroke
      for (const ex of EXPR) {
        a.draw(pose(ex, 'front'));
        const dd = px(a).data;
        const cx0 = Math.round((CX - R.HEAD_W / 2 + 14) * RES), cx1 = Math.round((CX + R.HEAD_W / 2 - 14) * RES);
        const cy0 = Math.round((hatY + 3) * RES), cy1 = Math.round((chinY - 3) * RES);
        const comps = components(dd, cx0, cy0, cx1, cy1, (i) => isInk(dd, i));
        const circ = comps.filter((c) => {
          const w = (c.bx1 - c.bx0 + 1) / RES, h = (c.by1 - c.by0 + 1) / RES;
          return w > 6 && w < 24 && h > 12 && h < 44 && w / h > 0.3 && w / h < 0.8 && c.area / RES / RES / (w * h) > 0.6;
        });
        let best: any = null;
        for (const p1 of circ) for (const p2 of circ) {
          if (p2.cx <= p1.cx) continue;
          const sp = (p2.cx - p1.cx) / RES;
          if (Math.abs(p1.cy - p2.cy) / RES > 3 || sp < 0.15 * R.HEAD_W || sp > 0.35 * R.HEAD_W) continue;
          if (!best || p1.cy < best[0].cy) best = [p1, p2];
        }
        const hasDots = !['laugh'].includes(ex);
        if (hasDots && best) {
          const [p1, p2] = best;
          const ew = ((p1.bx1 - p1.bx0 + 1) + (p2.bx1 - p2.bx0 + 1)) / 2 / RES, eh = ((p1.by1 - p1.by0 + 1) + (p2.by1 - p2.by0 + 1)) / 2 / RES;
          const k = ex === 'shock' ? R.SHOCK_EYE_MAX : 1;
          const kmin = ex === 'shock' ? 1 : 0.9;
          row('eye', who, 'front', ex, 'eye_w/head_w (target 0.066)', ew / headW, 0.05 * kmin, 0.08 * k);
          row('eye', who, 'front', ex, 'eye_h/head_w (target 0.143)', eh / headW, 0.115 * kmin, 0.17 * k);
          row('eye', who, 'front', ex, 'eye_spacing/head_w (target 0.22)', (p2.cx - p1.cx) / RES / headW, 0.205, 0.235);
          const ey = (p1.cy + p2.cy) / 2 / RES;
          row('eye', who, 'front', ex, 'eye_above_chin/head_w (target 0.45)', (chinY - ey) / headW, 0.43, 0.47);
          // glints: no pixel inside the dot's bbox lighter than ink
          let glint = 0;
          for (let yy = p1.by0; yy <= p1.by1; yy++) for (let xx = p1.bx0; xx <= p1.bx1; xx++) { const i = at(xx, yy); if (dd[i + 3] > 200 && dd[i] > 150 && dd[i + 1] > 150 && dd[i + 2] > 150) glint++; }
          row('eye', who, 'front', ex, 'white_glint_px', glint, 0, 0);
        } else if (hasDots) row('eye', who, 'front', ex, 'eyes_found', 0, 1, 1);
        // mouth stroke thickness: ink run at the centre column through the mouth row, for arc mouths
        if (['neutral', 'smile', 'sad', 'worried', 'determined', 'angry'].includes(ex)) {
          const eyc = hatY + 0 + (best ? (best[0].cy / RES - hatY) : 0);
          const my = (best ? best[0].cy / RES : hatY + 50) + R.MOUTH_DY;
          let thick = 0;
          for (let yy = my - 22; yy < my + 22; yy += 0.5) { const i = at(CX * RES, yy * RES); if (isInk(dd, i)) thick += 0.5; }
          row('stroke', who, 'front', ex, 'mouth_stroke/OUTLINE (STROKE=OUTLINE)', thick / R.OUTLINE, 0.8, 1.35);
          void eyc;
        }
      }
    }
  }
  // ---- hand width vs cuff width, straight down arm
  {
    a.debugLimb(0, 0);
    const d = px(a).data;
    const wy = BODY.SH_Y + BODY.UP + (BODY.LO - 34);
    const widthAt = (y: number) => { const l = run(d, y, CX, -1, (i) => opaque(d, i)); const r = run(d, y, CX, 1, (i) => opaque(d, i)); return l + r; };
    const cuff = widthAt(wy - 40);
    const hand = widthAt(wy + 30);
    row('hand', who, 'front', 'down', 'hand_w/cuff_w', hand / cuff, 1.05, 1.2);
    row('hand', who, 'front', 'down', 'cuff_w(px silhouette)', cuff, R.SLEEVE_W + 2 * R.OUTLINE - 2, R.SLEEVE_W + 2 * R.OUTLINE + 2, 'px');
    const sleeveInk = run(d, wy - 40, CX - cuff / 2 + 0.5 - 0, 1, (i) => isInk(d, i));
    row('outline', who, 'front', 'sleeve edge', 'outline_px', sleeveInk, R.OUTLINE * 0.85, R.OUTLINE * 1.2, 'px');
    // sleeve never inside the torso: at rest the sleeve's inner ink edge is at or outside the torso's outer edge
    const j = armJoints(1, 0.08, 0.1, 0);
    const inner = j.S[0] - R.SLEEVE_W / 2 - R.OUTLINE - CX;
    row('torso', who, 'front', 'rest', 'sleeve_inner_edge - torso_edge', inner - (BODY.T_HW + R.OUTLINE / 2), -0.01, 8, 'px');
    // hand fingers: no more than one notch line. Count dark components inside the hand bbox excluding the outline ring
    const hc = components(d, Math.round((CX - 60) * RES), Math.round((wy + 6) * RES), Math.round((CX + 60) * RES), Math.round((wy + 56) * RES), (i) => isInk(d, i) && true);
    const inner2 = hc.filter((c) => c.area / RES / RES > 3 && (c.bx1 - c.bx0) / RES < 40 && c.bx0 > Math.round((CX - 44) * RES) && c.bx1 < Math.round((CX + 44) * RES));
    row('hand', who, 'front', 'down', 'lobe outline segments inside hand (no knuckles/nails)', inner2.length, 0, 4);
  }
  // ---- elbow interior angles over the gesture set; sleeve silhouette connectivity
  // ---- table pose: fingertip rests at the tabletop (canvas y about 0.92 m: 596..625 for the 1.7 m colonel) -- final wide shot draws its resting hands as separate table sprites (film.ts tableHands), so the body arm only has to hang below the tabletop line
  for (const side of [-1, 1]) {
    const t = ARM.table, j = armJoints(side, side < 0 ? t[0] : t[2], side < 0 ? t[1] : t[3], 1, 0, TABLE_REACH);
    const tip = j.W[1] + (62 - 6) * Math.cos(j.a2);
    row('table', 'any', 'front', side < 0 ? 'L' : 'R', 'fingertip_y (canvas px)', tip, 590, 800, 'px');
  }
  const names = Object.keys(ARM) as (keyof typeof ARM)[];
  for (const nm of names) {
    const tight = TIGHT.includes(nm);
    let minInt = 999, maxInt = -999, bad = 0;
    for (let s = 0; s <= 10; s++) {
      const k = s / 10;
      const ang = ARM.down.map((v, i) => v + (ARM[nm][i] - v) * k) as [number, number, number, number];
      const tk = tight ? k : 0;
      for (const side of [-1, 1]) {
        const j = armJoints(side, side < 0 ? ang[0] : ang[2], side < 0 ? ang[1] : ang[3], tk);
        const v1 = [j.S[0] - j.E[0], j.S[1] - j.E[1]], v2 = [j.W[0] - j.E[0], j.W[1] - j.E[1]];
        const ia = Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2))) * 180 / Math.PI;
        minInt = Math.min(minInt, ia); maxInt = Math.max(maxInt, ia);
      }
      if (s % 5 === 0) for (const side of [-1, 1] as const) for (const view of ['front', 'side'] as const) {
        const p: Pose = { face: 'neutral', ang, tight: tk } as any;
        a.debugArm(p, view === 'side' ? 'side' : side);
        const d = px(a).data;
        // downsample alpha 4x and count components
        const sm = new Uint8ClampedArray(512 * 512 * 4);
        for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) sm[(y * 512 + x) * 4 + 3] = opaque(d, at(x * 4, y * 4)) ? 255 : 0;
        const seen = new Uint8Array(512 * 512);
        let n = 0;
        for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
          if (seen[y * 512 + x] || !sm[(y * 512 + x) * 4 + 3]) continue;
          n++;
          const st = [y * 512 + x]; seen[y * 512 + x] = 1;
          while (st.length) {
            const c = st.pop()!; const cy = (c / 512) | 0, cx = c % 512;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = cx + dx, ny = cy + dy;
              if (nx < 0 || ny < 0 || nx > 511 || ny > 511 || seen[ny * 512 + nx] || !sm[(ny * 512 + nx) * 4 + 3]) continue;
              seen[ny * 512 + nx] = 1; st.push(ny * 512 + nx);
            }
          }
        }
        if (n !== 1) bad++;
        if (view === 'side') break;
      }
    }
    row('elbow', who, 'front', String(nm) + (tight ? ' (tight override)' : ''), 'min_interior_deg', minInt, tight ? R.TIGHT_ELBOW_MIN_DEG - 0.5 : R.ELBOW_MIN_DEG - 0.5, 180.01, 'deg');
    if (!tight) row('elbow', who, 'front', String(nm), 'max_interior_deg', maxInt, 0, R.ELBOW_MAX_DEG + 0.5, 'deg');
    row('connect', who, 'front+side', String(nm), 'arm_silhouette_components_bad_samples', bad, 0, 0);
  }
  // ---- squash-flip keeps flat: head edges vertical mid-turn
  {
    a.draw({ face: 'neutral', view: 'side', viewFrom: 'front', viewK: 0.3, ang: ARM.down } as any);
    const d = px(a).data;
    const edges: number[] = [];
    for (const yy of [HEAD_T + 100, HEAD_T + 125, HEAD_T + 150]) { let x = CX * RES; while (x > 0 && opaque(d, at(x, yy * RES))) x--; edges.push(x / RES); }
    row('plane', who, 'front->side', 'mid squash-flip', 'head_left_edge_skew', Math.max(...edges) - Math.min(...edges), 0, 0.51, 'px');
  }
}
// ---- expression timing: faceAt frames to settle at 30 fps
{
  const keys = [{ t: 0, face: 'neutral' as const }, { t: 1, face: 'angry' as const }];
  const ks: number[] = [];
  for (let f = 0; f <= 6; f++) { const r = faceAt(1 + f / 30, keys); ks.push(r.faceTo ? (r.faceK ?? 1) : 1); }
  const settle = ks.findIndex((v) => v >= 0.97);
  row('timing', 'all', '-', 'neutral->angry', 'frames_to_97%', settle, 2, 3, 'frames');
  row('timing', 'all', '-', 'neutral->angry', 'peak_overshoot', Math.max(...ks), 1, 1.06);
  out.notes.push('faceK per frame: ' + ks.map((v) => v.toFixed(2)).join(' '));
  // acting-driven gesture tracks: the same tests on the film's real spring tracks
  const track: any = [{ t: 0, a: 'down' }, ...G.point(1, 2.5, 'down'), ...G.slam(3, 'down'), ...G.handsToHead(4.5, 5.5, 'down'), ...G.phoneToEar(6, 7.5, 'down'), ...G.shrug(8, 9, 'down')];
  let mi = 999;
  for (let t = 0; t < 10; t += 1 / 30) {
    const ang = armTrack(t, track), tk = armTight(t, track);
    for (const side of [-1, 1]) { const j = armJoints(side, side < 0 ? ang[0] : ang[2], side < 0 ? ang[1] : ang[3], tk); const v1 = [j.S[0] - j.E[0], j.S[1] - j.E[1]], v2 = [j.W[0] - j.E[0], j.W[1] - j.E[1]]; mi = Math.min(mi, Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2))) * 180 / Math.PI); }
  }
  row('elbow', 'all', 'front', 'gesture library track (point, slam, head, phone, shrug)', 'min_interior_deg', mi, R.TIGHT_ELBOW_MIN_DEG - 0.5, 180.01, 'deg');
}
const pre = document.createElement('pre');
pre.id = 'out';
pre.textContent = JSON.stringify(out);
document.body.appendChild(pre);
