/* engine2/motion.js : CB2.motion (easing, springs, squash/stretch, punch, hat pop) + CB2.cam (camera system).
   All pure functions of t. Camera is NEVER rotated. */
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});
  const { clamp, lerp, fps, EPS } = Object.assign({ fps: () => CB2.cfg.FPS }, CB2.core);
  const F = () => CB2.cfg.FPS;

  /* ------------------------------------------------------------ easing */
  const ease = {
    lin: (x) => clamp(x, 0, 1),
    cubicIn: (x) => { x = clamp(x, 0, 1); return x * x * x; },
    cubicOut: (x) => { x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); },
    cubicInOut: (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
    expoOut: (x) => { x = clamp(x, 0, 1); return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x); },
    outBack: (x, s = 1.70158) => { x = clamp(x, 0, 1); const c = s + 1; return 1 + c * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); },
    smooth: (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); },
    smoother: (x) => { x = clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); },
  };

  /** Damped spring step response from event time: 0 -> 1 with overshoot. freq in Hz, zeta damping ratio (<1 overshoots). */
  function spring(t, { freq = 3, zeta = 0.45 } = {}) {
    if (t <= 0) return 0;
    const w = 2 * Math.PI * freq;
    if (zeta >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
    const wd = w * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + (zeta * w / wd) * Math.sin(wd * t));
  }

  /** bell velocity profile: position p(x), x 0..1, whose peak/mean speed = peak (1.5 = smoothstep .. 2.1). Beta(a,a) CDF. */
  const _bell = {};
  function bellTable(peak) {
    const key = peak.toFixed(2); if (_bell[key]) return _bell[key];
    // a from peak ratio: 1.5->2, 1.875->3, 2.1875->4 (beta(a,a) density peak), linear in between/extrapolated
    let a;
    if (peak <= 1.875) a = 2 + (peak - 1.5) / 0.375; else a = 3 + (peak - 1.875) / 0.3125;
    a = Math.max(1.2, a);
    const N = 400, cdf = new Float64Array(N + 1); let s = 0;
    for (let i = 1; i <= N; i++) { const x = (i - 0.5) / N; s += Math.pow(x * (1 - x), a - 1); cdf[i] = s; }
    for (let i = 1; i <= N; i++) cdf[i] /= s;
    return (_bell[key] = cdf);
  }
  function bell(x, peak = 1.8) {
    x = clamp(x, 0, 1); const c = bellTable(peak), N = c.length - 1, f = x * N, i = Math.min(N - 1, Math.floor(f));
    return c[i] + (c[i + 1] - c[i]) * (f - i);
  }

  /* ------------------------------------------------------------ squash / stretch (area preserving unless stated) */
  const ss = (k) => ({ sx: k, sy: 1 / k });         // k>1: wide/flat. area = 1
  /** piecewise-linear lookup of per-frame {sx,sy} tables; f = frames since event (continuous or int) */
  function tab2(tx, ty, f) {
    if (f < 0) return { sx: 1, sy: 1 };
    const n = tx.length; if (f >= n - 1) return { sx: tx[n - 1], sy: ty[n - 1] };
    if (CB2.cfg.quant30) { const k = Math.floor(f + 1e-6); return { sx: tx[k], sy: ty[k] }; }
    const k = Math.floor(f), r = f - k; return { sx: tx[k] + (tx[k + 1] - tx[k]) * r, sy: ty[k] + (ty[k + 1] - ty[k]) * r };
  }
  const sq = {
    /** knock-back (MAL f648-654): 1.43 x 0.71 along the axis, held 4 frames, then 1.20 / 1.10 / 1.03 -> 1. sx is ALONG the motion axis. */
    knockback(f, a = {}) { const k = a.amount || 1; const h = (v) => 1 + (v - 1) * k;
      return tab2([1.43, 1.43, 1.43, 1.43, 1.20, 1.10, 1.03, 1].map(h), [0.71, 0.71, 0.71, 0.71, 0.84, 0.91, 0.97, 1].map((v) => 1 + (v - 1) * k), f); },
    /** landing (ITA f94-100): height x0.86 width x1.20, 2 frames, relax in ~6 frames with a small rebound */
    landing(f) { return tab2([1.20, 1.20, 1.12, 1.06, 1.0, 0.98, 1.01, 1], [0.86, 0.86, 0.91, 0.95, 1.0, 1.02, 0.995, 1], f); },
    /** flight stretch (ITA f88-93): height x1.17 (sx 0.92 keeps the volume) */
    flight(f = 1) { return { sx: 1 / 1.17 * (1 - f) + f * (1 / 1.17), sy: 1.17 }; },
    /** slide-in (NL f217-226): width/height aspect 1.88 -> 0.93 -> 1.12 -> 1.0 in 10 frames (area kept) */
    slideIn(f) { const asp = [1.88, 1.57, 1.23, 1.06, 0.97, 0.93, 0.95, 1.04, 1.10, 1.12, 1.05, 1.0]; const n = asp.length;
      const x = f < 0 ? 0 : f >= n - 1 ? n - 1 : f; const k = Math.floor(x), r = CB2.cfg.quant30 ? 0 : x - k;
      const a = asp[k] + ((asp[Math.min(k + 1, n - 1)] - asp[k]) * r); return f < 0 ? { sx: 1, sy: 1 } : ss(Math.sqrt(a)); },
    /** drop-in from above (UK f119-125): 2.2 tall-stretch -> settle in ~6 frames (tall: aspect < 1) */
    dropIn(f) { const asp = [0.62, 0.70, 0.84, 0.95, 1.10, 1.04, 1.0]; return f < 0 ? { sx: 1, sy: 1 } : ss(Math.sqrt(asp[Math.min(asp.length - 1, Math.floor(f))] )); },
    /** pancake under a hit (MAL f880: aspect 3.5 is volume-breaking, kept as the reference extreme) */
    pancake(f) { return tab2([1.9, 1.9, 1.6, 1.3, 1.1, 1.0], [0.55, 0.55, 0.7, 0.85, 0.95, 1.0], f); },
    /** idle bounce: period = one beat, aspect amp 0.035, squash PEAK 44 ms before the kick. returns {sx,sy,dy} dy = lift in fractions of d (>0 up) */
    idle(t, kickT, period, amp = 0.045) {
      const ph = ((t - (kickT - 0.044)) / period) % 1;       // 0 = squash peak
      const c = Math.cos(2 * Math.PI * ph);
      const sy = 1 - amp * c, sx = 1 + amp * c * 0.9;
      return { sx, sy, dy: 0.012 * (1 - c) * 0.5 };
    },
  };

  /** impact punch on the victim: +amount scale on frame 0, then 8-10 frame decay (exponential) */
  function punchScale(f, amount = 0.08) { if (f < 0) return 1; const k = Math.floor(f + 1e-6); if (k === 0) return 1 + amount; return 1 + amount * 0.5 * Math.pow(0.68, k - 1) * (k > 9 ? 0 : 1); }
  /** 1 on the impact frame only */
  function hitFlash(f) { return f >= 0 && f < 1 ? 1 : 0; }
  /** velocity (world px / s) -> smear vector in world px (shutter 1 = full frame; cap 350 screen px by the caller) */
  function blurVec(vx, vy, shutter = 0.9, capPx = 350) {
    const k = shutter / F(); let x = vx * k, y = vy * k; const m = Math.hypot(x, y); if (m > capPx) { x *= capPx / m; y *= capPx / m; } return { x, y, len: Math.min(m, capPx) };
  }

  /* ------------------------------------------------------------ hat pop physics (world px, y down; relative to the resting hat) */
  /**  opts: {vx, vy (up, px/s positive = up), g, spin (deg total during flight 90..180), landDy (px the hat falls below its rest pos), e (bounce restitution), seed}
       returns {dx, dy, rot, blur:{x,y}, landed, hatOff:{dx,dy,rot,vx}}  */
  function hatPop(t, t0, o = {}) {
    const vx = o.vx ?? 160, vy = o.vy ?? 900, g = o.g ?? 2600, landDy = o.landDy ?? 300, e = o.e ?? 0.32;
    const spin = ((o.spin ?? 140) * Math.PI) / 180, T = t - t0;
    if (T < 0) return { dx: 0, dy: 0, rot: 0, blur: { x: 0, y: 0 }, landed: false, hatOff: { dx: 0, dy: 0, rot: 0, vx: 0 } };
    // flight 1: y(τ) = -vy τ + g τ²/2 ; hits y = landDy
    const disc = vy * vy + 2 * g * landDy, t1 = (vy + Math.sqrt(disc)) / g;
    const spinRate = spin / t1;
    let dx, dy, rot, vyn, vxn, landed = false;
    if (T < t1) { dx = vx * T; dy = -vy * T + 0.5 * g * T * T; rot = spinRate * T; vyn = -vy + g * T; vxn = vx; }
    else {
      // bounces
      let tt = T - t1, vb = (g * t1 - vy) * e;   // upward speed after bounce
      let x0 = vx * t1, rot0 = spin, vh = vx * 0.5;
      dx = x0; rot = rot0; dy = landDy; vyn = 0; vxn = 0; landed = true;
      for (let b = 0; b < 3; b++) {
        const tb = (2 * vb) / g;
        if (tt < tb) { dy = landDy - vb * tt + 0.5 * g * tt * tt; dx = x0 + vh * tt; rot = rot0 + 0.25 * spinRate * tt * (b === 0 ? 1 : 0); vyn = -vb + g * tt; vxn = vh; break; }
        tt -= tb; x0 += vh * tb; rot0 += 0.25 * spinRate * tb * (b === 0 ? 1 : 0); vh *= 0.4; vb *= e; dx = x0; rot = rot0; dy = landDy;
      }
    }
    const sp = Math.hypot(vxn, vyn), apex = clamp(1 - Math.abs(vyn) / (vy * 0.55), 0, 1);       // blur strongest near flight start / apex
    const bl = blurVec(vxn, vyn, 0.8, 120); const k = landed ? 0 : 1;
    return { dx, dy, rot, blur: { x: bl.x * k, y: bl.y * k }, apex, speed: sp, landed, hatOff: { dx, dy, rot, vx: vxn } };
  }

  CB2.motion = { ease, spring, bell, ss, sq, punchScale, hitFlash, blurVec, hatPop, tab2 };

  /* ================================================================ CAMERA ================================================================
     cam = CB2.cam.make({cx,cy,z}); events added in chronological order of t0:
       hold(t,{cx,cy,z})                     hard cut / absolute set
       move(t0,dur,{cx,cy,z},{sharp})        bell zoom / pan (peak/mean speed `sharp` 1.5-2.1; zoom interpolated in log space)
       punch(t0,{zoom,v:[vx,vy],decay,attack})  instant onset (attack = frames of ramp-up, 0-2); zoom = TOTAL fraction; v = PEAK screen px/frame; decay .66-.8; permanent, no overshoot
       whip(t0,{dir:[ux,uy],peak,decay,frames,zoomOut})  onset at impact, peak px/frame 57-105, decay .8/frame over 8-12 frames
       follow(t0,{to:{x,y},lag,decay,zoom})  camera drifts toward the landing spot (world), lag 0-2 frames, exp approach, never overshoots
       shake(t0,{amp,dur,decay})             decaying high-frequency screen shake (drops)
     at(t) -> {cx,cy,z,shakeX,shakeY,blurX,blurY,vx,vy}  (velocity in screen px / frame)                                                  */
  function make(init = {}) {
    const ev = [];
    const cam = { ev };
    const S0 = { cx: init.cx || 0, cy: init.cy || 0, lz: Math.log(init.z || 1) };

    function apply(t, withShake) {
      const S = { cx: S0.cx, cy: S0.cy, lz: S0.lz }; const sh = { x: 0, y: 0 };
      for (const e of ev) {
        if (e.t0 > t + 1e-9) break;
        const z = Math.exp(S.lz);
        const f = F() * (t - e.t0);
        switch (e.type) {
          case 'hold': S.cx = e.cx; S.cy = e.cy; S.lz = Math.log(e.z); break;
          case 'move': { const x = (t - e.t0) / e.dur; const p = x >= 1 ? 1 : bell(x, e.sharp);
            S.cx = e.f.cx + (e.to.cx - e.f.cx) * p; S.cy = e.f.cy + (e.to.cy - e.f.cy) * p; S.lz = e.f.lz + (e.to.lz - e.f.lz) * p; break; }
          case 'punch': case 'whip': {          // discrete per-frame velocity profile p_j (fast attack, exponential decay)
            const m = Math.min(e.n, Math.floor(f + 1e-6)); let sp = 0, sz = 0; for (let j = 0; j <= m; j++) { sp += e.p[j]; sz += e.p[j]; }
            const part = CB2.cfg.quant30 || m >= e.n ? 0 : (f - m) * e.p[Math.min(e.n, m + 1)];
            S.cx += (e.vx * (sp + part)) / e.z0; S.cy += (e.vy * (sp + part)) / e.z0; S.lz += e.dz * (sz + part) / e.P;
            break; }
          case 'follow': {
            const k = Math.max(0, f - e.lag), a = f < e.lag ? 0 : 1 - Math.pow(e.decay, k + 1);
            S.cx += (e.dx) * a; S.cy += (e.dy) * a; S.lz += e.dz * a; break; }
          case 'shake': break;
        }
      }
      if (withShake) {
        for (const e of ev) {
          if (e.type !== 'shake' || e.t0 > t) continue;
          const T = t - e.t0; if (T > e.dur) continue; const k = CB2.core.fidx(t, e.t0);
          const env = Math.pow(e.decay, k) * (1 - T / e.dur);
          const h1 = CB2.core.hash(k * 7 + e.seed), h2 = CB2.core.hash(k * 13 + e.seed + 99);
          const sg = k % 2 ? 1 : -1;
          sh.x += e.amp * env * sg * (0.55 + 0.45 * h1); sh.y += e.amp * env * (h2 - 0.5) * 1.4;
        }
      }
      return { S, sh };
    }

    const prof = (n, r, a) => { const p = []; let P = 0; for (let j = 0; j <= n; j++) { const v = Math.pow(r, Math.max(0, j - a)) * Math.min(1, (j + 1) / (a + 1)); p.push(v); P += v; } return { p, P }; };
    cam.hold = (t, c) => { ev.push({ type: 'hold', t0: t, cx: c.cx, cy: c.cy, z: c.z }); return cam; };
    cam.move = (t0, dur, to, o = {}) => {
      const f = apply(t0 - 1e-6, false).S; ev.push({ type: 'move', t0, dur, sharp: o.sharp || 1.8, f, to: { cx: to.cx ?? f.cx, cy: to.cy ?? f.cy, lz: Math.log(to.z ?? Math.exp(f.lz)) } }); return cam;
    };
    cam.punch = (t0, o = {}) => {
      const r = o.decay ?? 0.7, v = o.v || [0, -24], z0 = Math.exp(apply(t0 - 1e-6, false).S.lz), n = o.frames ?? 12, a = o.attack ?? 0, { p, P } = prof(n, r, a);
      ev.push({ type: 'punch', t0, vx: v[0], vy: v[1], p, P, n, dz: Math.log(1 + (o.zoom ?? 0.09)), z0 }); return cam;
    };
    cam.whip = (t0, o = {}) => {
      const u = o.dir || [1, 0], m = Math.hypot(u[0], u[1]) || 1, pk = o.peak ?? 80, r = o.decay ?? 0.78, z0 = Math.exp(apply(t0 - 1e-6, false).S.lz), n = o.frames ?? 12, a = o.attack ?? 0, { p, P } = prof(n, r, a);
      ev.push({ type: 'whip', t0, vx: (u[0] / m) * pk, vy: (u[1] / m) * pk, p, P, n, dz: Math.log(1 - (o.zoomOut ?? 0)), z0 }); return cam;
    };
    cam.follow = (t0, o = {}) => {
      const S = apply(t0 - 1e-6, false).S; ev.push({ type: 'follow', t0, lag: o.lag ?? 1, decay: o.decay ?? 0.74, dx: o.to.x - S.cx, dy: o.to.y - S.cy, dz: o.z ? Math.log(o.z) - S.lz : 0 }); return cam;
    };
    cam.shake = (t0, o = {}) => { ev.push({ type: 'shake', t0, amp: o.amp ?? 14, dur: o.dur ?? 0.4, decay: o.decay ?? 0.8, seed: o.seed ?? 1 }); return cam; };
    cam.sort = () => { ev.sort((a, b) => a.t0 - b.t0); return cam; };

    cam.at = (t, _inner) => {
      const tq = CB2.core.qt(t); const { S, sh } = apply(tq, true);
      const out = { cx: S.cx, cy: S.cy, z: Math.exp(S.lz), shakeX: sh.x, shakeY: sh.y, blurX: 0, blurY: 0, vx: 0, vy: 0 };
      if (!_inner) {
        const p = apply(tq - 1 / F(), false).S, z = out.z;      // finite-difference velocity in screen px/frame
        out.vx = (S.cx - p.cx) * z; out.vy = (S.cy - p.cy) * z;
        const zs = Math.abs(S.lz - p.lz) * 540;                    // zoom contributes a radial speed ~ edge travel
        const sp = Math.hypot(out.vx, out.vy);
        if (sp > 40) { out.blurX = Math.min(350, Math.abs(out.vx) * 0.9); out.blurY = Math.min(350, Math.abs(out.vy) * 0.9) * (Math.abs(out.vy) > 40 ? 1 : 0.5); }
        out.zoomRate = Math.exp(S.lz - p.lz) - 1; out.zoomSpeed = zs;
      }
      return out;
    };
    return cam;
  }

  const cx = () => CB2.cfg.W / 2, cy = () => CB2.cfg.H / 2;
  CB2.cam = {
    /** presets fitted to the measured per-frame numbers (scripts/cam_check.mjs, out/fx2/cam_envelope.png) */
    presets: { punch: { zoom: 0.15, decay: 0.66, frames: 10 }, dashCam: { zoom: 0.72, decay: 0.72, attack: 1, frames: 8 }, whip: { decay: 0.78, frames: 12 }, bell: { dur: 11 / 30, sharp: 1.9 }, shake: { amp: 14, dur: 0.4, decay: 0.8 } },
    make,
    toScreen(cam, x, y) { return { x: (x - cam.cx) * cam.z + cx() + cam.shakeX, y: (y - cam.cy) * cam.z + cy() + cam.shakeY }; },
    toWorld(cam, sx, sy) { return { x: (sx - cx() - cam.shakeX) / cam.z + cam.cx, y: (sy - cy() - cam.shakeY) / cam.z + cam.cy }; },
    /** set ctx so that world coordinates draw directly. NO rotation. */
    apply(ctx, cam) { ctx.setTransform(cam.z, 0, 0, cam.z, cx() - cam.cx * cam.z + cam.shakeX, cy() - cam.cy * cam.z + cam.shakeY); },
    reset(ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); },
  };
})();
