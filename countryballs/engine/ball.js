// Countryball renderer: sphere-wrapped flag, cel crescent, 7px ink outline, mouthless eyes, hats, weapons, bandages.
(function () {
  const CB = window.CB; const { circ, ell } = CB;
  const CIRC = new Path2D(circ(0, 0, 100));
  const CEL = new Path2D(circ(0, 0, 100) + circ(-17, -19, 100));
  const GLINT = new Path2D(ell(-46, -54, 17, 9));

  CB.ballMatrix = function (p) { // world matrix of ball-local space (R=100 units)
    let sa = p.sa == null ? 1 : p.sa, sb = p.sb == null ? 1 : p.sb; const R = p.R, ax = (p.ax || 0) * 180 / Math.PI;
    const mA = p.maxAspect || 1.3; { const k = Math.sqrt(sa * sb), r = Math.max(1 / mA, Math.min(mA, sa / sb)); sa = k * Math.sqrt(r); sb = k / Math.sqrt(r); }
    return new DOMMatrix().translate(p.cx, p.cy).rotate(ax).scale(sa, sb).rotate(-ax).rotate((p.rot || 0) * 180 / Math.PI).scale(R / 100);
  };
  CB.ballPoint = (p, lx, ly) => { const pt = CB.ballMatrix(p).transformPoint(new DOMPoint(lx, ly)); return { x: pt.x, y: pt.y }; };

  // sphere-wrapped flag rendered once to a 3x supersampled disc (cached by look offset), then minified with smoothing = clean stripes
  const DISC = new Map(); const KS = 3;
  function flagDisc(country, lookX, lookY) {
    const lx = Math.round(lookX * 24) / 24, ly = Math.round(lookY * 24) / 24, key = country + lx + ',' + ly; let cv = DISC.get(key); if (cv) return cv;
    if (DISC.size > 400) DISC.clear();
    const tex = CB.flagTex(country), S = tex.width, N = 200 * KS; cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.fillStyle = CB.flagMain[country] || '#fff'; c.fillRect(0, 0, N, N); const off = lx * 0.07;
    for (let px = 0; px < N; px++) {
      const dx = (px + 0.5) / KS - 100, xm = Math.max(-99.6, Math.min(99.6, dx)); const hh = Math.sqrt(10000 - xm * xm); const lon = Math.asin(xm / 100); const u = 0.5 + lon / Math.PI * 0.95 + off;
      const sw = Math.max(1.0, 1 / (Math.PI * Math.sqrt(1 - xm * xm / 10000)) * 0.95 * S / (100 * KS)); const sx = Math.max(0, Math.min(S - sw, u * S - sw / 2));
      c.drawImage(tex, sx, 0, sw, S, px, (100 - hh + ly * 5) * KS, 1.05, hh * 2 * KS);
    }
    DISC.set(key, cv); return cv;
  }
  function drawFlag(ctx, country, lookX, lookY) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(flagDisc(country, lookX, lookY), -100, -100, 200, 200); }

  const WRAP = [
    { d: 'M-112 -34 L112 -74 L112 -34 L-112 6 Z', f: '#f7f2e6', lw: 5 },
    { d: 'M-70 -20 l-4 -28 M-30 -28 l-4 -28 M10 -36 l-4 -28 M50 -44 l-4 -28', f: null, sc: 'rgba(120,100,80,.55)', lw: 3 },
  ];
  const PLASTER = [
    { d: 'M-36 -15 L36 -15 L36 15 L-36 15 Z', f: '#ecc79d', lw: 5 }, { d: 'M-12 -15 L12 -15 L12 15 L-12 15 Z', f: '#f6e2c8', lw: 3 },
    { d: 'M-27 -6 l4 0 M-27 6 l4 0 M23 -6 l4 0 M23 6 l4 0', f: null, lw: 3 },
  ];

  function eyeSet(ctx, M, p, kind, blink) {
    const k = blink > 0.5 && kind !== 'squint' && kind !== 'happy' ? 'blink' : kind;
    const lx = (p.look && p.look.x) || 0, ly = (p.look && p.look.y) || 0;
    const sp = p.eyeSep || 36, ey = (p.eyeY == null ? -6 : p.eyeY) + ly * 7;
    const es = p.eyeScale || 1;
    for (const side of [-1, 1]) {
      const m = new DOMMatrix(M).translate(side * sp + lx * 10, ey).scale(-side * es, es); // canonical LEFT eye: inner = +x. side=-1 => scale(+1)
      CB.drawLayers(ctx, CB.EYE[k] || CB.EYE.neutral, m);
      if (p.tears) { const t = new DOMMatrix(M).translate(side * (sp + 12), ey + 34 + ((p.tearPhase || 0) % 1) * 18).scale(0.8); CB.drawLayers(ctx, CB.TEAR, t); }
    }
  }

  CB.drawShadow = function (ctx, x, gy, R, h = 0, a = 1) {
    const sc = Math.max(0.35, 1 - h / 900), rx = R * 0.92 * sc, ry = rx * 0.2;
    ctx.save(); ctx.fillStyle = CB.style.shadow_color.replace(/[\d.]+\)$/, v => (parseFloat(v) * a * (0.6 + 0.4 * sc)).toFixed(3) + ')'); ctx.beginPath(); ctx.ellipse(x, gy, rx, ry, 0, 0, 7); ctx.fill(); ctx.restore();
  };

  // Detached hat (world pose). h = {kind, x, y, rot, s}
  CB.drawHatWorld = function (ctx, h) { CB.drawLayers(ctx, CB.HAT[h.kind], CB.mat(h.x, h.y, h.rot || 0, h.s || 1)); };

  CB.drawWeapon = function (ctx, w, p) { // w: {kind, x,y (world hand), ang, s}
    const W = CB.WEAP[w.kind]; CB.drawLayers(ctx, W.layers, CB.mat(w.x, w.y, w.ang, (w.s || 1) * p.R / 100 * (w.flip ? 1 : 1), (w.s || 1) * p.R / 100 * (w.flip || 1)));
  };

  CB.drawBall = function (ctx, p) {
    if (p.alpha != null && p.alpha <= 0.001) return;
    ctx.save(); if (p.alpha != null) ctx.globalAlpha *= p.alpha;
    const M = CB.ballMatrix(p), ink = CB.INK, ow = CB.OUT; const BASE = ctx.getTransform(); const TM = new DOMMatrix(BASE).multiplySelf(M);
    // aura / glow
    if (p.glow && p.glow.a > 0) {
      const g = ctx.createRadialGradient(p.cx, p.cy, p.R * 0.6, p.cx, p.cy, p.R * (1.9 + (p.glow.r || 0)));
      g.addColorStop(0, CB.rgba(p.glow.c, 0.85 * p.glow.a)); g.addColorStop(1, CB.rgba(p.glow.c, 0)); ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.cx, p.cy, p.R * (1.9 + (p.glow.r || 0)), 0, 7); ctx.fill();
    }
    // back weapons
    for (const w of p.weapons || []) if (w.back) CB.drawWeapon(ctx, w, p);
    // body: flag clipped to circle
    ctx.save(); ctx.setTransform(TM); ctx.clip(CIRC);
    ctx.fillStyle = CB.flagMain[p.country] || '#fff'; ctx.fillRect(-101, -101, 202, 202);
    drawFlag(ctx, p.country, (p.look && p.look.x) || 0, (p.look && p.look.y) || 0);
    // bandages (clipped inside ball)
    ctx.restore();
    if (p.bandage) {
      ctx.save(); ctx.clip(CB.worldPath(CIRC, M));
      if (p.bandage >= 2) CB.drawLayers(ctx, WRAP, new DOMMatrix(M).rotate(-4));
      CB.drawLayers(ctx, PLASTER, new DOMMatrix(M).translate(-42, 48).rotate(-24));
      if (p.bandage >= 3) CB.drawLayers(ctx, PLASTER, new DOMMatrix(M).translate(46, 30).rotate(28).scale(0.85));
      ctx.restore();
    }
    ctx.save(); ctx.setTransform(TM); ctx.clip(CIRC);
    ctx.fillStyle = CB.style.cel_shade_color; ctx.fill(CEL, 'evenodd');
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fill(GLINT);
    ctx.restore();
    // outline (uniform 7px, in world space so squash never thickens it)
    ctx.lineWidth = ow; ctx.strokeStyle = ink; ctx.lineJoin = 'round'; ctx.stroke(CB.worldPath(CIRC, M));
    // eyes
    eyeSet(ctx, M, p, p.eye || 'neutral', p.blink || 0);
    // hat (attached)
    if (p.hat && p.hat.kind && !p.hat.off) {
      const hm = new DOMMatrix(M).translate((p.hat.x || 0), -94 + (p.hat.y || 0)).rotate(p.hat.rot || -6).scale(p.hat.s || 1);
      if (p.hat.glow) { ctx.save(); ctx.shadowColor = '#ffd84d'; ctx.shadowBlur = 40 * p.hat.glow; CB.drawLayers(ctx, CB.HAT[p.hat.kind], hm); ctx.restore(); }
      CB.drawLayers(ctx, CB.HAT[p.hat.kind], hm);
    }
    // front weapons
    for (const w of p.weapons || []) if (!w.back) {
      if (w.glow) { ctx.save(); ctx.shadowColor = '#ffe27a'; ctx.shadowBlur = 36 * w.glow; CB.drawWeapon(ctx, w, p); ctx.restore(); }
      CB.drawWeapon(ctx, w, p);
    }
    ctx.restore();
  };
})();
