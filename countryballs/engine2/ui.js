/* engine2/ui.js : CB2.ui  subtitle, commentCard, titleCard, darkOverlay, outro  (numbers: study/ART.md 1.6-1.8, MAL 1.8, ITA 1.3) */
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});
  const C = () => CB2.core, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const W = () => CB2.cfg.W, H = () => CB2.cfg.H, K = () => CB2.cfg.W / 576;    // reference px -> our px
  const fr = (t, t0) => C().fidx(t, t0);

  /* ------------------------------------------------------------------ fonts */
  const FONTS = { sub: ['CB2Sub', 'league-gothic-latin-400-normal.woff2'], anton: ['CB2Anton', 'anton-latin-400-normal.woff2'], brush: ['CB2Brush', 'bangers-latin-400-normal.woff2'], bebas: ['CB2Bebas', 'bebas-neue-latin-400-normal.woff2'] };
  async function loadFonts(base = CB2.cfg.fontBase) {
    await Promise.all(Object.values(FONTS).map(async ([n, f]) => { try { const ff = new FontFace(n, `url(${base}${f})`); await ff.load(); document.fonts.add(ff); } catch (e) { console.warn('font missing', f); } }));
    return true;
  }
  const SUBFONT = () => "'CB2Sub','CB2Anton','Anton','Bebas Neue','Archivo Black',Impact,sans-serif";

  /* ------------------------------------------------------------------ subtitle: cap height 0.0625 W, white, stroke ~0.0078 W + soft drop, 2-frame pop-in, floats ABOVE the action (y anchor) */
  const POP = [0.61, 0.97, 1.0];
  function subtitle(ctx, o) {
    const f = fr(o.t, o.t0); if (f < 0) return; if (o.dur && o.t >= o.t0 + o.dur) return;
    const cap = (o.cap ?? 0.0625) * W(), font = o.font || SUBFONT();
    // font size so that cap height = cap : measure 'H'
    ctx.save(); ctx.font = `400 100px ${font}`; const m = ctx.measureText('H'); const capRatio = (m.actualBoundingBoxAscent || 70) / 100;
    const px = cap / capRatio; ctx.font = `400 ${px}px ${font}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
    const txt = (o.upper === false ? o.text : String(o.text).toUpperCase());
    let w = ctx.measureText(txt).width; const maxW = (o.maxW ?? 0.92) * W(); let fit = 1; if (w > maxW) fit = maxW / w;
    const pop = POP[Math.min(POP.length - 1, f)] * fit;
    const x = o.x ?? W() * 0.5, topY = o.y;                       // y = TOP of the capital letters
    ctx.translate(x, topY + cap); ctx.scale(pop, pop);
    ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    const sw = 2 * 0.0078 * W() * 1.07, drop = 0.0044 * W();       // stroke is centred: outer reach 0.0078 W
    ctx.fillStyle = 'rgba(8,10,15,0.5)'; ctx.strokeStyle = 'rgba(8,10,15,0.5)'; ctx.lineWidth = sw;       // soft drop (2-3 px @576 -> ~5 px)
    ctx.shadowColor = 'rgba(8,10,15,0.55)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = drop; ctx.strokeText(txt, 0, 0); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#080A0F'; ctx.lineWidth = sw; ctx.strokeText(txt, 0, 0);
    ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = o.bold ?? 0.0022 * W(); ctx.strokeText(txt, 0, 0); ctx.fillText(txt, 0, 0); ctx.restore();
    return { width: w * pop, cap };
  }

  /* ------------------------------------------------------------------ comment card (white YouTube card, 294 x 77 @576, slides from the top in 10 frames) */
  const SLIDE = [-65, -44, -28, -17, -10, -5, -3, -2, -1, 0];                       // card-bottom y - 87 per frame (MAL f7-16)
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
  function iconThumb(ctx, x, y, s, down) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, (down ? -1 : 1) * s / 24); ctx.translate(-12, -12);
    ctx.lineWidth = 1.9; ctx.strokeStyle = '#0F0F0F'; ctx.lineJoin = 'round';
    ctx.stroke(new Path2D('M2.5 10.5h3.7v10.5H2.5z M6.2 10.5l4.3-8c1.9 0 3 1.4 2.6 3.2l-.7 3.2h6c1.5 0 2.4 1.4 2.1 2.8l-1.4 6.3c-.3 1-1.1 1.5-2.1 1.5H6.2')); ctx.restore();
  }
  function iconComment(ctx, x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24); ctx.translate(-12, -12); ctx.lineWidth = 1.9; ctx.strokeStyle = '#0F0F0F'; ctx.lineJoin = 'round';
    ctx.stroke(new Path2D('M4 4.5h16v11H9.5L5 19.5v-4H4z')); ctx.restore();
  }
  function commentCard(ctx, o) {
    const f = fr(o.t, o.t0); const dur = o.dur ?? 3.5; if (f < 0 || o.t >= o.t0 + dur) return;
    const k = K(), lines = Array.isArray(o.lines) ? o.lines : [o.text || 'do malaysia next'];
    const w = 294 * k, h = (77 + (lines.length - 1) * 17) * k, x = (W() - w) / 2 + 0.0 * k, yFinal = (o.y ?? 11 * k);
    const y = yFinal + SLIDE[Math.min(SLIDE.length - 1, Math.floor(f))] * k * (CB2.cfg.quant30 ? 1 : 1);
    ctx.save(); ctx.fillStyle = '#FFFFFF'; rr(ctx, x, y, w, h, 8 * k); ctx.fill();
    // avatar
    ctx.fillStyle = o.avatar || '#0277BB'; ctx.beginPath(); ctx.arc(x + 25 * k, y + 25 * k, 12.5 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `500 ${15 * k}px Inter,Roboto,Arial,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText((o.initial || 'G').toUpperCase(), x + 25 * k, y + 26 * k);
    // handle line, body
    ctx.textAlign = 'left'; ctx.fillStyle = '#606060'; ctx.font = `500 ${8.9 * k}px Inter,Roboto,Arial,sans-serif`; ctx.fillText(o.handle || '@gesad007 \u2022 il y a 1 semaine', x + 47 * k, y + 17.5 * k);
    ctx.fillStyle = '#0A0F0F'; ctx.font = `400 ${11.9 * k}px Inter,Roboto,Arial,sans-serif`; lines.forEach((l, i) => ctx.fillText(l, x + 47 * k, y + (35.8 + i * 14) * k));
    // icons
    const iy = y + h - 19.5 * k; iconThumb(ctx, x + 53 * k, iy, 13.5 * k, false); iconThumb(ctx, x + 80 * k, iy, 13.5 * k, true); iconComment(ctx, x + 107 * k, iy, 13.5 * k);
    // 3 dots
    ctx.fillStyle = '#0F0F0F'; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(x + 281 * k, y + (19 + i * 3.6) * k, 0.95 * k, 0, 7); ctx.fill(); }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ title card (iris disc 1 frame, 3 flat tones, ~33 static 4 deg wedges from (0.50 W, 0.52 H), hard cut out) */
  const PALETTES = {
    mal: { base: '#131B3A', mid: '#1A2349', light: '#242E5F' },
    ita: { base: '#0B251D', mid: '#102F23', light: '#163E2F' },
    indo: { base: '#300A14', mid: '#4A1022', light: '#72192F' },
  };
  function wedges(seed, n = 33) {
    const rnd = C().rng(seed || 11), out = [], step = 360 / n;
    for (let i = 0; i < n; i++) { const w = 3.0 + rnd() * 2.2, c = i * step + (rnd() - 0.5) * (step - w) * 0.8 + step / 2; out.push({ a: c, w, tone: rnd() < 0.28 ? 'light' : 'mid' }); }
    return out;
  }
  /** o: {t,t0,dur=1.27, palette:'mal'|'ita'|'indo' or {base,mid,light}, hero:(ctx,{x,y,d})=>void, text | texts:[{t,text}], seed, cx=0.5, cy=0.52, heroY, textY} */
  function titleCard(ctx, o) {
    const pal = typeof o.palette === 'object' ? o.palette : PALETTES[o.palette || 'mal'] || PALETTES.mal, dur = o.dur ?? 1.27, f = fr(o.t, o.t0);
    const ax = (o.cx ?? 0.5) * W(), ay = (o.cy ?? 0.52) * H();
    if (f === -1) { ctx.save(); ctx.fillStyle = pal.base; ctx.beginPath(); ctx.arc(ax, ay, 0.62 * W(), 0, Math.PI * 2); ctx.fill(); ctx.restore(); return true; }  // 1-frame iris disc
    if (f < 0 || o.t >= o.t0 + dur) return false;
    ctx.save(); ctx.fillStyle = pal.base; ctx.fillRect(0, 0, W(), H());
    const R = Math.hypot(W(), H()) * 0.8;
    for (const w of wedges(o.seed, o.n || 33)) {
      const a0 = ((w.a - w.w / 2) * Math.PI) / 180, a1 = ((w.a + w.w / 2) * Math.PI) / 180;
      ctx.fillStyle = pal[w.tone]; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(a0) * R, ay + Math.sin(a0) * R); ctx.lineTo(ax + Math.cos(a1) * R, ay + Math.sin(a1) * R); ctx.closePath(); ctx.fill();
    }
    { const g = ctx.createRadialGradient(ax, ay, 0.12 * W(), ax, ay, 0.95 * W()); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0.08)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W(), H()); }   // reference radial falloff: wedges slightly lighter toward the edges
    ctx.restore();
    const d = (o.heroD ?? 0.40) * W();
    if (o.hero) o.hero(ctx, { x: W() / 2, y: (o.heroY ?? 0.585) * H(), d });
    let text = o.text; if (o.texts) { text = o.texts[0].text; for (const s of o.texts) if (o.t >= s.t) text = s.text; }
    if (text) subtitle(ctx, { text, t: o.t, t0: o.t0, y: (o.textY ?? 0.175) * H(), x: W() / 2 });
    return true;
  }

  /* ------------------------------------------------------------------ dark overlay: rgba(4,8,20,0.64) with the measured 11-frame ramp, 2-4 frame release incl. over-bright flash */
  const RAMP = [0.06, 0.13, 0.23, 0.35, 0.46, 0.58, 0.69, 0.78, 0.89, 0.96, 1];
  /** t0 = start of the ramp, t1 = release start (optional). returns {amount, flash} */
  function darkAmount(t, t0, t1, relFrames = 3) {
    let k = fr(t, t0); if (k < 0) return { amount: 0, flash: 0 };
    let a = RAMP[Math.min(10, k)]; let flash = 0;
    if (t1 != null && t >= t1) { const r = fr(t, t1); if (r >= relFrames) return { amount: 0, flash: 0 }; a = 1 - (r + 1) / (relFrames + 1); flash = [0.28, 0.12, 0.04][r] || 0; }
    return { amount: a, flash };
  }
  function darkOverlay(ctx, st) {
    const a = typeof st === 'number' ? st : st.amount, fl = typeof st === 'number' ? 0 : st.flash;
    if (a > 0) { ctx.save(); ctx.fillStyle = `rgba(4,8,20,${0.64 * a})`; ctx.fillRect(0, 0, W(), H()); ctx.restore(); }
    if (fl > 0) { ctx.save(); ctx.fillStyle = `rgba(255,255,255,${fl})`; ctx.fillRect(0, 0, W(), H()); ctx.restore(); }
  }

  /* ------------------------------------------------------------------ outro (ITA f1131-1183): plum monochrome in 3 frames, white divider growing upward, SUBSCRIBE / LIKE + thumb disc */
  const DIV = [0.26, 0.49, 0.58, 0.71, 0.80, 0.87, 0.90, 0.91, 0.95, 1];
  const THUMB = 'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z';
  let _tmp = null;
  function brushText(ctx, txt, x, y, px, stroke, skew = -0.2) {
    ctx.save(); ctx.translate(x, y); ctx.transform(1, 0, skew, 1, 0, 0); ctx.font = `400 ${px}px 'CB2Brush','Bangers','Anton',Impact,sans-serif`; ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.lineWidth = stroke * 2; ctx.strokeStyle = '#000'; ctx.strokeText(txt, 0, 0); ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.restore();
  }
  /** o: {t,t0,dur=1.67, scene:(ctx)=>void|canvas, y (centre of the text row, default 0.885 H)}. scene is drawn here (so we can desaturate it) */
  function outro(ctx, o) {
    const f = fr(o.t, o.t0), dur = o.dur ?? 1.67; if (f < 0 || o.t >= o.t0 + dur) return false;
    const k = clamp((f + 1) / 3, 0, 1);                         // 3-frame desaturation
    if (!_tmp) { _tmp = document.createElement('canvas'); _tmp.width = W(); _tmp.height = H(); }
    const tc = _tmp.getContext('2d'); tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, W(), H());
    if (typeof o.scene === 'function') o.scene(tc); else if (o.scene) tc.drawImage(o.scene, 0, 0);
    // plum gradient map (shadows tinted G/R .72, B/R .86; whites stay near #F9F7FB), blended in over 3 frames
    const id = tc.getImageData(0, 0, W(), H()), d = id.data, sm = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], l = 0.299 * r + 0.587 * g + 0.114 * b, s = sm((l - 100) / 130), lm = l * (0.72 + 0.28 * s);
      d[i] = r + (lm - r) * k; d[i + 1] = g + (lm * (0.72 + 0.28 * s) - g) * k; d[i + 2] = b + (lm * (0.86 + 0.14 * s) - b) * k;
    }
    tc.putImageData(id, 0, 0);
    ctx.save(); ctx.drawImage(_tmp, 0, 0);
    // divider
    const dh = DIV[Math.min(DIV.length - 1, f)] * H(), dw = 5.5 * K(), dx = 0.498 * W();
    ctx.fillStyle = '#FAF7FB'; ctx.fillRect(dx - dw / 2, H() - dh, dw, dh);
    // text
    const kk = K(), ty = (o.y ?? 0.885) * H(), fade = clamp((f - 2) / 6, 0, 1), bob = Math.sin((o.t - o.t0) * 2 * Math.PI * 1.1) * 1.6 * kk;
    if (f >= 2) {
      ctx.globalAlpha = fade;
      brushText(ctx, 'SUBSCRIBE', 26 * kk, ty + 24 * kk + bob, 62 * kk, 3.6 * kk);
      brushText(ctx, 'LIKE', 352 * kk, ty + 24 * kk + bob, 62 * kk, 3.6 * kk);
      const dcx = 502 * kk, dcy = ty + bob, dr = 46 * kk;
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(dcx, dcy, dr, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(dcx - dr * 0.66, dcy - dr * 0.64); ctx.scale(dr * 1.32 / 24, dr * 1.32 / 24);
      const p = new Path2D(THUMB); ctx.lineJoin = 'round'; ctx.lineWidth = 1.6; ctx.strokeStyle = '#000'; ctx.stroke(p); ctx.fillStyle = '#fff'; ctx.fill(p); ctx.restore();
    }
    ctx.restore(); return true;
  }
  /** small idle bob (px) the scene may add to balls/swords during the outro */
  const outroBob = (t, t0, ph = 0) => Math.sin((t - t0) * 2 * Math.PI * 1.1 + ph) * 1.8 * K();

  CB2.ui = { loadFonts, subtitle, commentCard, titleCard, PALETTES, wedges, darkAmount, darkOverlay, RAMP, outro, outroBob, brushText };
})();
