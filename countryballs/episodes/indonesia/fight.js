// Fight choreography in MAP SPACE (Natural Earth map px). Hits are SNAPPED to beats.json impact_peaks; each duel happens on a different island.
// Every pose is a pure function of t, with explicit hit-stop holds.
(function () {
  const CB = window.CB; const { clamp, lerp, E, sstep, hash } = CB;
  const V = { sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }), mul: (a, k) => ({ x: a.x * k, y: a.y * k }), len: a => Math.hypot(a.x, a.y),
    unit: a => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; }, lerp: (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }), ang: a => Math.atan2(a.y, a.x) };
  CB.V = V;
  const spr = (tau, k = 9, w = 34) => Math.exp(-k * tau) * Math.cos(w * tau);
  CB.spr = spr;
  const ORDER = ['NL', 'PT', 'JP'];
  const LL = { SUM: [101.3, -0.4], JAVA: [110.2, -7.4], KAL: [114.2, -0.6], SUL: [121.2, -2.2], PAP: [138.0, -4.3], TIM: [124.9, -9.3], SER: [129.4, -3.2] };

  CB.buildFight = function () {
    const B = CB.beats, TL = CB.TL, SP = CB.SPEC; const R = id => SP[id].R; const fps = CB.style.fps || 60; const hs0 = CB.style.physics.hit_stop_frames / fps;
    const GP = {}; for (const k in LL) GP[k] = CB.mapP(LL[k][0], LL[k][1]); CB.GP = GP;
    const ctr = (id, g) => ({ x: g.x, y: g.y - R(id) });
    const cur = { NL: GP.SUM, PT: GP.JAVA, JP: GP.SUL }; const start = {}; ORDER.forEach(id => start[id] = ctr(id, cur[id]));
    const HEROG = GP.KAL, HEROC = ctr('ID', HEROG);
    // ---- choose impact peaks ----
    const w1 = B.pickPeaks(TL.cardEnd + 0.15, TL.gapA + 0.05, 0.3, B.peaks).slice(0, 2);
    const gapPk = B.peaks.filter(p => p >= TL.gapA + 0.15 && p <= TL.drop2 - 0.3)[0] || B.snap((TL.gapA + TL.gapB) / 2);
    const t2start = TL.drop2 + 0.14; const finalT = (() => { const c = B.peaks.filter(p => p >= TL.fightEnd - 1.75 && p <= TL.fightEnd - 1.0); return c.length ? c[0] : B.snap(TL.fightEnd - 1.4); })();
    const midT = t2start + (finalT - 1.6 - t2start) * 0.4;
    const a2 = B.pickPeaks(t2start, midT, 0.46, B.peaks);
    const hits = []; let heroPrev = null, side = 1; let isleRot = 0;
    const mk = o => { hits.push(Object.assign({ hs: hs0, mag: 1, spin: 1, defs: [], wave: 1 }, o)); return hits[hits.length - 1]; };
    const evMoves = [];
    function nextIsle(id, hPH) { const names = ['KAL', 'PAP', 'SUM', 'TIM', 'JAVA', 'SER', 'SUL']; for (let k = 0; k < names.length; k++) { const nm = names[(isleRot + k) % names.length], g = GP[nm];
        if (V.len(V.sub(g, cur[id])) < 300) continue; let ok = true; for (const o of ORDER) if (o !== id && V.len(V.sub(g, cur[o])) < 650) ok = false; if (hPH && V.len(V.sub(ctr(id, g), hPH)) < 450) ok = false; if (ok) { isleRot = (isleRot + k + 1) % names.length; return g; } } return GP.KAL; }
    function addDef(h, id, Dpre, Pn, v, o) { h.defs.push(Object.assign({ id, P: Dpre, Pn, v, kind: h.kind, mag: h.mag, spin: h.spin, lunge: false, gy0: Dpre.y + R(id) }, o || {})); }
    function approach(Dc) { let v = V.unit(V.sub(Dc, heroPrev || V.add(HEROC, { x: -400, y: 0 }))); if (Math.abs(v.y) > 0.5) { v.y *= 0.4; v = V.unit(v); } if (Math.abs(v.x) < 0.3) v = V.unit({ x: v.x < 0 ? -0.5 : 0.5, y: v.y }); return v; }
    function duel(t, id, kind, o = {}) { const g = cur[id], Dc = ctr(id, g); const v = approach(Dc); const clash = kind === 'clash'; const Dpre = clash ? V.sub(Dc, V.mul(v, 110)) : Dc;
      const h = mk(Object.assign({ t, kind, weapon: kind === 'stab' ? 'bambu' : 'keris', att: 'ID', mag: 1.1 }, o)); h.v = v; h.PH = V.sub(Dpre, V.mul(v, (R('ID') + R(id)) * 0.84)); h.cp = V.add(Dpre, V.mul(v, -R(id) * 0.55));
      const ng = o.stay ? g : nextIsle(id, h.PH); cur[id] = ng; addDef(h, id, Dpre, ctr(id, ng), v, { lunge: clash, hatOff: true, spin: (hits.length % 2 ? -1 : 1), arc: clamp(V.len(V.sub(ng, g)) * 0.3, 140, 420), slow: !!o.slow }); heroPrev = h.PH; return h; }
    // hero start: next to the first victim so the first duel opens after the title card
    heroPrev = null;
    // ---- wave 1: NL on Sumatra, PT on Java (clashes), JP on Sulawesi in the bass-gap (slow motion) ----
    const w1ids = ['NL', 'PT']; w1.forEach((t, i) => duel(t, w1ids[i], 'clash', { wave: 1, mag: 1.0 }));
    const hg = duel(gapPk, 'JP', 'slash', { wave: 1, mag: 1.3, hs: hs0 * 2, slow: true });
    // ---- wave 2a: 1v1 duels across the archipelago, rivals knocked from island to island ----
    a2.forEach((t, i) => { const id = ORDER[(i + 2) % 3]; const kind = (i % 3 === 0) ? 'clash' : (id === 'PT' ? 'stab' : 'slash'); duel(t, id, kind, { wave: 2, mag: 1.1 }); });
    // ---- wave 2b: 3-v-1 blocks on big islands, air combos (launch / juggle / slam) on each rival in turn ----
    const tStart = Math.max(midT, (a2[a2.length - 1] || 0) + 0.55); const pk = B.peaks.filter(p => p >= tStart && p <= finalT - 1.25); let pi = 0; const blocks = ['KAL', 'SUM', 'PAP', 'SUL', 'KAL']; let bi = 0; let lastT = -9;
    const spots = { NL: { x: -430, y: 0 }, PT: { x: 430, y: 0 }, JP: { x: 0, y: -470 } };
    function nextPeak(minT, gapMin) { while (pi < pk.length && (pk[pi] < minT || (hitsEndT() > 0 && pk[pi] - hitsEndT() < gapMin - 1e-3))) pi++; return pi < pk.length ? pk[pi++] : null; }
    const hitsEndT = () => hits.length ? hits[hits.length - 1].t : -9;
    while (bi < blocks.length) {
      const isl = GP[blocks[bi]]; const first = nextPeak(lastT + 0.95, 0.34); if (first == null) break; let ok = true; const group = [];
      for (let c = 0; c < 3; c++) { const ts = []; if (c === 0) ts.push(first); else { const a = nextPeak(0, 0.34); if (a == null) { ok = false; break; } ts.push(a); } const b2t = nextPeak(0, 0.34); const c3 = nextPeak(0, 0.34); if (b2t == null || c3 == null) { ok = false; break; } ts.push(b2t, c3); group.push(ts); }
      if (!group.length) break;
      // relocate all three onto this island (victim centre, spectators flank) before the first hit of the block
      const t0 = group[0][0]; ORDER.forEach(id => { const tgtG = { x: isl.x + spots[id].x, y: isl.y + spots[id].y }; const from = ctr(id, cur[id]), to = ctr(id, tgtG); if (V.len(V.sub(from, to)) > 40) evMoves.push({ id, t: t0 - 0.78, tf: 0.55, P: from, Pn: to, arc: 260 }); cur[id] = tgtG; });
      heroPrev = V.add(ctr('ID', isl), { x: 0, y: 120 });
      group.forEach((ts, c) => { const id = ORDER[(bi + c) % 3]; const g = cur[id]; const home = ctr(id, g); side = home.x < isl.x ? -1 : home.x > isl.x ? 1 : (c % 2 ? 1 : -1); const [t1, t2, t3] = ts;
        const apex = { x: home.x - side * 60, y: home.y - 430 }, apex2 = { x: apex.x - side * 130, y: apex.y - 110 };
        const vU = V.unit({ x: side * 0.8, y: -0.6 }), vJ = V.unit({ x: side * 0.9, y: -0.15 }), vS = V.unit({ x: -side * 0.18, y: 1 });
        const h1 = mk({ t: t1, kind: 'upper', weapon: 'keris', att: 'ID', wave: 2, mag: 1.2 }); h1.v = vU; h1.PH = V.sub(home, V.mul(vU, (R('ID') + R(id)) * 0.84)); h1.cp = V.add(home, V.mul(vU, -R(id) * 0.5)); addDef(h1, id, home, apex, vU, { hatOff: true });
        const h2 = mk({ t: t2, kind: 'juggle', weapon: 'bambu', att: 'ID', wave: 2, mag: 1.2 }); h2.v = vJ; h2.PH = V.sub(apex, V.mul(vJ, (R('ID') + R(id)) * 0.84)); h2.cp = V.add(apex, V.mul(vJ, -R(id) * 0.5)); addDef(h2, id, apex, apex2, vJ, { hatOff: true });
        const h3 = mk({ t: t3, kind: 'smash', weapon: 'keris', att: 'ID', wave: 2, mag: 1.5 }); h3.v = vS; h3.PH = V.sub(apex2, V.mul(vS, (R('ID') + R(id)) * 0.84)); h3.cp = V.add(apex2, V.mul(vS, -R(id) * 0.5)); addDef(h3, id, apex2, home, vS, { slam: true, hatOff: false });
        h3.crackAtLand = { id, x: home.x, y: home.y + R(id) }; heroPrev = h3.PH; lastT = t3; });
      bi++; if (!ok) break; }
    // ---- finisher: regroup on Kalimantan around the hero, then all three are launched off the map ----
    const FG = GP.KAL; ORDER.forEach(id => { const tgtG = { x: FG.x + spots[id].x, y: FG.y + spots[id].y }; const from = ctr(id, cur[id]), to = ctr(id, tgtG); if (V.len(V.sub(from, to)) > 40) evMoves.push({ id, t: finalT - 0.95, tf: 0.6, P: from, Pn: to, arc: 300 }); cur[id] = tgtG; });
    const hf = mk({ t: finalT, kind: 'spin', weapon: 'both', att: 'ID', wave: 3, mag: 1.7, hs: hs0 * 3, spin: 3, final: true }); hf.v = { x: 1, y: 0 }; hf.PH = ctr('ID', { x: FG.x, y: FG.y + 20 }); hf.cp = hf.PH;
    ORDER.forEach(id => { const Dc = ctr(id, cur[id]); const v = V.unit(V.sub(Dc, hf.PH)); addDef(hf, id, Dc, V.add(Dc, V.mul(v, 2300)), v, { spin: 3, hatOff: true, final: true, arc: 500 }); });
    hits.sort((a, b) => a.t - b.t);
    const MIDV = null;
    // ---- per-defender events ----
    const evs = { NL: [], PT: [], JP: [] };
    hits.forEach(h => h.defs.forEach(d => evs[d.id].push(Object.assign(d, { t: h.t, hs: h.hs, hit: h }))));
    evMoves.forEach(m => evs[m.id].push({ id: m.id, kind: 'move', t: m.t, hs: 0, mag: 0, P: m.P, Pn: m.Pn, tf: m.tf, arc: m.arc, v: V.unit(V.sub(m.Pn, m.P)), spin: 0 }));
    ORDER.forEach(id => { const L = evs[id]; L.sort((a, b) => a.t - b.t); L.forEach((e, i) => { const n = L[i + 1]; if (e.kind === 'move') return; const room = (n ? n.t - (n.lunge ? 0.2 : n.kind === 'move' ? 0.02 : 0.1) : e.t + 1.2) - e.t - e.hs; const dist = V.len(V.sub(e.Pn, e.P));
      if (e.kind === 'upper' || e.kind === 'juggle') e.tf = Math.max(0.15, (n ? n.t : e.t + 1) - e.t - e.hs); else if (e.slam) e.tf = Math.min(0.17, room); else if (e.final) e.tf = 1.0; else e.tf = clamp(Math.min(room, Math.max(0.3, dist / 1500)), 0.2, 0.9); if (e.slow) e.tf = Math.min(room, 1.1); }); });
    // ---- cracks (flat on the map under every ground contact) ----
    const cracks = []; let ci = 0;
    hits.forEach(h => { if (h.final) return; h.defs.forEach(d => { if (d.slam) return; if (d.kind === 'upper' || d.kind === 'juggle') return; cracks.push({ t: h.t, x: d.P.x, y: d.P.y + R(d.id) - 4, p: 0.9 + 0.4 * h.mag, seed: 11 + ci++ * 7.3 }); });
      if (h.crackAtLand) { const d = h.defs[0]; cracks.push({ t: h.t + h.hs + d.tf, x: h.crackAtLand.x, y: h.crackAtLand.y - 4, p: 1.7, seed: 5 + ci++ * 3.7, big: true }); } });
    const F = { hits, evs, cracks, HEROC, finalT, w1, a2, hs0, start, GP, heroStart: null };
    // hero segment timings
    const firstH = hits[0]; F.P0 = V.add(firstH.PH, V.mul(firstH.v, -260)); F.P0.y = firstH.PH.y;
    hits.forEach((h, i) => { const prev = hits[i - 1]; h.prevEnd = prev ? prev.t + prev.hs : TL.cardEnd; h.prevPH = prev ? prev.PH : F.P0; const gap = h.t - h.prevEnd; h.wd = Math.min(0.2, 0.35 * gap); h.ld = Math.min(0.11, 0.25 * gap); h.ready = V.sub(h.PH, V.mul(h.v, 150)); });
    // camera targets (map space): close on duels, wide on launches, tilt on some
    hits.forEach((h, i) => { const cp = h.cp || h.PH; let T; const mid = V.lerp(h.PH, cp, 0.6);
      if (h.final) T = { z: 0.78, f: V.add(h.PH, { x: 0, y: -80 }) };
      else if (h.kind === 'clash') T = { z: 1.22, f: V.lerp(mid, cp, 0.3) };
      else if (h.kind === 'slash') T = { z: 1.15, f: mid };
      else if (h.kind === 'stab') T = { z: 1.05, f: mid };
      else if (h.kind === 'upper') T = { z: 0.88, f: V.add(h.PH, { x: 0, y: -240 }) };
      else if (h.kind === 'juggle') T = { z: 0.86, f: V.add(cp, { x: 0, y: 60 }) };
      else if (h.kind === 'smash') T = { z: 0.92, f: V.add(cp, { x: 0, y: 190 }) };
      else T = { z: 1.0, f: mid };
      T.rot = (i % 5 === 2 ? 0.07 : i % 7 === 4 ? -0.07 : 0); if (h.kind === 'smash') T.rot = (i % 2 ? 0.06 : -0.06); if (h.slow) { T.z = 1.4; T.rot = 0; } h.camT = T; });
    F.byT = hits.map(h => h.t); CB.F = F; return F;
  };

  // ---- time freeze (hit-stop): ambient clock holds during [t, t+hs) ----
  CB.tw = function (t) { const hs = CB.freezes || []; for (let i = 0; i < hs.length; i++) { const h = hs[i]; if (t >= h.t && t < h.t + h.hs) return h.t; if (h.t > t) break; } return t; };
  CB.inFreeze = t => CB.tw(t) !== t;

  // ---- hero (map space) ----
  CB.heroFight = function (t) {
    const F = CB.F, TL = CB.TL, hits = F.hits; let k = -1; for (let i = 0; i < hits.length; i++) { if (hits[i].t <= t) k = i; else break; }
    const o = { sa: 1, sb: 1, ax: 0, rot: 0, eye: 'determined', atk: null, speed: 0 };
    if (k >= 0 && t < hits[k].t + hits[k].hs) { const h = hits[k]; o.pos = h.PH; o.ax = V.ang(h.v); o.sa = 1.04; o.sb = 0.97; o.eye = 'angry'; o.atk = { h, ph: 'contact', ang: V.ang(h.v) + 0.25 }; return o; }
    const pa = k >= 0 ? hits[k].PH : F.P0, ta = k >= 0 ? hits[k].t + hits[k].hs : TL.cardEnd; const n = hits[k + 1];
    if (!n) { o.pos = pa; o.atk = k >= 0 ? { h: hits[k], ph: 'follow', ang: 0, tau: t - ta } : null; const tau = t - ta; o.ax = V.ang(hits[k].v); o.sa = 1 - 0.08 * CB.spr(tau); o.sb = 1 + 0.08 * CB.spr(tau); o.eye = tau < 0.5 ? 'angry' : 'determined'; return o; }
    const tTravelEnd = n.t - n.wd - n.ld, windStart = tTravelEnd, lungeStart = n.t - n.ld; const av = V.ang(n.v);
    const travelDur = Math.max(0.05, Math.min(0.5, tTravelEnd - ta));
    if (t < windStart) { const u = clamp((t - ta) / travelDur); const e = E.io3(u); o.pos = V.lerp(pa, n.ready, e); const dist = V.len(V.sub(n.ready, pa)); o.pos.y -= Math.min(90, dist * 0.08) * Math.sin(Math.PI * u); o.ax = V.ang(V.sub(n.ready, pa)); const sp = Math.sin(Math.PI * u); o.sa = 1 + 0.05 * sp; o.sb = 1 - 0.04 * sp;
      o.speed = dist * 3 * (u * (1 - u)) * 1.5 / travelDur * (u > 0 && u < 1 ? 1 : 0); const tau = t - ta; o.atk = { h: n, ph: 'ready', ang: (k >= 0 ? V.ang(hits[k].v) + 0.25 : av - 1.9), tau }; if (k >= 0 && tau < 0.3) o.atk.follow = hits[k]; o.eye = 'determined'; return o; }
    if (t < lungeStart) { const w = clamp((t - windStart) / Math.max(1e-3, n.wd)); const e = E.out3(w); o.pos = V.sub(n.ready, V.mul(n.v, 55 * e)); o.ax = av; o.sa = 1 - 0.07 * e; o.sb = 1 + 0.06 * e; o.eye = 'angry'; o.atk = { h: n, ph: 'wind', ang: av - 1.9 - 0.25 * e, w: e }; return o; }
    const l = clamp((t - lungeStart) / Math.max(1e-3, n.ld)); const e = E.in3(l); const from = V.sub(n.ready, V.mul(n.v, 55)); o.pos = V.lerp(from, n.PH, e); o.ax = av; o.sa = 1 + 0.12 * e; o.sb = 1 - 0.08 * e; o.eye = 'angry'; o.atk = { h: n, ph: 'lunge', ang: lerp(av - 2.15, av + 0.25, E.out2(l)), l }; return o;
  };

  // ---- rivals (map space) ----
  const ballistic = (y0, vy, g, floor, e, tau) => { let y = y0, v = vy; for (let i = 0; i < 4; i++) { const disc = v * v + 2 * g * (floor - y); const th = (-v + Math.sqrt(Math.max(0, disc))) / g; if (tau < th) return y + v * tau + 0.5 * g * tau * tau; tau -= th; y = floor; v = -(v + g * th) * e; if (Math.abs(v) < 60) return floor; } return floor; };
  CB.hatState = function (id, t) {
    const evs = CB.F.evs[id]; let ev = null; for (const e of evs) if (e.hatOff && e.t <= t) ev = e; if (!ev) return null;
    const sp = CB.SPEC[id], tau = t - ev.t; const c0 = V.add(ev.P, { x: 0, y: -sp.R * 0.9 }); const floorY = ev.P.y + sp.R - 12;
    const v = ev.v || { x: 0, y: -1 }; const sd = hash(ev.t * 7.1 + 1.3); const vx = v.x * 520 + (sd - 0.5) * 220, vy = v.y * 380 - 760;
    const hx = T => c0.x + vx * Math.min(T, 1.4) * 0.85, hy = T => ballistic(c0.y, vy, 3200, floorY, 0.42, T); const spin = (sd > 0.5 ? 1 : -1) * (9 + sd * 5);
    if (ev.final) { const rot = spin * tau * Math.exp(-tau * 0.8); return { x: hx(tau) + tau * vx * 1.6, y: hy(tau) - tau * 300, rot, s: 1 }; }
    const tr = 1.05, back = 0.32; if (tau < tr) return { x: hx(tau), y: hy(tau), rot: spin * Math.min(tau, 0.9) * Math.exp(-tau * 0.5), s: 1 };
    const r0 = { x: hx(tr), y: hy(tr), rot: spin * 0.9 * Math.exp(-tr * 0.5) }; const u = (tau - tr) / back; if (u >= 1) return null;
    const rc = CB.rivalFight(id, t).pos; const tgt = { x: rc.x, y: rc.y - sp.R * 0.95 }; const e = E.in2(u);
    return { x: lerp(r0.x, tgt.x, e), y: lerp(r0.y, tgt.y, e) - 140 * Math.sin(Math.PI * u), rot: lerp(r0.rot, -0.1, e), s: 1 };
  };
  CB.hatPopAge = function (id, t) { const evs = CB.F.evs[id]; let r = null; for (const e of evs) if (e.hatOff && !e.final) { const tr = e.t + 1.05 + 0.32; if (t >= tr) r = t - tr; } return r; };

  CB.rivalFight = function (id, t) {
    const F = CB.F, TL = CB.TL, evs = F.evs[id], sp = CB.SPEC[id]; let k = -1; for (let i = 0; i < evs.length; i++) { if (evs[i].t <= t) k = i; else break; }
    const home = F.start[id]; const o = { pos: home, sa: 1, sb: 1, ax: 0, rot: 0, eye: 'angry', air: false, contact: false, gy: home.y + sp.R, trail: null };
    const n = evs[k + 1]; const prevEnd = k >= 0 ? (evs[k].kind === 'move' ? evs[k].Pn : evs[k].Pn) : home;
    const pre = (base) => { // lunge (clash) or settle before the next event
      if (n && n.kind !== 'move' && n.lunge && t > n.t - 0.2) { const u = clamp((t - (n.t - 0.2)) / 0.2); o.pos = V.lerp(base, n.P, E.in3(u)); o.ax = V.ang(n.v); o.sa = 1 + 0.2 * u; o.sb = 1 - 0.12 * u; }
      else if (n && n.kind !== 'move' && t > n.t - 0.12) { const u = (t - (n.t - 0.12)) / 0.12; o.sa = 1 + 0.06 * u; o.sb = 1 - 0.06 * u; } };
    if (k < 0) { o.pos = home; pre(home); o.gy = o.pos.y + sp.R; return o; }
    const ev = evs[k];
    if (ev.kind === 'move') { const tau = t - ev.t; if (tau < ev.tf) { const u = tau / ev.tf; const p = V.lerp(ev.P, ev.Pn, E.io2(u)); p.y -= ev.arc * Math.sin(Math.PI * u); o.pos = p; o.air = true; o.gy = lerp(ev.P.y, ev.Pn.y, E.io2(u)) + sp.R; o.ax = V.ang(ev.v); o.sa = 1 + 0.06 * Math.sin(Math.PI * u); o.sb = 1 - 0.05 * Math.sin(Math.PI * u); o.eye = 'angry'; return o; }
      const tl = tau - ev.tf; o.pos = ev.Pn; o.gy = ev.Pn.y + sp.R; const s2 = CB.spr(tl, 8, 30) * 0.45; o.sa = 1 + 0.3 * s2; o.sb = 1 - 0.3 * s2; o.landed = tl; pre(ev.Pn); return o; }
    const tau = t - (ev.t + ev.hs), m = ev.mag || 1, v = ev.v;
    if (tau < 0) { o.pos = ev.P; o.ax = V.ang(v); o.sa = 1 - 0.34 * m; o.sb = 1 + 0.3 * m; o.eye = 'squint'; o.contact = true; o.gy = ev.gy0; return o; }
    if (tau < ev.tf) { const u = tau / ev.tf; let p;
      if (ev.kind === 'upper') p = V.lerp(ev.P, ev.Pn, E.out2(u));
      else if (ev.kind === 'juggle') { p = V.lerp(ev.P, ev.Pn, E.out2(u)); p.y -= 60 * Math.sin(Math.PI * u); }
      else if (ev.slam) p = V.lerp(ev.P, ev.Pn, E.in2(u));
      else { const arc = ev.arc || 200; const s = ev.final ? E.out2(u) * 0.5 + u * 0.5 : u; const q = ev.final ? s : (1 - Math.pow(1 - u, 1.25)) * 0.45 + u * 0.55; p = V.lerp(ev.P, ev.Pn, q); p.y -= arc * 4 * q * (1 - q); }
      o.pos = p; o.air = true; o.ax = V.ang(v); const sprv = CB.spr(tau); o.sa = 1 - 0.34 * m * sprv; o.sb = 1 + 0.3 * m * sprv; o.rot = (ev.spin || 0) * 2 * Math.PI * (ev.final ? E.out2(u) : E.out3(Math.min(1, u * 1.15))); o.eye = tau < 0.28 ? 'squint' : (ev.slam ? 'dizzy' : 'shocked'); if (ev.final) o.eye = u < 0.7 ? 'squint' : 'dizzy';
      o.gy = (ev.kind === 'upper' || ev.kind === 'juggle' || ev.slam) ? ev.gy0 : lerp(ev.P.y, ev.Pn.y, u) + sp.R; if (ev.slam) o.gy = ev.Pn.y + sp.R; const dv = V.sub(ev.Pn, ev.P); if (!ev.slam && ev.kind !== 'upper' && ev.kind !== 'juggle' && V.len(dv) > 300) o.trail = V.unit(dv); return o; }
    const tl = tau - ev.tf; o.pos = ev.Pn; o.rot = 0; o.eye = ev.final ? 'sad' : 'angry'; o.gy = ev.Pn.y + sp.R; o.landed = tl; o.landEv = ev;
    if (ev.Pn.y + sp.R >= ev.gy0 - 60 || ev.final || ev.slam) { const s2 = CB.spr(tl, 8, 30) * (ev.slam ? 1.25 : ev.final ? 1.2 : 0.8); o.sa = 1 + 0.3 * s2; o.sb = 1 - 0.3 * s2; o.ax = 0; }
    if (n && !ev.final) pre(ev.Pn); return o;
  };

  // ---- camera (map space focus) ----
  CB.fightCam = function (t) {
    const F = CB.F, TL = CB.TL, hits = F.hits; const tw = CB.tw(t);
    const D0 = { z: 1.0, f: F.hits[0].camT.f, rot: 0 };
    let k = -1; for (let i = 0; i < hits.length; i++) { if (hits[i].t - 0.16 <= tw) k = i; else break; }
    const cur = k >= 0 ? hits[k].camT : D0, prev = k > 0 ? hits[k - 1].camT : D0; const s = k >= 0 ? E.io3(clamp((tw - (hits[k].t - 0.16)) / 0.2)) : 0;
    let z = lerp(prev.z, cur.z, s), f = V.lerp(prev.f, cur.f, s), rot = lerp(prev.rot, cur.rot, s);
    // follow the knocked-back victim after each impact, then whip to the next duel
    { let kh = -1; for (let i = 0; i < hits.length; i++) { if (hits[i].t <= tw) kh = i; else break; } if (kh >= 0 && !hits[kh].final) { const h = hits[kh], nx = hits[kh + 1], d0 = h.defs[0]; const tEnd = nx ? nx.t - 0.15 : h.t + 1.2;
        const w = sstep(h.t + h.hs + 0.03, h.t + h.hs + 0.2, tw) * (1 - sstep(tEnd - 0.12, tEnd, tw)); if (w > 0) { const vp = CB.rivalFight(d0.id, tw).pos; f = V.lerp(f, V.add(V.lerp(vp, h.PH, 0.25), { x: 0, y: -40 }), 0.9 * w); z = lerp(z, 0.95, w * 0.8); rot = lerp(rot, 0, w); } } }
    const wg = sstep(TL.gapA, TL.gapA + 0.35, tw) * (1 - sstep(TL.drop2 - 0.25, TL.drop2 + 0.02, tw)) * (k >= 0 && hits[k].slow ? 0 : 1);
    z += 0.35 * Math.exp(-Math.max(0, tw - TL.cardEnd) * 4) * (tw >= TL.cardEnd ? 1 : 0) + 0.42 * Math.exp(-Math.max(0, tw - TL.drop2) * 5) * (tw >= TL.drop2 ? 1 : 0); z -= 0.08 * wg;
    let punch = 0, shake = 0; const add = (te, a, zp) => { const d = tw - te; if (d >= 0 && d < 1.2) { shake += a * Math.exp(-d * 8); punch += zp * Math.exp(-d * 9); } };
    add(TL.drop2, CB.style.physics.camera_shake_drop_px * 1.45, 0.0); add(TL.cardEnd, 8, 0);
    hits.forEach(h => { add(h.t, (h.final ? 34 : 6 + 6 * h.mag), 0.03 * h.mag + (h.final ? 0.06 : 0)); }); F.cracks.forEach(c => { if (c.big) add(c.t, 14, 0.03); });
    z += punch;
    const sx = CB.noise1(Math.floor(tw * 45) * 1.7 + 3.1) * shake, sy = CB.noise1(Math.floor(tw * 45) * 2.3 + 9.4) * shake * 0.8;
    return { z, fx: f.x, fy: f.y, sx, sy, rot };
  };
})();
