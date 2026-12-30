// Flat 2D Southeast Asia map from Natural Earth (npm world-atlas countries-10m, Mercator, simplified by scripts/build_map.mjs).
// Era colouring: Natural Earth has NO historical vectors, so "eras" re-colour MERGED MODERN units (approximation).
(function () {
  const CB = window.CB, D = window.CB_MAPDATA; const { clamp, lerp } = CB;
  CB.mapK = D.K;
  CB.mapP = (lon, lat) => ({ x: (lon - D.lon0) * D.K, y: (D.mTop - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI) * D.K });
  const paths = {}, grp = {}; const land = new Path2D();
  for (const c in D.countries) { paths[c] = new Path2D(D.countries[c].join('')); land.addPath(paths[c]); }
  for (const g in D.idn) grp[g] = new Path2D(D.idn[g].join(''));
  CB.landPath = land; CB.idnGroups = Object.keys(grp);
  const MODERN = { IDN: '#e8c3b4', MYS: '#c6d89a', SGP: '#f3e17c', BRN: '#e8b57e', TLS: '#b4cfe8', PHL: '#d8c1e2', THA: '#f0d89a', VNM: '#b4d9c6', KHM: '#d8b7a6', LAO: '#cbe3a4', MMR: '#e6bfcf', PNG: '#c3d9ae', AUS: '#ecd8a6', CHN: '#d8d1c3', IND: '#e1d0af', BGD: '#c6dfcf', TWN: '#d8c1e2', SLB: '#c3d9ae' };
  const BRIT = '#e8a4b4';
  const COLONIAL = { IDN: '#f1b47c' /* Dutch East Indies */, TLS: '#9ed49a' /* Portuguese Timor */, MYS: BRIT, SGP: BRIT, BRN: BRIT, MMR: BRIT, IND: BRIT, BGD: BRIT, PHL: '#e9d683' /* Spanish/US Philippines */, VNM: '#8eb4e6', LAO: '#8eb4e6', KHM: '#8eb4e6' /* French Indochina */, THA: '#d6e6a0' /* Siam */, AUS: '#cbb98e', PNG: '#b8a78f', CHN: '#d5d0c6', TWN: '#cdbfe0', SLB: '#b8a78f' };
  CB.OCEAN = '#8aa1bf'; const BORDER = '#34435b';
  // o: {era 0..1, px (world units per screen px), hi:{group:k 0..1}, glow, all (k for all of IDN)}
  CB.drawGeoMap = function (ctx, o) {
    const era = o.era || 0, px = o.px || 1; ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = 3.5 * px; ctx.strokeStyle = BORDER;
    for (const c in paths) { if (c === 'IDN') continue; ctx.fillStyle = CB.mix(MODERN[c], COLONIAL[c], era); ctx.fill(paths[c]); }
    const base = CB.mix(MODERN.IDN, COLONIAL.IDN, era);
    for (const c in paths) { if (c === 'IDN') continue; ctx.stroke(paths[c]); }
    const RED = '#e5243b';
    for (const g in grp) { const k = clamp((o.hi && o.hi[g] != null ? o.hi[g] : 0) + (o.all || 0)); ctx.fillStyle = k > 0 ? CB.mix(rgbHex(base), RED, k) : base;
      if (k > 0.6 && o.glow) { ctx.save(); ctx.shadowColor = 'rgba(255,70,80,0.9)'; ctx.shadowBlur = 9 * px; ctx.fill(grp[g]); ctx.restore(); }
      ctx.fill(grp[g]); if (k > 0.5) { ctx.save(); ctx.clip(grp[g]); ctx.strokeStyle = 'rgba(255,214,218,0.85)'; ctx.lineWidth = 12 * px; ctx.stroke(grp[g]); ctx.restore(); } }
    ctx.strokeStyle = BORDER; for (const g in grp) ctx.stroke(grp[g]);
    ctx.restore();
  };
  function rgbHex(c) { if (c[0] === '#') return c; const m = c.match(/\d+/g).map(Number); return '#' + m.map(v => v.toString(16).padStart(2, '0')).join(''); }
  // stage anchor: stage point (ax,ay) shows map lon/lat at scale f (map-px -> stage-px)
  CB.stage = { lon: 111, lat: -7.0, ax: 540, ay: 1400, f: 0.45 };
  CB.drawStageMap = function (ctx, o, camZ = 1) {
    const S = CB.stage, A = CB.mapP(S.lon, S.lat); ctx.save(); ctx.translate(S.ax, S.ay); ctx.scale(S.f, S.f); ctx.translate(-A.x, -A.y); CB.drawGeoMap(ctx, Object.assign({ px: 1 / (S.f * camZ) }, o)); ctx.restore();
  };
  CB.stageToMap = (x, y) => { const S = CB.stage, A = CB.mapP(S.lon, S.lat); return { x: A.x + (x - S.ax) / S.f, y: A.y + (y - S.ay) / S.f }; };
  CB.stageWrap = function (ctx, camZ, fn) { const S = CB.stage, A = CB.mapP(S.lon, S.lat); ctx.save(); ctx.translate(S.ax, S.ay); ctx.scale(S.f, S.f); ctx.translate(-A.x, -A.y); fn(1 / (S.f * camZ)); ctx.restore(); };
  CB.drawIdnHi = function (ctx, o) { const px = o.px || 1; ctx.save(); ctx.lineJoin = 'round'; for (const g in grp) { const k = clamp(o.hi && o.hi[g] != null ? o.hi[g] : 0); if (k <= 0) continue; ctx.fillStyle = CB.mix('#e8c3b4', '#e5243b', k);
      ctx.save(); ctx.shadowColor = 'rgba(255,70,80,0.9)'; ctx.shadowBlur = 14 * px * k; ctx.fill(grp[g]); ctx.restore(); ctx.fill(grp[g]); ctx.save(); ctx.clip(grp[g]); ctx.strokeStyle = 'rgba(255,214,218,0.85)'; ctx.lineWidth = 12 * px; ctx.stroke(grp[g]); ctx.restore(); ctx.strokeStyle = BORDER; ctx.lineWidth = 3.5 * px; ctx.stroke(grp[g]); } ctx.restore(); };
  CB.groupCenter = g => D.idnCenters[g];
  // flat ground crack (dark lines clipped to land) in MAP space
  CB.drawMapCrack = function (ctx, lines, x, y, prog, alpha, px) {
    ctx.save(); ctx.clip(land); ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.globalAlpha *= alpha;
    for (const pass of [0, 1]) for (const ln of lines) { const n = Math.max(1, Math.floor((ln.length - 1) * prog)); const fr = (ln.length - 1) * prog - n + 1; ctx.beginPath(); ctx.moveTo(ln[0][0], ln[0][1]);
      for (let i = 1; i <= n && i < ln.length; i++) { let X = ln[i][0], Y = ln[i][1]; if (i === n && prog < 1) { X = lerp(ln[i - 1][0], X, clamp(fr)); Y = lerp(ln[i - 1][1], Y, clamp(fr)); } ctx.lineTo(X, Y); }
      if (pass === 0) { ctx.strokeStyle = CB.INK; ctx.lineWidth = CB.OUT * px; } else { ctx.strokeStyle = 'rgba(255,240,215,0.75)'; ctx.lineWidth = 2 * px; ctx.translate(0, -2.5 * px); } ctx.stroke(); if (pass === 1) ctx.translate(0, 2.5 * px); }
    ctx.restore();
  };
})();
