/* engine2/fx.js : CB2.fx  clean 2D impact FX measured from the Vioball references (study/ART.md section 5).
   Conventions: (ctx, cam, o).  World coords (x,y,d in world px, y down).  o.t = current time, o.t0 = event time.
   Everything is drawn WITHOUT outline except crack/dust; no cones, no triangles, no neon.  Frames are 30 fps events (CB2.core.fidx). */
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});
  const C = () => CB2.core;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const S = (cam, x, y) => CB2.cam.toScreen(cam, x, y);
  const fr = (o) => C().fidx(o.t, o.t0);           // frame index since event (k=0 on the event frame)
  const eo = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 2.2);

  /* lens-shaped sliver (pointed both ends) centred at (x,y), length L, thickness w, angle a */
  function lens(ctx, x, y, L, w, a) {
    const c = Math.cos(a), s = Math.sin(a), hx = (L / 2) * c, hy = (L / 2) * s, nx = -s * (w / 2) * 2, ny = c * (w / 2) * 2;
    ctx.beginPath(); ctx.moveTo(x - hx, y - hy); ctx.quadraticCurveTo(x + nx, y + ny, x + hx, y + hy); ctx.quadraticCurveTo(x - nx, y - ny, x - hx, y - hy); ctx.closePath(); ctx.fill();
  }

  /* ------------------------------------------------------------------ ring (1.7 d, white 10-12 % alpha, ~2.5 px @ d124, 6-9 frames) */
  function ring(ctx, cam, o) {
    const f = fr(o); const life = o.life || 7; if (f < 0 || f >= life) return;
    const p = f / (life - 1), z = cam.z, c = S(cam, o.x, o.y);
    const R = (o.r1 ?? 0.82) * o.d * z * (0.93 + 0.07 * eo(p)), a = (o.alpha ?? 0.34) * (f >= life - 2 ? 0.5 : 1);
    ctx.save(); ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = Math.max(2, 0.0165 * o.d * z);
    ctx.beginPath(); ctx.ellipse(c.x, c.y, R, R * (o.aspect || 1), 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }

  /* ------------------------------------------------------------------ spark ticks (4-6 white lens slivers, 14 x 2.5 px @ d124) */
  function sparks(ctx, cam, o) {
    const f = fr(o); const life = o.life || 3; if (f < 0 || f >= life) return;
    const n = o.n || 5, z = cam.z, c = S(cam, o.x, o.y), rnd = C().rng(o.seed || 7);
    const a0 = rnd() * Math.PI * 2;
    ctx.save(); ctx.fillStyle = '#fff';
    for (let i = 0; i < n; i++) {
      const ang = a0 + (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.7, rad = (o.r0 ?? 0.82) * o.d * z + (rnd() * 0.22 + 0.06 * f) * o.d * z;
      const L = 0.27 * o.d * z * (0.35 + 0.9 * rnd()) * (f === life - 1 ? 0.6 : 1), w = Math.max(3, 0.03 * o.d * z);
      lens(ctx, c.x + Math.cos(ang) * rad, c.y + Math.sin(ang) * rad * (o.aspect || 1), L, w, ang);
    }
    ctx.restore();
  }
  /* 4-pointed diamond sparks (slash aftermath): 3-5 per frame, 8-14 px @576, drift outward, 2-3 frames each */
  function diamonds(ctx, cam, o) {
    const f = fr(o); const life = o.life || 4; if (f < 0 || f >= life) return;
    const z = cam.z, c = S(cam, o.x, o.y), n = 4;
    ctx.save(); ctx.fillStyle = o.color || '#fff';
    for (let i = 0; i < n; i++) {
      const rnd = C().rng((o.seed || 3) * 17 + i * 31 + Math.floor(f / 2) * 7);   // each spark lives 2 frames
      const ang = rnd() * Math.PI * 2, rad = (0.3 + rnd() * 0.6 + 0.07 * (f % 2)) * (o.spread || 0.9) * o.d * z, L = (0.09 + rnd() * 0.08) * o.d * z * 1.9, w = L * 0.2;
      const x = c.x + Math.cos(ang) * rad, y = c.y + Math.sin(ang) * rad, a = rnd() * Math.PI;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(-L / 2, 0); ctx.quadraticCurveTo(0, w, L / 2, 0); ctx.quadraticCurveTo(0, -w, -L / 2, 0); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, -L / 6); ctx.quadraticCurveTo(w * 0.5, 0, 0, L / 6); ctx.quadraticCurveTo(-w * 0.5, 0, 0, -L / 6); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ dust pair (pills 0.16 d x 0.08 d, #D4D9F0 / underside #C7CEE5, no outline) */
  function dust(ctx, cam, o) {
    const f = fr(o); const life = o.life || 8; if (f < 0 || f >= life) return;
    const z = cam.z, d = o.d * z, c = S(cam, o.x, o.y), p = f / (life - 1);
    const out = 0.34 + 0.30 * (1 - Math.pow(0.68, f + 1)), sc = f >= life - 3 ? 1 - 0.32 * (f - (life - 3) + 1) : 1;
    ctx.save();
    for (const sd of o.sides || [-1, 1]) {
      for (let k = 0; k < (f >= 3 ? 2 : 1); k++) {         // main pill (+ small trailing pill from frame 3)
        const w = (k ? 0.12 : 0.16) * d * sc, h = (k ? 0.062 : 0.08) * d * sc;
        const px = c.x + sd * (out + (k ? -0.11 : 0)) * d, py = c.y - (0.012 + p * 0.03 + (k ? 0.012 : 0)) * d;
        ctx.fillStyle = '#C7CEE5'; ctx.beginPath(); ctx.roundRect(px - w / 2, py - h / 2, w, h, h / 2); ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.roundRect(px - w / 2, py - h / 2, w, h, h / 2); ctx.clip();
        ctx.fillStyle = '#D4D9F0'; ctx.beginPath(); ctx.roundRect(px - w / 2 - 1, py - h / 2 - h * 0.18, w + 2, h * 0.84, h / 2); ctx.fill(); ctx.restore();
      }
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ slash arcs (2-3 concentric thin tapered crescents, white-blue 40-55 %, no outline, 4-5 frames) */
  function crescent(ctx, cx, cy, r, a0, a1, w) {
    const N = 28, pts = [], ins = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = a0 + (a1 - a0) * u, th = w * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.8) * 0.5 + 0.0001;
      pts.push([cx + Math.cos(a) * (r + th), cy + Math.sin(a) * (r + th)]); ins.push([cx + Math.cos(a) * (r - th), cy + Math.sin(a) * (r - th)]);
    }
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); for (let i = N; i >= 0; i--) ctx.lineTo(ins[i][0], ins[i][1]); ctx.closePath(); ctx.fill();
  }
  /* o: {x,y pivot (hand) world, r radius world (blade tip distance), a0,a1 radians sweep (y down), d ball d, n arcs} */
  function slash(ctx, cam, o) {
    const f = fr(o); const life = o.life || 5; if (f < 0 || f >= life) return;
    const z = cam.z, c = S(cam, o.x, o.y), n = o.n || 3, sweep = o.a1 - o.a0;
    const head = f < 2 ? (f + 1) / 2 : 1, tail = f < 2 ? 0 : (f - 1) / (life - 1) * 0.9;
    const fade = f < 2 ? 1 : 1 - (f - 1) / life;
    const alpha = (o.alpha ?? 0.5) * fade, w0 = (o.w ?? 0.115) * o.d * z, gap = 0.03 * o.d * z;
    ctx.save();
    const arcs = [[0, 1, 1.0], [-gap * 1.3, 0.8, 0.3], [gap * 1.2, 0.62, 0.25]].slice(0, n);
    for (const [dr, len, wk] of arcs) {
      const s0 = o.a0 + sweep * tail, s1 = o.a0 + sweep * (tail + (head - tail) * len);
      const r = o.r * z + dr;
      for (const [k, al] of [[1.9, 0.35], [1.0, 1]]) {          // soft edge: wide faint pass + core pass
        const g = ctx.createLinearGradient(c.x + Math.cos(s0) * r, c.y + Math.sin(s0) * r, c.x + Math.cos(s1) * r, c.y + Math.sin(s1) * r), A = alpha * al * (k > 1 ? 0.45 : 1);
        g.addColorStop(0, `rgba(232,238,255,${A * 0.12})`); g.addColorStop(0.35, `rgba(232,238,255,${A * 0.8})`); g.addColorStop(1, `rgba(240,244,255,${Math.min(1, A * 1.15)})`); ctx.fillStyle = g;
        crescent(ctx, c.x, c.y, r, s0, s1, w0 * wk * k);
      }
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ blade smear: blade shape repeated 2-3x at the sweep angles, no ink, ~50 % */
  function bladePath(ctx, x, y, ang, len, w) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(0, -w / 2); ctx.lineTo(len * 0.9, -w / 2); ctx.lineTo(len, 0); ctx.lineTo(len * 0.9, w / 2); ctx.lineTo(0, w / 2); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function weaponSmear(ctx, cam, o) {
    const f = fr(o); const life = o.life || 3; if (f < 0 || f >= life) return;
    const z = cam.z, c = S(cam, o.x, o.y), n = o.n || 3;
    ctx.save(); ctx.fillStyle = o.color || '#BFC6DA'; ctx.globalAlpha = (o.alpha ?? 0.5) * (1 - f / life);
    for (let i = 0; i < n; i++) { const u = (i + 1) / n; bladePath(ctx, c.x, c.y, o.a0 + (o.a1 - o.a0) * u, o.len * z, o.w * z); }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ dash afterimage: 2-3 low-alpha ghosts; drawAt(ctx, ttime) draws the actor at that time */
  function afterimage(ctx, cam, o) {
    const n = o.n || 3, dt = o.dt || 1 / 30, a = o.alpha ?? 0.16;
    for (let k = n; k >= 1; k--) { ctx.save(); ctx.globalAlpha = a * (1 - (k - 1) / n); o.drawAt(ctx, o.t - k * dt * (o.step || 1)); ctx.restore(); }
  }

  /* ------------------------------------------------------------------ map-plane cracks (world space, persistent, flat) */
  function crackGeom(o) {
    const rnd = C().rng(Math.floor((o.seed || 1) * 9973) + 5), L = 1.25 * o.d, lines = [];
    const nMain = o.branches || 4, a0 = 0;
    const walk = (x, y, ang, len, w0, depth) => {
      const pts = [[x, y, w0]]; const segs = 6;
      for (let i = 1; i <= segs; i++) {
        ang += (rnd() - 0.5) * 0.5; x += Math.cos(ang) * len / segs; y += Math.sin(ang) * len / segs * 0.7;
        pts.push([x, y, w0 * (1 - Math.pow(i / segs, 2.0) * 0.97)]);
        if (depth < 1 && i >= 2 && i <= 3 && rnd() < 0.5) walk(x, y, ang + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.4), len * 0.42, w0 * 0.45, depth + 1);
      }
      lines.push(pts);
    };
    for (let i = 0; i < nMain; i++) walk(o.x, o.y, -0.12 * Math.PI + ((i + 0.5) / nMain) * 1.24 * Math.PI + (rnd() - 0.5) * 0.35, L * (0.5 + rnd() * 0.55), 0.05 * o.d * (0.7 + 0.3 * rnd()), 0);
    return lines;
  }
  function crack(ctx, cam, o) {
    const f = C().fidx(o.t, o.t0); if (f < 0) return;
    const g = clamp((f + 1) / 3, 0, 1), lines = crackGeom(o);
    ctx.save(); CB2.cam.apply(ctx, cam); if (o.clip) o.clip(ctx);
    ctx.fillStyle = o.color || '#0E1633';
    const hair = 1.1 / cam.z;
    for (const pts of lines) {
      const n = Math.max(2, Math.round(pts.length * g + 0.4)); const L = [], R = [];
      for (let i = 0; i < Math.min(n, pts.length); i++) {
        const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], r0 = pts[Math.max(i - 1, 0)];
        let tx = q[0] - r0[0], ty = q[1] - r0[1]; const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
        const w = Math.max(hair, p[2]) / 2; L.push([p[0] - ty * w, p[1] + tx * w]); R.push([p[0] + ty * w, p[1] - tx * w]);
      }
      ctx.beginPath(); L.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ speed-streak overlay for whips: thin screen-space lens streaks, never cones */
  function streaks(ctx, o) {
    const it = clamp(o.intensity ?? 1, 0, 1); if (it <= 0) return;
    const W = CB2.cfg.W, H = CB2.cfg.H, k = C().fidx(o.t, 0), u = o.dir || [1, 0], m = Math.hypot(u[0], u[1]) || 1, ux = u[0] / m, uy = u[1] / m;
    const n = Math.round(8 + 16 * it), diag = Math.hypot(W, H);
    ctx.save(); ctx.fillStyle = '#fff';
    for (let i = 0; i < n; i++) {
      const h = (j) => C().hash(k * 977 + i * 131 + j * 17 + (o.seed || 0));
      const off = (h(1) - 0.5) * diag, along = (h(2) - 0.5) * diag, len = (130 + h(3) * 330) * (0.6 + 0.4 * it), w = 1.6 + h(4) * 2.4;
      ctx.globalAlpha = (0.16 + 0.3 * h(5)) * it;
      lens(ctx, W / 2 - uy * off + ux * along, H / 2 + ux * off + uy * along, len, w, Math.atan2(uy, ux));
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ territory spawn bloom: small blob grows, then the caller hard-swaps the fill */
  function bloom(ctx, cam, o) {
    const f = C().fidx(o.t, o.t0), dur = o.dur || 3; if (f < 0) return { swapped: false };
    if (f >= dur) return { swapped: true };
    const c = S(cam, o.x, o.y), r = (10 + (((o.r1 ?? 120) * cam.z) - 10) * eo((f + 1) / dur));
    ctx.save(); if (o.clip) { CB2.cam.apply(ctx, cam); o.clip(ctx); CB2.cam.reset(ctx); }
    ctx.fillStyle = o.color || '#2D884A'; ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    return { swapped: false, r };
  }

  /* ------------------------------------------------------------------ smear compositing: draw src (canvas) averaged along (vx,vy) screen px */
  function smear(ctx, src, vx, vy, steps) {
    const len = Math.hypot(vx, vy); if (len < 2) { ctx.drawImage(src, 0, 0); return; }
    // directional (motion) blur: anisotropic gaussian through an SVG filter (smooth, no ghosting); falls back to an averaged copy stack
    const sdx = Math.abs(vx) / 3.2, sdy = Math.abs(vy) / 3.2;
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="' + sdx.toFixed(2) + ' ' + sdy.toFixed(2) + '" edgeMode="duplicate"/></filter></svg>';
      const W = src.width, H = src.height, kx = 1 + 5 * sdx / W, ky = 1 + 5 * sdy / H;   // slight overscale hides the transparent blur edge
      ctx.save(); ctx.filter = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '#f")'; ctx.translate(W / 2, H / 2); ctx.scale(kx, ky); ctx.drawImage(src, -W / 2, -H / 2); ctx.restore();
      if (ctx.filter !== undefined) return;
    } catch (e) { /* fall through */ }
    const n = steps || Math.min(96, Math.max(4, Math.ceil(len / 3.5)));
    ctx.save();
    for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : i / (n - 1) - 0.5; ctx.globalAlpha = 1 / (i + 1); ctx.drawImage(src, vx * u, vy * u); }
    ctx.restore();
  }

  CB2.fx = { ring, sparks, diamonds, dust, slash, weaponSmear, bladePath, afterimage, crack, crackGeom, streaks, bloom, smear, lens,
    hatPop: (...a) => CB2.motion.hatPop(...a), blurVec: (...a) => CB2.motion.blurVec(...a) };

  /** convenience: the full clash impact (flash handled by the ball renderer via hitFlash): ring + sparks (+ dust when grounded) */
  CB2.fx.impact = (ctx, cam, o) => { ring(ctx, cam, o); sparks(ctx, cam, Object.assign({ seed: 7 }, o)); if (o.grounded) dust(ctx, cam, { x: o.x, y: o.gy ?? o.y, d: o.d, t: o.t, t0: o.t0 }); };
})();
