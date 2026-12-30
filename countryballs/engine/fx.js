// FX + archipelago map. All pure functions of their inputs.
(function () {
  const CB = window.CB; const { clamp, lerp, E, hash } = CB;

  // ---------------- Archipelago (lon,lat polygons -> vector shapes) ----------------
  const ISL = {
    sumatra: [[95.3, 5.6], [97.5, 5.2], [100, 3.5], [103, 1], [104.6, -1.5], [106, -3], [106, -5.9], [104.5, -5.8], [102, -4], [100.5, -2], [98.5, 0.5], [97, 2.2], [95.5, 3.5]],
    java: [[105.2, -6.8], [108, -6.3], [110.5, -6.7], [112.8, -6.9], [114.5, -7.7], [114.4, -8.7], [111, -8.2], [108, -7.8], [106, -7.3]],
    borneo: [[109, 1], [110.5, 1.8], [111.8, 2.6], [113.5, 3.8], [115.2, 5], [116.8, 6.8], [118.2, 5.8], [119, 5], [117.8, 3.5], [118, 1.2], [117.5, -0.5], [116.5, -2], [116, -3.8], [114.5, -4], [112.5, -3.3], [110.5, -3], [110, -1.5], [108.9, -1]],
    sulawesi: [[119.5, 0.8], [121, 1.2], [123, 1.2], [125, 1.5], [124.5, 0.7], [122, 0.5], [121.5, -0.8], [123, -0.8], [122.8, -2], [121.7, -1.8], [121.3, -3], [122.4, -4.8], [121.8, -5.5], [120.5, -4], [120.4, -3], [119.5, -5.5], [119.4, -4], [118.8, -2.5], [119.8, 0]],
    papua: [[131, -1], [134, -0.7], [134.5, -3], [136, -2.7], [138.5, -1.8], [141, -2.6], [141, -9], [139.5, -8.2], [138, -8.4], [137.5, -7.2], [135.5, -4.8], [133, -4], [132.5, -2.8]],
    halma: [[127.6, 1.5], [128.4, 1.8], [128.2, 0.4], [128.4, -0.8], [127.8, -0.4], [127.8, 0.6]],
    seram: [[128, -3], [130.6, -2.9], [130.8, -3.5], [128.4, -3.8]],
    bali: [[114.5, -8.1], [115.7, -8.2], [115.4, -8.8], [114.7, -8.7]], lombok: [[116, -8.4], [116.7, -8.4], [116.6, -9], [116, -8.9]], sumbawa: [[117, -8.4], [119, -8.5], [118.8, -9], [117.2, -8.9]],
    flores: [[119.8, -8.4], [122.8, -8.3], [122.8, -8.8], [120, -8.9]], timor: [[123.5, -9.3], [125.5, -9.1], [127, -8.4], [127, -8.9], [124.5, -10.3], [123.6, -10.2]],
  };
  function smoothPoly(pts) { const n = pts.length; let d = ''; const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m0 = mid(pts[n - 1], pts[0]); d += `M${m0[0].toFixed(1)} ${m0[1].toFixed(1)}`;
    for (let i = 0; i < n; i++) { const p = pts[i], m = mid(p, pts[(i + 1) % n]); d += `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`; } return d + 'Z'; }
  const mapCache = {};
  CB.mapPaths = function (cx, cy, s) {
    const key = [cx, cy, s].join(','); if (mapCache[key]) return mapCache[key];
    const out = {}; for (const k in ISL) out[k] = new Path2D(smoothPoly(ISL[k].map(([lo, la]) => [cx + (lo - 118) * s, cy - (la + 2) * s]))); return (mapCache[key] = out);
  };
  // glow: 0..1 territory glow strength; pulse 0..1 beat pulse; fill colour crimson
  CB.drawMap = function (ctx, o) {
    const paths = CB.mapPaths(o.cx, o.cy, o.s), glow = o.glow == null ? 1 : o.glow, pulse = o.pulse || 0;
    ctx.save(); ctx.lineJoin = 'round';
    for (const k in paths) {
      const p = paths[k];
      if (glow > 0.01) { ctx.save(); ctx.shadowColor = `rgba(255,${120 + 80 * pulse | 0},60,${0.95 * glow})`; ctx.shadowBlur = (46 + 40 * pulse) * glow; ctx.fillStyle = '#d4182c'; ctx.fill(p); ctx.fill(p); ctx.restore(); }
      ctx.fillStyle = o.fill || '#d4182c'; ctx.fill(p);
      // lit inner band
      ctx.save(); ctx.clip(p); ctx.strokeStyle = `rgba(255,${200 - 40 * pulse | 0},120,${0.55 * glow})`; ctx.lineWidth = 34; ctx.stroke(p); ctx.strokeStyle = `rgba(255,255,255,${0.35 * glow})`; ctx.lineWidth = 10; ctx.stroke(p); ctx.restore();
      ctx.strokeStyle = CB.INK; ctx.lineWidth = CB.OUT; ctx.stroke(p);
    }
    ctx.restore();
  };

  // ---------------- cracks ----------------
  CB.genCrack = function (seed, power = 1) {
    const lines = []; const nb = 4 + Math.floor(hash(seed) * 2);
    for (let b = 0; b < nb; b++) {
      let a = (b / nb) * Math.PI * 2 + (hash(seed + b * 3.1) - 0.5) * 0.7, x = 0, y = 0; const pts = [[0, 0]]; const L = (110 + hash(seed + b * 7.7) * 130) * power; let len = 0;
      while (len < L) { const st = 30 + hash(seed + b * 13 + len) * 34; a += (hash(seed + b * 5 + len * 0.13) - 0.5) * 0.9; x += Math.cos(a) * st; y += Math.sin(a) * st * 0.62; len += st; pts.push([x, y]);
        if (len > L * 0.4 && !pts.branch && hash(seed + b * 9.9) < 0.75) { pts.branch = true; const bp = pts.length - 1; let bx = x, by = y, ba = a + (hash(seed + b) > 0.5 ? 0.9 : -0.9); const bl = [[bx, by]]; for (let k = 0; k < 3; k++) { ba += (hash(seed + b + k * 2.3) - 0.5) * 0.8; bx += Math.cos(ba) * 28; by += Math.sin(ba) * 28 * 0.62; bl.push([bx, by]); } lines.push(bl); } }
      lines.push(pts);
    } return lines;
  };
  CB.drawCrack = function (ctx, lines, x, y, prog, alpha = 1, only) {
    ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.globalAlpha *= alpha;
    for (const pass of (only == null ? [0, 1] : [only])) for (const ln of lines) {
      const n = Math.max(1, Math.floor((ln.length - 1) * prog)); const frac = (ln.length - 1) * prog - n + 1;
      ctx.beginPath(); ctx.moveTo(ln[0][0], ln[0][1]);
      for (let i = 1; i <= n && i < ln.length; i++) { let px = ln[i][0], py = ln[i][1]; if (i === n && prog < 1) { px = lerp(ln[i - 1][0], px, clamp(frac)); py = lerp(ln[i - 1][1], py, clamp(frac)); } ctx.lineTo(px, py); }
      if (pass === 0) { ctx.strokeStyle = CB.INK; ctx.lineWidth = CB.OUT; } else { ctx.strokeStyle = 'rgba(255,238,170,0.95)'; ctx.lineWidth = 2; }
      ctx.stroke();
    } ctx.restore();
  };

  // ---------------- speed lines ----------------
  CB.speedlines = function (ctx, cx, cy, t, o) {
    const n = o.n || 64, r0 = o.r0 || 180, r1 = o.r1 || 1400, fr = o.fps || 24, step = Math.floor(t * fr);
    ctx.save(); ctx.fillStyle = o.color || 'rgba(255,255,255,0.8)';
    for (let i = 0; i < n; i++) {
      const h = hash(i * 1.37 + (o.seed || 0)), h2 = hash(i * 3.91 + step * 0.17 + (o.seed || 0)), a = (i / n) * Math.PI * 2 + (h - 0.5) * (Math.PI * 2 / n);
      const rr0 = r0 * (1 + h2 * 0.9), rr1 = r1 * (0.7 + h * 0.5), w = (o.w || 0.035) * (0.5 + h2) * (o.k == null ? 1 : o.k);
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * rr0, cy + Math.sin(a) * rr0); ctx.lineTo(cx + Math.cos(a - w) * rr1, cy + Math.sin(a - w) * rr1); ctx.lineTo(cx + Math.cos(a + w) * rr1, cy + Math.sin(a + w) * rr1); ctx.closePath(); ctx.fill();
    } ctx.restore();
  };

  // ---------------- smear arc (swing) ----------------
  CB.smear = function (ctx, cx, cy, r, a0, a1, thick, alpha = 0.72, color = '#ffffff') {
    const N = 22; ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color; ctx.beginPath();
    for (let i = 0; i <= N; i++) { const u = i / N, a = lerp(a0, a1, u); ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    for (let i = N; i >= 0; i--) { const u = i / N, a = lerp(a0, a1, u), w = thick * Math.pow(u, 1.3); ctx.lineTo(cx + Math.cos(a) * (r - w), cy + Math.sin(a) * (r - w)); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  };

  // ---------------- comic impact burst ----------------
  CB.burst = function (ctx, x, y, r, k, o = {}) { // k = age 0..1
    if (k < 0 || k > 1) return; const sc = E.outBack(clamp(k * 9)) * (1 - E.in3(clamp((k - 0.55) / 0.45)) * 0.6); const n = o.n || 11, rot = (o.rot || 0) + k * 0.15;
    const build = (rr) => { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, rd = (i % 2 ? 0.5 : 1) * rr * (i % 2 ? 1 : 0.8 + hash(i + (o.seed || 0)) * 0.4) * sc; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rd, y + Math.sin(a) * rd); } ctx.closePath(); };
    ctx.save(); ctx.lineJoin = 'miter'; ctx.miterLimit = 3; build(r); ctx.fillStyle = o.c1 || '#fff6a8'; ctx.fill(); ctx.strokeStyle = CB.INK; ctx.lineWidth = CB.OUT; ctx.stroke(); build(r * 0.55); ctx.fillStyle = o.c2 || '#ffffff'; ctx.fill(); ctx.restore();
  };
  CB.ring = function (ctx, x, y, r0, r1, k, color = '#fff', w0 = 26, squash = 1) {
    if (k < 0 || k > 1) return; ctx.save(); ctx.strokeStyle = color; ctx.globalAlpha *= 1 - k * k; ctx.lineWidth = w0 * (1 - k); ctx.beginPath(); ctx.ellipse(x, y, lerp(r0, r1, E.out3(k)), lerp(r0, r1, E.out3(k)) * squash, 0, 0, 7); ctx.stroke(); ctx.restore();
  };
  CB.sparks = function (ctx, x, y, k, o = {}) { // radial spark lines
    if (k < 0 || k > 1) return; const n = o.n || 12; ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = o.c || '#fff2a0'; ctx.lineWidth = 6 * (1 - k) + 2;
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + hash(i + (o.seed || 0)) * 0.5, r0 = (o.r0 || 30) + E.out3(k) * (o.r1 || 150) * (0.6 + hash(i * 2 + 1)), r1 = r0 + (30 + hash(i) * 40) * (1 - k); ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); ctx.stroke(); }
    ctx.restore();
  };
  CB.poof = function (ctx, x, y, k, s = 1) { // dust cloud, outlined
    if (k < 0 || k > 1) return; ctx.save(); ctx.globalAlpha *= 1 - E.in2(k); const sc = E.out3(k);
    for (let i = 0; i < 5; i++) { const a = Math.PI * (0.05 + i * 0.225), d = 70 * s * sc, r = (22 + hash(i) * 12) * s * (0.6 + sc * 0.6); const px = x + Math.cos(a + Math.PI) * d * (i < 3 ? 1 : -1) * 0, ax = x + (i - 2) * 54 * s * sc, ay = y - Math.abs(i - 2) * 6 * s - 20 * s * sc;
      ctx.beginPath(); ctx.arc(ax, ay, r, 0, 7); ctx.fillStyle = '#f4efe4'; ctx.fill(); ctx.strokeStyle = CB.INK; ctx.lineWidth = 5; ctx.stroke(); }
    ctx.restore();
  };
  CB.dizzyStars = function (ctx, x, y, t, rx = 70, n = 3) { ctx.save(); for (let i = 0; i < n; i++) { const a = t * 5 + i * 6.283 / n; const sx = x + Math.cos(a) * rx, sy = y + Math.sin(a) * rx * 0.28; CB.drawLayer(ctx, { d: CB.star(0, 0, 18, 8, 5), f: '#ffe14a', lw: 4 }, CB.mat(sx, sy, a * 0.5)); } ctx.restore(); };
  CB.vignette = function (ctx, a, color = '0,0,0', inner = 0.35) {
    if (a <= 0) return; const g = ctx.createRadialGradient(540, 960, 1920 * inner * 0.5, 540, 960, 1250); g.addColorStop(0, `rgba(${color},0)`); g.addColorStop(1, `rgba(${color},${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
  };
})();
