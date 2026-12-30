// Fight choreography: hits are SNAPPED to beats.json impact_peaks. Every pose is a pure function of t (with explicit 3-frame hit-stop holds).
(function () {
  const CB = window.CB; const { clamp, lerp, E, sstep, hash } = CB;
  const V = { sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }), mul: (a, k) => ({ x: a.x * k, y: a.y * k }), len: a => Math.hypot(a.x, a.y),
    unit: a => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; }, lerp: (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }), ang: a => Math.atan2(a.y, a.x) };
  CB.V = V;
  const spr = (tau, k = 9, w = 34) => Math.exp(-k * tau) * Math.cos(w * tau);
  CB.spr = spr;
  const ORDER = ['NL', 'PT', 'JP'];

  CB.buildFight = function () {
    const B = CB.beats, TL = CB.TL, SP = CB.SPEC; const R = id => SP[id].R;
    const fps = CB.style.fps || 60; const hs0 = CB.style.physics.hit_stop_frames / fps;
    const HEROC = CB.homeC('ID'), P0 = { x: HEROC.x, y: HEROC.y - 130 };
    // ---- choose impact peaks ----
    const w1 = B.pickPeaks(TL.drop + 0.30, TL.gapA + 0.05, 0.38, B.peaks).slice(0, 4);
    const t2start = TL.drop2 + 0.14, finalT = (() => { const c = B.peaks.filter(p => p >= TL.fightEnd - 1.75 && p <= TL.fightEnd - 1.0); return c.length ? c[0] : B.snap(TL.fightEnd - 1.4); })();
    const midT = t2start + (finalT - 0.5 - t2start) * 0.42;
    const a2 = B.pickPeaks(t2start, midT, 0.46, B.peaks), b2 = B.pickPeaks(Math.max(midT, (a2[a2.length - 1] || 0) + 0.46), finalT - 0.42, 0.34, B.peaks);
    const hits = []; const cur = {}; ORDER.forEach(id => cur[id] = CB.homeC(id)); let heroPrev = P0, side = 1;
    const mk = (o) => { hits.push(Object.assign({ hs: hs0, mag: 1, spin: 1, hatOff: false, defs: [], wave: 1 }, o)); return hits[hits.length - 1]; };
    const dirFrom = (D, bias) => { let v = V.unit(V.sub(D, V.lerp(heroPrev, HEROC, 0.65))); if (V.len(V.sub(D, HEROC)) < 60) v = { x: side, y: 0 }; return v; };
    function addDef(h, id, Dc, Dpre, v, o) { h.defs.push(Object.assign({ id, P: Dpre, from: Dc, v, kind: h.kind, Pn: CB.homeC(id), mag: h.mag, spin: h.spin, lunge: false }, o || {})); }
    // wave 1: three clashes (each rival rushes the hero, hero wins) + a spin that blows all three away
    w1.forEach((t, i) => {
      if (i < 3) { const id = ORDER[i], Dc = cur[id]; const v = dirFrom(Dc); const Dpre = V.sub(Dc, V.mul(v, 110)); const h = mk({ t, kind: 'clash', weapon: i === 1 ? 'bambu' : 'keris', att: 'ID', wave: 1, mag: 1.0, hatOff: true });
        h.v = v; h.PH = V.sub(Dpre, V.mul(v, (R('ID') + R(id)) * 0.84)); addDef(h, id, Dc, Dpre, v, { lunge: true, kd: 420, hatOff: true }); h.cp = V.add(Dpre, V.mul(v, -R(id) * 0.6)); heroPrev = h.PH; }
      else { const h = mk({ t, kind: 'spin', weapon: 'both', att: 'ID', wave: 1, mag: 1.2, hs: hs0 * 1.34, spin: 2 }); h.v = { x: 1, y: 0 }; h.PH = { x: HEROC.x, y: HEROC.y - 20 };
        ORDER.forEach((id, j) => { const Dc = cur[id]; const v = V.unit(V.sub(Dc, h.PH)); addDef(h, id, Dc, Dc, v, { kd: 520, hatOff: j === 0, spin: 2 }); }); h.cp = HEROC; heroPrev = h.PH; }
    });
    // wave 2a: one hit every beat-ish, rotating rivals / weapons
    const kinds2 = ['slash', 'stab', 'clash', 'slash', 'stab', 'smash'];
    a2.forEach((t, i) => { const id = ORDER[(i + 1) % 3], Dc = cur[id]; side = (Dc.x < HEROC.x) ? -1 : (Dc.x > HEROC.x ? 1 : -side); const kind = (i % 3 === 0) ? 'clash' : (id === 'PT' ? 'stab' : 'slash'); const v0 = dirFrom(Dc);
      const k2 = kind === 'smash' ? 'slash' : kind; const v = v0; const Dpre = k2 === 'clash' ? V.sub(Dc, V.mul(v, 90)) : Dc;
      const h = mk({ t, kind: k2, weapon: k2 === 'stab' ? 'bambu' : 'keris', att: 'ID', wave: 2, mag: 1.1, hatOff: true }); h.v = v; h.PH = V.sub(Dpre, V.mul(v, (R('ID') + R(id)) * 0.84));
      addDef(h, id, Dc, Dpre, v, { lunge: k2 === 'clash', kd: k2 === 'slash' ? 600 : k2 === 'stab' ? 460 : 420, hatOff: true, spin: i % 2 ? -1 : 1 }); h.cp = V.add(Dpre, V.mul(v, -R(id) * 0.6)); heroPrev = h.PH; });
    // wave 2b: 3-hit air combos (launch / juggle / slam) on one rival at a time, faster
    for (let g = 0; g * 3 + 2 < b2.length; g++) {
      const id = ORDER[(g + 2) % 3], home = CB.homeC(id); side = home.x < HEROC.x ? -1 : home.x > HEROC.x ? 1 : (g % 2 ? 1 : -1); const [t1, t2, t3] = [b2[g * 3], b2[g * 3 + 1], b2[g * 3 + 2]];
      const apex = { x: lerp(home.x, 540, 0.45), y: home.y - 440 }, apex2 = { x: apex.x - side * 120, y: apex.y - 110 };
      const vU = V.unit({ x: side * 0.8, y: -0.6 }), vJ = V.unit({ x: side * 0.9, y: -0.15 }), vS = V.unit({ x: -side * 0.18, y: 1 });
      const h1 = mk({ t: t1, kind: 'upper', weapon: 'keris', att: 'ID', wave: 2, mag: 1.2, hatOff: true }); h1.v = vU; h1.PH = V.sub(home, V.mul(vU, (R('ID') + R(id)) * 0.84)); addDef(h1, id, home, home, vU, { Pn: apex, kd: 0, spin: 1, hatOff: true }); h1.cp = V.add(home, V.mul(vU, -R(id) * 0.5));
      const h2 = mk({ t: t2, kind: 'juggle', weapon: 'bambu', att: 'ID', wave: 2, mag: 1.2, hatOff: true }); h2.v = vJ; h2.PH = V.sub(apex, V.mul(vJ, (R('ID') + R(id)) * 0.84)); addDef(h2, id, apex, apex, vJ, { Pn: apex2, kd: 0, spin: 1, hatOff: true }); h2.cp = V.add(apex, V.mul(vJ, -R(id) * 0.5));
      const h3 = mk({ t: t3, kind: 'smash', weapon: 'keris', att: 'ID', wave: 2, mag: 1.5, hs: hs0 }); h3.v = vS; h3.PH = V.sub(apex2, V.mul(vS, (R('ID') + R(id)) * 0.84)); addDef(h3, id, apex2, apex2, vS, { Pn: home, kd: 0, spin: 1, slam: true }); h3.cp = V.add(apex2, V.mul(vS, -R(id) * 0.5));
      h3.crackAtLand = { id, x: home.x, y: CB.SPEC[id].home.gy };
      heroPrev = h3.PH; }
    // finisher: all three launched toward the aftermath spots, slow-mo, huge hit-stop, white-out
    const hf = mk({ t: finalT, kind: 'spin', weapon: 'both', att: 'ID', wave: 3, mag: 1.7, hs: hs0 * 3, spin: 3, final: true }); hf.v = { x: 1, y: 0 }; hf.PH = { x: HEROC.x, y: HEROC.y - 30 };
    ORDER.forEach((id, j) => { const Dc = cur[id]; const v = V.unit(V.sub(CB.homeC(id), hf.PH)); addDef(hf, id, CB.homeC(id), CB.homeC(id), v, { kd: 700, Pn: CB.afterC(id), spin: 3, hatOff: true, final: true }); }); hf.cp = HEROC;
    hits.sort((a, b) => a.t - b.t);
    const MID = { x: 540, y: 1150 };
    hits.forEach((h, i) => { const cp = h.cp || h.PH; let T;
      if (h.kind === 'clash') T = { z: 1.38, f: V.lerp(MID, cp, 0.8) };
      else if (h.kind === 'slash') T = { z: 1.2, f: V.lerp(MID, V.lerp(h.PH, cp, 0.5), 0.7) };
      else if (h.kind === 'stab') T = { z: 1.05, f: V.lerp(MID, cp, 0.55) };
      else if (h.kind === 'upper') T = { z: 0.9, f: { x: lerp(cp.x, 540, 0.4), y: 1010 } };
      else if (h.kind === 'juggle') T = { z: 0.9, f: { x: lerp(cp.x, 540, 0.4), y: 930 } };
      else if (h.kind === 'smash') T = { z: 0.98, f: { x: lerp(cp.x, 540, 0.5), y: 1000 } };
      else T = { z: 1.08, f: { x: 540, y: 1180 } };
      T.rot = (i % 5 === 2 ? 0.07 : i % 7 === 4 ? -0.07 : 0); if (h.kind === 'smash') T.rot = (i % 2 ? 0.06 : -0.06); h.camT = T; });
    // ---- per-defender events ----
    const evs = { NL: [], PT: [], JP: [] };
    hits.forEach(h => h.defs.forEach(d => evs[d.id].push(Object.assign(d, { t: h.t, hs: h.hs, hit: h }))));
    ORDER.forEach(id => { const L = evs[id]; L.sort((a, b) => a.t - b.t); L.forEach((e, i) => { const n = L[i + 1]; const end = e.final ? TL.fightEnd : (n ? n.t - (n.lunge ? 0.2 : 0.1) : e.t + e.hs + 0.9);
      const room = end - e.t - e.hs; e.tf = e.final ? Math.max(0.5, room) : (e.kind === 'upper' || e.kind === 'juggle') ? Math.max(0.15, (n ? n.t : e.t + 1) - e.t - e.hs) : (e.slam ? Math.min(0.17, room) : clamp(room, 0.18, 0.78)); }); });
    // ---- cracks (ground impacts) ----
    const cracks = []; let ci = 0;
    hits.forEach(h => { h.defs.forEach(d => { const home = CB.SPEC[d.id].home; if (d.slam) return; if (h.kind === 'upper' || h.kind === 'juggle') return; if ((h.kind === 'slash' || h.kind === 'stab') && ci % 2) { ci++; return; } cracks.push({ t: h.t, x: lerp(d.P.x, home.x, 0.3), y: home.gy - 6, p: 0.9 + 0.5 * h.mag, seed: 11 + ci++ * 7.3 }); });
      if (h.crackAtLand) { const d = h.defs[0]; cracks.push({ t: h.t + h.hs + d.tf, x: h.crackAtLand.x, y: h.crackAtLand.y - 6, p: 1.8, seed: 5 + ci++ * 3.7, big: true }); } });
    const F = { hits, evs, cracks, P0, HEROC, finalT, w1, a2, b2, hs0 };
    F.byT = hits.map(h => h.t);
    // hero segment timings
    hits.forEach((h, i) => { const prev = hits[i - 1]; h.prevEnd = prev ? prev.t + prev.hs : TL.drop; h.prevPH = prev ? prev.PH : P0; const gap = h.t - h.prevEnd; h.wd = Math.min(0.2, 0.35 * gap); h.ld = Math.min(0.11, 0.25 * gap);
      h.ready = gap > 1.0 ? { x: HEROC.x, y: HEROC.y - 10 } : V.sub(h.PH, V.mul(h.v, 150)); });
    CB.F = F; return F;
  };

  // ---- time freeze (hit-stop): world-ambient clock holds during [t, t+hs) ----
  CB.tw = function (t) { const hs = CB.freezes || []; for (let i = 0; i < hs.length; i++) { const h = hs[i]; if (t >= h.t && t < h.t + h.hs) return h.t; if (h.t > t) break; } return t; };
  CB.inFreeze = t => CB.tw(t) !== t;

  // ---- hero ----
  CB.heroFight = function (t) {
    const F = CB.F, TL = CB.TL, hits = F.hits; let k = -1; for (let i = 0; i < hits.length; i++) { if (hits[i].t <= t) k = i; else break; }
    const o = { sa: 1, sb: 1, ax: 0, rot: 0, eye: 'determined', atk: null };
    const lastH = hits[hits.length - 1]; const HEROC = F.HEROC;
    if (k >= 0 && t < hits[k].t + hits[k].hs) { const h = hits[k]; o.pos = h.PH; o.ax = V.ang(h.v); o.sa = 1.04; o.sb = 0.97; o.eye = 'angry'; o.atk = { h, ph: 'contact', ang: V.ang(h.v) + 0.25 }; if (h.kind === 'spin') { o.rot = 0; } return o; }
    const pa = k >= 0 ? hits[k].PH : F.P0, ta = k >= 0 ? hits[k].t + hits[k].hs : TL.drop; const n = hits[k + 1];
    if (!n) { const u = clamp((t - ta) / 0.9); o.pos = V.lerp(pa, { x: HEROC.x, y: HEROC.y }, E.out3(u)); o.atk = k >= 0 ? { h: hits[k], ph: 'follow', ang: 0, tau: t - ta } : null; const tau = t - ta; o.ax = V.ang(hits[k].v); o.sa = 1 - 0.08 * CB.spr(tau) ; o.sb = 1 + 0.08 * CB.spr(tau); o.eye = tau < 0.5 ? 'angry' : 'determined'; return o; }
    const tTravelEnd = n.t - n.wd - n.ld, windStart = tTravelEnd, lungeStart = n.t - n.ld; const av = V.ang(n.v);
    const travelDur = Math.max(0.05, Math.min(0.5, tTravelEnd - ta));
    if (t < windStart) { const u = clamp((t - ta) / travelDur); const e = E.io3(u); o.pos = V.lerp(pa, n.ready, e); o.pos.y -= (n.ready.y !== pa.y || true ? 70 : 0) * Math.sin(Math.PI * u) * (travelDur > 0.15 ? 1 : 0.4); o.ax = V.ang(V.sub(n.ready, pa)); const sp = Math.sin(Math.PI * u); o.sa = 1 + 0.05 * sp; o.sb = 1 - 0.04 * sp;
      const tau = t - ta; if (k >= 0 && tau < 0.45) { o.ax = V.ang(hits[k].v); o.sa = 1 - 0.2 * CB.spr(tau) * 0 + 0 ; }
      o.atk = { h: n, ph: 'ready', ang: (k >= 0 ? V.ang(hits[k].v) + 0.25 : av - 1.9), tau }; if (k >= 0 && tau < 0.3) o.atk.follow = hits[k]; o.eye = 'determined'; return o; }
    if (t < lungeStart) { const w = clamp((t - windStart) / Math.max(1e-3, n.wd)); const e = E.out3(w); o.pos = V.sub(n.ready, V.mul(n.v, 55 * e)); o.ax = av; o.sa = 1 - 0.07 * e; o.sb = 1 + 0.06 * e; o.eye = 'angry'; o.atk = { h: n, ph: 'wind', ang: av - 1.9 - 0.25 * e, w: e }; return o; }
    const l = clamp((t - lungeStart) / Math.max(1e-3, n.ld)); const e = E.in3(l); const from = V.sub(n.ready, V.mul(n.v, 55)); o.pos = V.lerp(from, n.PH, e); o.ax = av; o.sa = 1 + 0.12 * e; o.sb = 1 - 0.08 * e; o.eye = 'angry'; o.atk = { h: n, ph: 'lunge', ang: lerp(av - 2.15, av + 0.25, E.out2(l)), l }; return o;
  };

  // ---- rivals ----
  const ballistic = (y0, vy, g, floor, e, tau) => { let y = y0, v = vy; for (let i = 0; i < 4; i++) { const disc = v * v + 2 * g * (floor - y); const th = (-v + Math.sqrt(Math.max(0, disc))) / g; if (tau < th) return y + v * tau + 0.5 * g * tau * tau; tau -= th; y = floor; v = -(v + g * th) * e; if (Math.abs(v) < 60) return floor; } return floor; };
  CB.hatState = function (id, t) { // returns null (attached) or {x,y,rot,s}
    const evs = CB.F.evs[id]; let ev = null; for (const e of evs) if (e.hatOff && e.t <= t) ev = e; if (!ev) return null;
    const sp = CB.SPEC[id], tau = t - ev.t; const c0 = V.add(ev.P, { x: 0, y: -sp.R * 0.9 }); const floorY = (ev.final ? CB.AFTER[id].gy : sp.home.gy) - 10;
    const v = ev.v || { x: 0, y: -1 }; const sd = hash(ev.t * 7.1 + 1.3); const vx = v.x * 520 + (sd - 0.5) * 220, vy = v.y * 380 - 760; const pos = (T) => ({ x: c0.x + vx * T * (T > 1.2 ? 0.2 + 0 : 1) * (T > 1.2 ? 1 : 1), y: ballistic(c0.y, vy, 3200, floorY, 0.42, T) });
    const hx = (T) => c0.x + vx * Math.min(T, 1.4) * 0.85 - (Math.max(0, T - 1.0)) * 0; const hy = (T) => ballistic(c0.y, vy, 3200, floorY, 0.42, T);
    const spin = (sd > 0.5 ? 1 : -1) * (9 + sd * 5); const settle = 1.5;
    const restPos = () => ({ x: hx(settle), y: hy(settle), rot: spin * 0.9 });
    if (ev.final) { const x = clamp(hx(tau), -50, 1130); const rot = tau < 1.4 ? spin * tau * Math.exp(-tau * 0.8) : spin * 1.4 * Math.exp(-1.12) + 0.3; const af = CB.AFTER[id]; const rest = { x: af.x + (id === 'NL' ? 30 : id === 'PT' ? -30 : 150), y: af.gy + (id === 'JP' ? 20 : 34), rot: (id === 'PT' ? -0.3 : 0.25), s: 0.8 }; const w = sstep(0.85, 1.45, tau); return { x: lerp(x, rest.x, w), y: lerp(hy(tau), rest.y, w), rot: lerp(rot, rest.rot, w), s: lerp(1, rest.s, w) }; }
    const tr = 1.05, back = 0.32;
    if (tau < tr) return { x: hx(tau), y: hy(tau), rot: spin * Math.min(tau, 0.9) * Math.exp(-tau * 0.5), s: 1 };
    const r0 = { x: hx(tr), y: hy(tr), rot: spin * 0.9 * Math.exp(-tr * 0.5) }; const u = (tau - tr) / back; if (u >= 1) return null;
    const rc = CB.rivalPos ? CB.rivalPos(id, t) : CB.homeC(id); const tgt = { x: rc.x, y: rc.y - sp.R * 0.95 }; const e = E.in2(u);
    return { x: lerp(r0.x, tgt.x, e), y: lerp(r0.y, tgt.y, e) - 140 * Math.sin(Math.PI * u), rot: lerp(r0.rot, -0.1, e), s: 1 };
  };
  CB.hatPopAge = function (id, t) { const evs = CB.F.evs[id]; let r = null; for (const e of evs) if (e.hatOff && !e.final) { const tr = e.t + 1.05 + 0.32; if (t >= tr) r = t - tr; } return r; };

  CB.rivalFight = function (id, t) {
    const F = CB.F, TL = CB.TL, evs = F.evs[id], sp = CB.SPEC[id], home = CB.homeC(id); let k = -1; for (let i = 0; i < evs.length; i++) { if (evs[i].t <= t) k = i; else break; }
    const o = { pos: home, sa: 1, sb: 1, ax: 0, rot: 0, eye: 'angry', air: false, contact: false };
    const n = evs[k + 1];
    if (k < 0) { o.pos = home; if (n && n.lunge && t > n.t - 0.2) { const u = clamp((t - (n.t - 0.2)) / 0.2); o.pos = V.lerp(home, n.P, E.in3(u)); o.ax = V.ang(n.v); o.sa = 1 + 0.25 * u; o.sb = 1 - 0.15 * u; }
      if (t > TL.drop - 0.3 && t < n.t - 0.2) { const w = (t - TL.drop); o.sa = 1 + 0.04 * Math.sin(w * 40); } return o; }
    const ev = evs[k], tau = t - (ev.t + ev.hs), m = ev.mag || 1; const kd = ev.kd || 0, v = ev.v;
    if (tau < 0) { o.pos = ev.P; o.ax = V.ang(v); o.sa = 1 - 0.34 * m; o.sb = 1 + 0.3 * m; o.eye = 'squint'; o.contact = true; return o; }
    if (tau < ev.tf) { const u = tau / ev.tf; let p;
      if (ev.kind === 'upper') p = V.lerp(ev.P, ev.Pn, E.out2(u));
      else if (ev.kind === 'juggle') { p = V.lerp(ev.P, ev.Pn, E.out2(u)); p.y -= 60 * Math.sin(Math.PI * u); }
      else if (ev.slam) { p = V.lerp(ev.P, ev.Pn, E.in2(u)); }
      else if (ev.final) { const C1 = V.add(ev.P, V.add(V.mul(v, kd), { x: 0, y: -260 })), C2 = V.add(ev.Pn, { x: 0, y: -160 }); const s = E.out2(u) * 0.55 + u * 0.45; const a = 1 - s; p = { x: a * a * a * ev.P.x + 3 * a * a * s * C1.x + 3 * a * s * s * C2.x + s * s * s * ev.Pn.x, y: a * a * a * ev.P.y + 3 * a * a * s * C1.y + 3 * a * s * s * C2.y + s * s * s * ev.Pn.y }; }
      else { const C1 = V.add(ev.P, V.add(V.mul(v, kd * 1.15), { x: 0, y: -kd * 0.28 })), C2 = V.add(ev.Pn, V.mul(v, kd * 0.12)); const s = 1 - Math.pow(1 - u, 1.7) * 0.9 - 0.1 * (1 - u); const q = clamp(u * 0.0 + (1 - Math.pow(1 - u, 1.35)) * 0.35 + u * 0.65); const a = 1 - q; p = { x: a * a * a * ev.P.x + 3 * a * a * q * C1.x + 3 * a * q * q * C2.x + q * q * q * ev.Pn.x, y: a * a * a * ev.P.y + 3 * a * a * q * C1.y + 3 * a * q * q * C2.y + q * q * q * ev.Pn.y }; }
      o.pos = p; o.air = true; o.ax = V.ang(v); const sprv = CB.spr(tau); o.sa = 1 - 0.34 * m * sprv; o.sb = 1 + 0.3 * m * sprv; o.rot = (ev.spin || 0) * 2 * Math.PI * (ev.final ? E.out2(u) : E.out3(Math.min(1, u * 1.15))); o.eye = tau < 0.28 ? 'squint' : (ev.slam ? 'dizzy' : 'shocked'); if (ev.final) o.eye = u < 0.7 ? 'squint' : 'dizzy'; return o; }
    // settled at Pn
    const tl = tau - ev.tf; o.pos = ev.Pn; o.rot = 0; o.eye = ev.final ? 'sad' : 'angry';
    if (ev.Pn.y > home.y - 40 || ev.final) { const s2 = CB.spr(tl, 8, 30) * (ev.slam ? 1.25 : ev.final ? 1.2 : 0.7); o.sa = 1 + 0.3 * s2; o.sb = 1 - 0.3 * s2; o.ax = 0; o.landed = tl; }
    if (n && !ev.final) { if (n.lunge && t > n.t - 0.2) { const u = clamp((t - (n.t - 0.2)) / 0.2); o.pos = V.lerp(ev.Pn, n.P, E.in3(u)); o.ax = V.ang(n.v); o.sa = 1 + 0.25 * u; o.sb = 1 - 0.15 * u; } else if (t > n.t - 0.12) { const u = (t - (n.t - 0.12)) / 0.12; o.sa = 1 + 0.08 * u; o.sb = 1 - 0.08 * u; } }
    return o;
  };

  // ---- camera ----
  CB.fightCam = function (t) {
    const F = CB.F, TL = CB.TL, hits = F.hits; const HEROC = F.HEROC; const tw = CB.tw(t);
    const D0 = { z: 1.0, f: { x: 540, y: 1180 }, rot: 0 };
    let k = -1; for (let i = 0; i < hits.length; i++) { if (hits[i].t - 0.16 <= tw) k = i; else break; }
    const cur = k >= 0 ? hits[k].camT : D0, prev = k > 0 ? hits[k - 1].camT : D0; const s = k >= 0 ? E.io3(clamp((tw - (hits[k].t - 0.16)) / 0.2)) : 0;
    let z = lerp(prev.z, cur.z, s), f = V.lerp(prev.f, cur.f, s), rot = lerp(prev.rot, cur.rot, s);
    // wave-1 gap: slow push-in on the hero (ready pose)
    const wg = sstep(TL.gapA, TL.gapA + 0.35, tw) * (1 - sstep(TL.drop2 - 0.25, TL.drop2 + 0.02, tw)); z = lerp(z, 1.32, wg); f = V.lerp(f, { x: HEROC.x, y: HEROC.y - 70 }, wg); rot = lerp(rot, 0, wg);
    // drop punches + finisher push
    z += 0.3 * Math.exp(-Math.max(0, tw - TL.drop) * 4) * (tw >= TL.drop ? 1 : 0) + 0.38 * Math.exp(-Math.max(0, tw - TL.drop2) * 5) * (tw >= TL.drop2 ? 1 : 0);
    const fk = sstep(F.finalT - 0.45, F.finalT, tw) * (1 - sstep(F.finalT + 0.5, TL.fightEnd, tw)); z = lerp(z, 1.4, fk); f = V.lerp(f, { x: 540, y: 1150 }, fk); rot = lerp(rot, 0, fk);
    const fo = sstep(F.finalT + 0.5, TL.fightEnd, tw); z = lerp(z, 1.0, fo); f = V.lerp(f, { x: 540, y: 960 }, fo);
    let punch = 0, shake = 0; const add = (te, a, zp) => { const d = tw - te; if (d >= 0 && d < 1.2) { shake += a * Math.exp(-d * 8); punch += zp * Math.exp(-d * 9); } };
    add(TL.drop, CB.style.physics.camera_shake_drop_px * 1.15, 0.0); add(TL.drop2, CB.style.physics.camera_shake_drop_px * 1.45, 0.0);
    hits.forEach(h => { add(h.t, (h.final ? 34 : 6 + 6 * h.mag), 0.03 * h.mag + (h.final ? 0.08 : 0)); }); F.cracks.forEach(c => { if (c.big) add(c.t, 16, 0.03); });
    z += punch;
    const sx = CB.noise1(Math.floor(tw * 45) * 1.7 + 3.1) * shake, sy = CB.noise1(Math.floor(tw * 45) * 2.3 + 9.4) * shake * 0.8;
    return { z, fx: f.x, fy: f.y, sx, sy, rot };
  };
})();
