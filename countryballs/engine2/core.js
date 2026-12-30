/* engine2/core.js : CB2.core, CB2.cfg, CB2.beats.  Everything is a pure function of t (seconds). */
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});

  CB2.cfg = Object.assign({
    W: 1080, H: 1920, FPS: 30,
    quant30: true,          // camera / FX cadence snapped to 30 fps (the reference cadence)
    ink: 0.0382,            // ball ink = 0.0382 d
    fontBase: '../assets/fonts/',
    ref: 1080 / 576,        // scale factor reference px (576 clip) -> our px
  }, CB2.cfg || {});

  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, k) => a + (b - a) * k;
  const mix = lerp;
  const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  // deterministic hash / rng (no Math.random anywhere: renders must be repeatable)
  function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }
  function hashf(x, y = 0, z = 0) { return hash((Math.floor(x * 1000) * 73856093) ^ (Math.floor(y * 1000) * 19349663) ^ (Math.floor(z * 1000) * 83492791)); }
  function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  // frame helpers
  const EPS = 1e-6;
  const fps = () => CB2.cfg.FPS;
  /** frame index (float) of t relative to t0 */
  const frames = (t, t0 = 0) => (t - t0) * fps() + EPS;
  /** quantise time to the 30 fps grid when cfg.quant30 */
  const qt = (t) => (CB2.cfg.quant30 ? Math.floor(t * fps() + EPS) / fps() : t);
  /** integer frame index k since t0 (k=0 on the event frame); negative before. cfg.quant30 -> floor, else continuous */
  const fidx = (t, t0) => (CB2.cfg.quant30 ? Math.floor((t - t0) * fps() + EPS) : (t - t0) * fps());

  function setup(canvas) {
    canvas.width = CB2.cfg.W; canvas.height = CB2.cfg.H;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    return ctx;
  }

  /** table lookup by integer frame with hold on the ends: arr[k] */
  function table(arr, f) { const k = Math.floor(f + EPS); return arr[clamp(k, 0, arr.length - 1)]; }
  /** linear interpolation through a per-frame table (continuous f) */
  function tableLerp(arr, f) {
    if (f <= 0) return arr[0]; if (f >= arr.length - 1) return arr[arr.length - 1];
    const k = Math.floor(f), r = f - k; return arr[k] + (arr[k + 1] - arr[k]) * r;
  }

  CB2.core = { clamp, lerp, mix, sstep, hash, hashf, rng, frames, qt, fidx, setup, table, tableLerp, EPS };

  /* ------------------------------------------------------------------ beats helper (config/beats.json) */
  const B = (CB2.beats = {
    data: null,
    FIELDS: ['beat_times', 'downbeats', 'impact_peaks', 'kick_times', 'drop_time', 'second_drop_time', 'gap_window', 'build_window'],
    set(d) { B.data = d; return B; },
    async load(url = '../config/beats.json') { const r = await fetch(url); B.data = await r.json(); return B; },
    list(name) { return (B.data && B.data[name]) || []; },
    /** nearest value of a list; returns {v, dt (v - t), i} */
    nearest(name, t) {
      const a = B.list(name); if (!a.length) return null;
      let lo = 0, hi = a.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= t) lo = m; else hi = m; }
      const i = Math.abs(a[lo] - t) <= Math.abs(a[hi] - t) ? lo : hi;
      return { v: a[i], dt: a[i] - t, i };
    },
    next(name, t) { const a = B.list(name); for (let i = 0; i < a.length; i++) if (a[i] > t) return a[i]; return null; },
    prev(name, t) { const a = B.list(name); for (let i = a.length - 1; i >= 0; i--) if (a[i] <= t) return a[i]; return null; },
    period() { return (B.data && B.data.beat_period) || 60 / ((B.data && B.data.bpm) || 130); },
    /** phase 0..1 inside the beat (0 = on the beat) */
    phase(t) {
      const bt = B.list('beat_times'); const P = B.period();
      const p0 = bt.length ? bt[0] : (B.data && B.data.beat_phase) || 0;
      const x = ((t - p0) / P) % 1; return x < 0 ? x + 1 : x;
    },
    /** snap time to the nearest value of a list if within tol seconds, else unchanged */
    snap(name, t, tol = 0.06) { const n = B.nearest(name, t); return n && Math.abs(n.dt) <= tol ? n.v : t; },
    inGap(t) { const g = B.data && B.data.gap_window; return !!g && t >= g[0] && t < g[1]; },
    inBuild(t) { const g = B.data && B.data.build_window; return !!g && t >= g[0] && t < g[1]; },
    /** structural events locked exactly, ordinary hits "loose": visual 0-3 frames after the kick (reference behaviour) */
    looseHit(kickT, frames = 1) { return kickT + frames / fps(); },
  });
})();
