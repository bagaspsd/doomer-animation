// CB2.map - clean flat Vioball-style 2D map (engine2).  Plain browser JS, namespace window.CB2.
//
// LOOK (all numbers from docs/VIOBALL_STUDY.md + study/ART.md): flat ocean #4B597E, flat pastel land (no gradient/noise/glow),
// coast ink 2.1 px #2F2033 on the LAND side, border ink 2.6 px #292D28 drawn ONCE per shared border, both constant in SCREEN px
// (never scale with zoom), vignette = radial multiply (flat to r=0.9, 0.975 at r=1.0, 0.91 at the corner), no labels / rivers / relief.
// Geometry: Natural Earth 1:10m (npm world-atlas) built by scripts/build_map2.mjs into engine2/mapdata2.js: arcs are Douglas-Peucker
// simplified per zoom bucket (tolerance in SCREEN px) and converted to cubic Beziers, so coasts look equally clean at every zoom.
//
// HISTORICAL ERAS ARE APPROXIMATIONS: Natural Earth has no historical vectors.  'colonial1900' and 'wwii1942' re-colour MODERN
// territorial units (and hide the border lines between units of the same colonial bloc); they do not redraw 1900/1942 frontiers
// (e.g. Sarawak/Brunei/Sabah are drawn as today's polygons, Indochina as today's three countries, Papua as the western half of New Guinea).
// See docs/MAP_ERAS.md.
//
// API (engine2/CONTRACT.md):  CB2.map.build()  .project(lon,lat)  .unproject(x,y)  .region(name[,z])  .draw(ctx,cam,opts)
// extras: .isLand(x,y[,name])  .regionAt(x,y)  .regionNames  .bucketFor(z)  .HERO_NORMAL .HERO_POWER  .eraColors(era,opts)
// Load order: mapdata2.js is pulled in automatically (document.write) when window.CB2_MAPDATA is missing.
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});
  if (!window.CB2_MAPDATA && typeof document !== 'undefined' && document.currentScript) {
    const src = document.currentScript.src.replace(/map\.js(\?.*)?$/, 'mapdata2.js');
    document.write('<script src="' + src + '"><\/script>');
  }
  const K = 70, LON0 = 92, LAT0 = 14, rad = Math.PI / 180;
  const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * rad / 2)) / rad;
  const M0 = merc(LAT0);
  const COL = { ocean: '#4B597E', coast: '#2F2033', border: '#292D28', heroNormal: '#F2B22D', heroPower: '#E3283A' };
  const COAST_PX = 2.1, BORDER_PX = 2.6; // study values (FWHM @576 x1.875); constant in SCREEN px. opts.coastPx / opts.borderPx override

  const PASTEL = { terracotta: '#B7665B', lavender: '#7D87B6', lavender2: '#9F8DB2', sage: '#8EA26B', teal: '#6C9C8C', tan: '#C78C53', blue: '#334F9C', greyblue: '#83969C', olive: '#8D9B69',
    // colonial block tints (muted, same L*/chroma band as the pastels)
    dutch: '#D89A5F', portuguese: '#6FA474', british: '#C97F88', french: '#6485BE', siam: '#9F8DB2', spanishus: '#D9B55C', tanAus: '#C9A56F', chinaQ: '#83969C', rose1: '#C96F6A', rose2: '#D58A6B', rose3: '#BE6482', rose4: '#C98A52', japan: '#C4585B' };

  // region -> country code (filled from data); entity / palette tables per era
  const ISL = ['sumatra', 'java', 'kalimantan', 'sulawesi', 'maluku', 'papua', 'nusatenggara'];
  const MODERN = { malaya: 'terracotta', sabah_sarawak: 'terracotta', singapore: 'lavender', brunei: 'teal', timor: 'terracotta', philippines: 'lavender2', thailand: 'lavender', vietnam: 'tan', cambodia: 'teal', laos: 'olive', myanmar: 'sage', png: 'teal', australia: 'tan', china: 'lavender2', india: 'terracotta', bangladesh: 'tan', taiwan: 'sage', nepal: 'teal', bhutan: 'olive', srilanka: 'tan', japan: 'greyblue', korea: 'olive', solomon: 'lavender', pacific: 'greyblue', indianocean: 'greyblue',
    // used only when no hero is set (Indonesia island groups in separate pastels)
    sumatra: 'terracotta', java: 'lavender', kalimantan: 'sage', sulawesi: 'teal', maluku: 'tan', papua: 'olive', nusatenggara: 'lavender2' };
  const COLONIAL = { entity: { IDN: 'dutch', TLS: 'portuguese', MYS: 'british', SGP: 'british', BRN: 'british', MMR: 'british', IND: 'british', BGD: 'british', LKA: 'british', SLB: 'british', CXR: 'british', VNM: 'french', LAO: 'french', KHM: 'french', THA: 'siam', PHL: 'spanishus', GUM: 'spanishus', PNG: 'tanAus', AUS: 'tanAus', CHN: 'chinaQ', TWN: 'japan', JPN: 'japan', NPL: 'nepal', BTN: 'nepal', PRK: 'korea', KOR: 'korea', PLW: 'pacific', FSM: 'pacific', VUT: 'pacific' },
    color: { dutch: 'dutch', portuguese: 'portuguese', british: 'british', french: 'french', siam: 'siam', spanishus: 'spanishus', tanAus: 'tanAus', chinaQ: 'chinaQ', japan: 'greyblue', nepal: 'olive', korea: 'olive', pacific: 'greyblue' } };
  const WW2_OCC = new Set(['IDN', 'PHL', 'MYS', 'SGP', 'BRN', 'MMR', 'VNM', 'LAO', 'KHM', 'GUM', 'PLW', 'FSM', 'TLS']);

  let D = null, built = false, cache = [], regionIdx = {}, scratch = null;

  function project(lon, lat) { return { x: (lon - LON0) * K, y: -(merc(lat) - M0) * K }; }
  function unproject(x, y) { const m = M0 - y / K; return { lon: x / K + LON0, lat: (2 * Math.atan(Math.exp(m * rad)) - Math.PI / 2) / rad }; }

  function pathOfArcs(arcs, ids, withMove) { // build Path2D from signed arc ids (rings: continuous; lines: each arc M-started)
    const p = new Path2D();
    ids.forEach((ai, j) => { const k = ai >= 0 ? ai : ~ai, a = arcs[k], n = (a.length - 2) / 6;
      if (ai >= 0) { if (withMove || j === 0) p.moveTo(a[0], a[1]); for (let s = 0; s < n; s++) { const o = 2 + s * 6; p.bezierCurveTo(a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4], a[o + 5]); } }
      else { const lx = a[a.length - 2], ly = a[a.length - 1]; if (withMove || j === 0) p.moveTo(lx, ly);
        for (let s = n - 1; s >= 0; s--) { const o = 2 + s * 6; const px = s ? a[o - 2] : a[0], py = s ? a[o - 1] : a[1]; p.bezierCurveTo(a[o + 2], a[o + 3], a[o], a[o + 1], px, py); } } });
    return p;
  }
  function polyOfArcs(arcs, ring) { // sampled anchor points of a ring
    const pts = []; ring.forEach((ai, j) => { const k = ai >= 0 ? ai : ~ai, a = arcs[k], n = (a.length - 2) / 6, q = [[a[0], a[1]]]; for (let s = 0; s < n; s++) q.push([a[2 + s * 6 + 4], a[2 + s * 6 + 5]]);
      if (ai < 0) q.reverse(); for (let i = (j ? 1 : 0); i < q.length; i++) pts.push(q[i]); }); return pts; }

  function build() {
    if (built) return CB2.map;
    D = window.CB2_MAPDATA; if (!D) throw new Error('CB2.map: mapdata2.js not loaded (run scripts/build_map2.mjs and load engine2/mapdata2.js before map.js)');
    cache = D.lods.map(l => {
      const regions = {}, all = new Path2D();
      for (const n in l.regions) { const r = l.regions[n]; const fill = new Path2D(); r.rings.forEach(ring => fill.addPath(pathOfArcs(l.arcs, ring, false)));
        const coast = pathOfArcs(l.arcs, r.coast, true); regions[n] = { fill, coast, bb: r.bb, bbc: r.bbc, rings: r.rings }; all.addPath(fill); }
      const borders = {}; for (const k in l.borders) borders[k] = { path: pathOfArcs(l.arcs, l.borders[k].arcs, true), bb: l.borders[k].bb, a: k.split('|') };
      return { z: l.z, arcs: l.arcs, regions, borders, all };
    });
    for (const n in D.regions) regionIdx[n] = D.regions[n];
    built = true; return CB2.map;
  }
  function firstRegionOf(c) { for (const n in D.regions) if (D.regions[n].country === c) return n; return null; }
  function bucketFor(z) { let bi = 0, bd = 1e9; D.buckets.forEach((b, i) => { const d = Math.abs(Math.log(z / b)); if (d < bd) { bd = d; bi = i; } }); return bi; }

  function region(name, z) {
    build(); const m = D.regions[name]; if (!m) return null; const L = cache[z ? bucketFor(z) : bucketFor(1)], r = L.regions[name];
    return { name, country: m.country, path2D: r.fill, polygons: r.rings.map(ring => polyOfArcs(L.arcs, ring)), centroid: { x: m.c[0], y: m.c[1] },
      bbox: { x0: m.bbox[0], y0: m.bbox[1], x1: m.bbox[2], y1: m.bbox[3] }, lonlat: { lon0: m.ll[0], lat0: m.ll[1], lon1: m.ll[2], lat1: m.ll[3] } };
  }
  function ctx1() { if (!scratch) { const c = document.createElement('canvas'); c.width = c.height = 1; scratch = c.getContext('2d'); } return scratch; }
  function isLand(x, y, name) { build(); const c = ctx1(), L = cache[bucketFor(1)]; if (name) return c.isPointInPath(L.regions[name].fill, x, y); return c.isPointInPath(L.all, x, y); }
  function regionAt(x, y) { build(); const c = ctx1(), L = cache[bucketFor(1)]; for (const n in L.regions) { const b = L.regions[n].bb; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue; if (c.isPointInPath(L.regions[n].fill, x, y)) return n; } return null; }

  // ---- colours -------------------------------------------------------------------------------------------------------
  function greedy(names, adjSet, variants, fixed) { const out = {}; names.forEach(n => { const used = new Set(); for (const m in out) if (adjSet.has([D.regions[n].country, D.regions[m].country].sort().join('|'))) used.add(out[m]); out[n] = variants.find(v => !used.has(v)) || variants[0]; }); return out; }
  function eraColors(era, opts) {
    build(); opts = opts || {}; const names = Object.keys(D.regions), out = {}, adj = new Set(D.adj), C = n => D.regions[n].country;
    const hero = opts.hero === undefined ? 'indonesia' : opts.hero; const heroC = opts.heroColor || COL.heroNormal;
    if (era === 'colonial1900') { for (const n of names) { const e = COLONIAL.entity[C(n)]; out[n] = PASTEL[COLONIAL.color[e] || MODERN[n] || 'greyblue'] || PASTEL.greyblue; if (C(n) === 'IDN') out[n] = PASTEL.dutch; if (n === 'timor') out[n] = PASTEL.portuguese; }
      if (opts.heroInEra && hero === 'indonesia') ISL.forEach(n => out[n] = heroC); }
    else if (era === 'wwii1942') { const occ = names.filter(n => WW2_OCC.has(C(n))); const g = greedy(occ, adj, [PASTEL.rose1, PASTEL.rose2, PASTEL.rose3, PASTEL.rose4]);
      for (const n of names) out[n] = g[n] || ({ THA: PASTEL.siam, CHN: PASTEL.sage, IND: PASTEL.british, BGD: PASTEL.british, LKA: PASTEL.british, AUS: PASTEL.tanAus, PNG: PASTEL.tanAus, JPN: PASTEL.japan, PRK: PASTEL.japan, KOR: PASTEL.japan, TWN: PASTEL.japan }[C(n)] || PASTEL[MODERN[n]] || PASTEL.greyblue); }
    else { for (const n of names) out[n] = PASTEL[MODERN[n]] || PASTEL.greyblue; if (hero === 'indonesia' && era !== 'modern2') ISL.forEach(n => out[n] = heroC); if (era === 'modern2' && hero === 'indonesia') ISL.forEach(n => out[n] = heroC); }
    return out;
  }
  function mix(a, b, t) { const pa = hex(a), pb = hex(b); return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
  function hex(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); }
  const ALIAS = { indonesia: ISL, malaysia: ['malaya', 'sabah_sarawak'], hero: ISL, all: null };
  function expandKey(k) { if (k in ALIAS) return ALIAS[k] || Object.keys(D.regions); return [k]; }
  function applySwap(cols, map, opts) { if (!map) return; for (const k in map) { const v = map[k]; expandKey(k).forEach(n => { if (!(n in cols)) return; cols[n] = typeof v === 'number' ? mix(cols[n], opts.recolorTo || COL.heroPower, Math.max(0, Math.min(1, v))) : v; }); } }

  // ---- vignette: elliptical normalisation so mid-edges are r=1.0 and corners r=1.414 exactly like the 1:1 reference ----
  function vignette(ctx, W, H, mode) {
    ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.setTransform(1, 0, 0, 1, 0, 0);
    const R = Math.SQRT2, g = ctx.createRadialGradient(0, 0, 0, 0, 0, R); const v = x => { const c = Math.round(255 * x); return 'rgb(' + c + ',' + c + ',' + c + ')'; };
    g.addColorStop(0, v(1)); g.addColorStop(0.9 / R, v(1)); g.addColorStop(1 / R, v(0.975)); g.addColorStop(1, v(0.91));
    ctx.translate(W / 2, H / 2); if (mode === 'width') ctx.scale(W / 2, W / 2); else ctx.scale(W / 2, H / 2); ctx.fillStyle = g;
    if (mode === 'width') ctx.fillRect(-W, -H * 2, W * 2, H * 4); else ctx.fillRect(-1.0001 * R, -1.0001 * R, 2.0002 * R, 2.0002 * R);
    ctx.restore();
  }

  // ---- draw ----------------------------------------------------------------------------------------------------------
  function draw(ctx, cam, opts) {
    build(); opts = opts || {}; cam = cam || { cx: 0, cy: 0, z: 1 };
    const W = opts.W || ctx.canvas.width, H = opts.H || ctx.canvas.height, z = cam.z || 1, era = opts.era || 'modern';
    const L = cache[bucketFor(z)], cols = eraColors(era, opts);
    applySwap(cols, opts.recolor, opts); applySwap(cols, opts.highlight, opts);
    const colOf = n => cols[n];
    const vx0 = cam.cx - (W / 2 + 8) / z, vx1 = cam.cx + (W / 2 + 8) / z, vy0 = cam.cy - (H / 2 + 8) / z, vy1 = cam.cy + (H / 2 + 8) / z;
    const vis = bb => !(bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1);
    const colorEntity = n => D.regionCountry[n];
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.fillStyle = opts.oceanColor || COL.ocean; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2 + (cam.shakeX || 0), H / 2 + (cam.shakeY || 0)); ctx.scale(z, z); ctx.translate(-cam.cx, -cam.cy);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const names = Object.keys(L.regions).filter(n => vis(L.regions[n].bb));
    // land fills (+ hairline same-colour stroke to close anti-aliasing seams between touching fills)
    for (const n of names) { const c = colOf(n); ctx.fillStyle = c; ctx.strokeStyle = c; ctx.fill(L.regions[n].fill, 'nonzero'); }
    // territory blooms: hard-edged discs clipped to one region
    if (opts.blooms) for (const b of opts.blooms) { const R = L.regions[b.region]; if (!R) continue; ctx.save(); ctx.clip(R.fill, 'nonzero'); ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    // ink, clipped to the land so it sits on the land side of the boundary
    ctx.save(); ctx.clip(L.all, 'nonzero');
    ctx.strokeStyle = COL.border; ctx.lineWidth = (opts.borderPx || BORDER_PX) / z;
    const same = (a, b) => era === 'colonial1900' && opts.keepBorders !== true && COLONIAL.entity[a] && COLONIAL.entity[a] === COLONIAL.entity[b];
    for (const k in L.borders) { const b = L.borders[k]; if (!vis(b.bb)) continue;
      if (same(b.a[0], b.a[1])) { /* same colonial bloc: no ink, only close the anti-aliasing seam with the fill colour */ ctx.save(); ctx.strokeStyle = colOf(firstRegionOf(b.a[0])); ctx.lineWidth = 1.6 / z; ctx.stroke(b.path); ctx.restore(); continue; }
      ctx.stroke(b.path); }
    ctx.strokeStyle = COL.coast; ctx.lineWidth = 2 * (opts.coastPx || COAST_PX) / z;
    for (const n of names) { const r = L.regions[n]; if (vis(r.bbc)) ctx.stroke(r.coast); }
    ctx.restore();
    ctx.restore();
    if (opts.vignette !== false) vignette(ctx, W, H, opts.vignetteMode);
  }

  CB2.map = { K, LON0, LAT0, COL, PASTEL, COAST_PX, BORDER_PX, HERO_NORMAL: COL.heroNormal, HERO_POWER: COL.heroPower, project, unproject, build, region, draw, isLand, regionAt, bucketFor, eraColors,
    get regionNames() { build(); return Object.keys(D.regions); }, get data() { return D; } };
})();
