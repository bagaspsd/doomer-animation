// Countryballs engine core: math, easing, beat clock, vector-part drawing. Plain JS, global CB namespace.
(function () {
  const CB = (window.CB = window.CB || {});
  CB.W = 1080; CB.H = 1920;
  CB.INK = '#111111';
  CB.OUT = 7; // overwritten from style_guide.outline_px in CB.init

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const E = {
    lin: t => t, in2: t => t * t, in3: t => t * t * t, out2: t => 1 - (1 - t) * (1 - t), out3: t => 1 - Math.pow(1 - t, 3),
    out4: t => 1 - Math.pow(1 - t, 4),
    io2: t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    io3: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outBack: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
    inBack: (t, s = 1.70158) => (s + 1) * t * t * t - s * t * t,
    outElastic: t => (t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - .75) * (2 * Math.PI / 3)) + 1),
  };
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise1 = x => { const i = Math.floor(x), f = x - i; const u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u) * 2 - 1; };
  Object.assign(CB, { clamp, lerp, sstep, E, hash, noise1 });

  // ---------------- Beat clock: ALL timing derives from beats.json ----------------
  class Beats {
    constructor(d) {
      this.d = d; this.dur = d.duration; this.drop = d.drop_time;
      this.beats = d.beat_times.slice().sort((a, b) => a - b);
      this.period = d.beat_period || 60 / d.bpm;
      this.down = (d.downbeats || []).slice().sort((a, b) => a - b);
      this.peaks = (d.impact_peaks || []).slice().sort((a, b) => a - b);
      this.kicks = (d.kick_times || []).slice().sort((a, b) => a - b);
      this.drop2 = d.second_drop_time || null;
      this.gap = d.gap_window || null;
      this.build = d.build_window || null;
    }
    at(i) { const b = this.beats, n = b.length; if (i < 0) return b[0] + i * this.period; if (i >= n) return b[n - 1] + (i - n + 1) * this.period; return b[i]; }
    idx(t) { // index of last beat <= t (may be -1.. virtual)
      const b = this.beats; if (t < b[0]) return -Math.ceil((b[0] - t) / this.period); let lo = 0, hi = b.length - 1;
      if (t >= b[hi]) return hi + Math.floor((t - b[hi]) / this.period);
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m] <= t) lo = m; else hi = m - 1; } return lo;
    }
    prev(t) { return this.at(this.idx(t)); }
    next(t) { return this.at(this.idx(t) + 1); }
    phase(t) { const i = this.idx(t), a = this.at(i), b = this.at(i + 1); return (t - a) / (b - a); }
    snap(t) { const i = this.idx(t), a = this.at(i), b = this.at(i + 1); return t - a < b - t ? a : b; }
    ceil(t) { const i = this.idx(t - 1e-6); const a = this.at(i); return a >= t - 1e-6 ? a : this.at(i + 1); }
    floor(t) { return this.prev(t + 1e-6); }
    nth(t, n) { return this.at(this.idx(t + 1e-6) + n); } // n beats after the beat at/before t
    snapDown(t) { // nearest downbeat
      const d = this.down; if (!d.length) return this.snap(t); let best = d[0]; for (const x of d) if (Math.abs(x - t) < Math.abs(best - t)) best = x; return best;
    }
    // since last beat, seconds; kick envelope
    since(t) { return t - this.prev(t); }
    pulse(t, k = 9) { return Math.exp(-this.since(t) * k); }
    pickPeaks(a, b, minGap, src) { const arr = src || this.peaks, out = []; let last = -1e9; for (const p of arr) { if (p < a || p > b) continue; if (p - last >= minGap - 1e-3) { out.push(p); last = p; } } return out; }
    beatsIn(a, b) { return this.beats.filter(x => x >= a - 1e-6 && x <= b + 1e-6); }
  }
  CB.Beats = Beats;

  // ---------------- Vector part drawing (uniform 7px ink outline) ----------------
  // A "part" = {d: svgpath | Path2D, f: fill|null, s: stroke bool (default true), lw: outline width, line:{c,w,o}}
  const pathCache = new Map();
  function P2(d) { if (d instanceof Path2D) return d; let p = pathCache.get(d); if (!p) { p = new Path2D(d); pathCache.set(d, p); } return p; }
  CB.P2 = P2;
  CB.circ = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  CB.ell = (cx, cy, rx, ry) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
  CB.star = (cx, cy, ro, ri, n = 5, rot = -Math.PI / 2) => { let s = ''; for (let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, a = rot + i * Math.PI / n; s += (i ? 'L' : 'M') + (cx + Math.cos(a) * r).toFixed(2) + ' ' + (cy + Math.sin(a) * r).toFixed(2); } return s + 'Z'; };

  function worldPath(d, M) { const w = new Path2D(); w.addPath(P2(d), M); return w; }
  CB.worldPath = worldPath;
  // draw one layer under matrix M with outline width in WORLD pixels (does not scale with squash)
  CB.drawLayer = function (ctx, L, M, o = {}) {
    const w = worldPath(L.d, M);
    const alpha = o.alpha == null ? 1 : o.alpha;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (L.line) { // outlined stroke line (steam, ropes)
      ctx.strokeStyle = CB.INK; ctx.lineWidth = L.line.w + CB.OUT; ctx.stroke(w);
      ctx.strokeStyle = L.line.c; ctx.lineWidth = L.line.w; ctx.stroke(w);
    } else {
      if (L.f) { ctx.fillStyle = o.tint && L.f !== 'none' && !String(L.f).startsWith('rgba') ? L.f : L.f; ctx.fill(w, L.rule || 'nonzero'); }
      if (L.s !== false) { ctx.strokeStyle = L.sc || CB.INK; ctx.lineWidth = L.lw || CB.OUT; ctx.stroke(w); }
    }
    ctx.restore();
  };
  CB.drawLayers = (ctx, layers, M, o) => { for (const L of layers) CB.drawLayer(ctx, L, M, o); };
  CB.mat = (x, y, rot = 0, sx = 1, sy = sx) => new DOMMatrix().translate(x, y).rotate(rot * 180 / Math.PI).scale(sx, sy);

  // ---------------- text helpers ----------------
  CB.FONT = '"Archivo Black","Impact","Liberation Sans","DejaVu Sans",Arial,sans-serif';
  CB.text = function (ctx, str, x, y, o = {}) {
    ctx.save(); ctx.font = `${o.weight || 900} ${o.size || 74}px ${o.font || CB.FONT}`; ctx.textAlign = o.align || 'center'; ctx.textBaseline = o.base || 'middle';
    ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    if (o.rot) { ctx.translate(x, y); ctx.rotate(o.rot); x = 0; y = 0; }
    if (o.stroke !== 0) { ctx.strokeStyle = o.strokeColor || '#000'; ctx.lineWidth = o.stroke == null ? 12 : o.stroke; ctx.strokeText(str, x, y); }
    ctx.fillStyle = o.fill || '#fff'; ctx.fillText(str, x, y); ctx.restore();
  };
  CB.measure = (ctx, str, size, weight = 900) => { ctx.save(); ctx.font = `${weight} ${size}px ${CB.FONT}`; const w = ctx.measureText(str).width; ctx.restore(); return w; };

  CB.roundRect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  CB.rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  CB.mix = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); const c = s => Math.round(lerp((pa >> s) & 255, (pb >> s) & 255, t)); return `rgb(${c(16)},${c(8)},${c(0)})`; };
})();
