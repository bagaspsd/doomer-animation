// Scene renderer for episode_indonesia. renderFrame(t) is a PURE function of t (and beats/dialogue data).
(function () {
  const CB = window.CB; const { clamp, lerp, E, sstep, hash, V } = CB; const Vv = CB.V;
  const SP = () => CB.SPEC;
  const FLASH = { pulse: 0 };

  CB.PROP.sambal = [
    { d: 'M-30 0 L-30 -110 Q-30 -150 -12 -168 L-12 -190 L12 -190 L12 -168 Q30 -150 30 -110 L30 0 Z', f: '#e0262a' },
    { d: 'M16 -160 Q30 -130 30 -110 L30 0 L12 0 Z', f: 'rgba(0,0,0,.2)', s: false },
    { d: 'M-14 -190 L14 -190 L14 -214 L-14 -214 Z', f: '#fff', lw: 5 }, { d: 'M-30 -96 L30 -96 L30 -44 L-30 -44 Z', f: '#fff6d8', lw: 5 }, { d: CB.circ(0, -70, 12), f: '#e0262a', lw: 4 },
  ];

  // ---------------- init ----------------
  CB.init = function (data) {
    CB.cfg = data.episode; CB.style = data.style; CB.OUT = data.style.outline_px || 7;
    CB.beats = new CB.Beats(data.beats);
    const man = {}; (data.voice || []).forEach(m => man[m.id] = m);
    CB.lines = data.dialogue.lines.map(l => { const m = man[l.id]; return Object.assign({}, l, { dur: m ? m.dur : Math.min(l.max_dur || 2, 0.07 * l.text.length), env: m ? m.envelope : null, voiced: !!m }); });
    CB.canvas = document.getElementById('c'); CB.ctx = CB.canvas.getContext('2d');
    CB.buildTL(); CB.buildFight();
    const TL = CB.TL, F = CB.F; TL.worldEnd = F.finalT + 0.45;
    CB.freezes = F.hits.map(h => ({ t: h.t, hs: h.hs })).concat([{ t: TL.m2, hs: F.hs0 }, { t: TL.s2, hs: F.hs0 }]).sort((a, b) => a.t - b.t);
    CB.rivalPos = (id, t) => (t >= TL.cardEnd && t < TL.worldEnd ? CB.rivalFight(id, t).pos : CB.homeC(id));
  };

  // ---------------- helpers ----------------
  const blinkAt = (t, seed) => { const per = 2.6 + hash(seed) * 1.4, ph = (t + seed * 1.7) % per; return ph < 0.11 ? Math.sin(Math.PI * ph / 0.11) : 0; };
  function talk(id, t) { // 0..1 envelope for entity id
    for (const l of CB.lines) { if (l.spk !== id) continue; const u = t - l.t; if (u >= 0 && u <= l.dur) { if (l.env) { const i = Math.min(l.env.length - 1, Math.floor(u * 60)); return l.env[i] || 0; } return 0.5 + 0.5 * Math.sin(u * 55); } } return 0;
  }
  function speaking(id, t) { return CB.lines.find(l => l.spk === id && t >= l.t && t <= l.t + l.dur + 0.1); }
  function idle(t, amp = 14, off = 0) { const B = CB.beats; const tt = t - off * 0; const p = B.phase(tt), since = B.since(tt); const h = amp * Math.pow(Math.sin(Math.PI * p), 0.9); const s = CB.spr(since, 11, 30); return { h, sa: 1 + 0.09 * s, sb: 1 - 0.09 * s }; }
  function lookAt(a, b, mx = 1) { const d = Vv.unit(Vv.sub(b, a)); return { x: d.x * mx, y: d.y * mx * 0.7 }; }
  const shape = (st, ob) => Object.assign(st, ob);

  // entry animation (one hop per beat from off-screen). returns null if not yet visible
  function entry(id, t) {
    const e = CB.TL.entry[id], B = CB.beats, sp = CB.SPEC[id]; const li = B.idx(e.land + 1e-6), start = B.at(li - e.n); if (t < start) return null;
    if (t >= e.land) return { done: true, age: t - e.land };
    const i = Math.min(e.n - 1, Math.floor((B.idx(t) - (li - e.n)))); const a = B.at(li - e.n + i), b = B.at(li - e.n + i + 1), u = clamp((t - a) / (b - a)); const home = sp.home;
    const sx = e.from === 'left' ? -230 : e.from === 'right' ? 1310 : home.x; const total = e.n; const pf = (k) => k <= 0 ? sx : (k >= total ? home.x : lerp(sx, home.x, k / total));
    if (e.from === 'top') { const y = lerp(-320, 0, E.in2(u)); return { x: home.x, hop: (home.gy + 320) * (1 - E.in2(u)), sa: 0.88, sb: 1.16, ax: 0, whoosh: true, age: t - a, top: true }; }
    const x = lerp(pf(i), pf(i + 1), E.io2(u)); const hop = 150 * Math.sin(Math.PI * u) + 0; const st = Math.sin(Math.PI * u); return { x, hop, sa: 1 - 0.1 * st, sb: 1 + 0.14 * st, ax: 0, rot: lerp(e.from === 'left' ? -0.3 : 0.3, 0, u) * 0 };
  }
  const landSquash = age => { const s = CB.spr(age, 9, 30); return { sa: 1 + 0.28 * s, sb: 1 - 0.28 * s }; };

  // ---------------- props ----------------
  function propDraw(ctx, kind, x, y, s, o = {}) { const sq = o.sq || 0; const m = CB.mat(x, y, o.rot || 0, s * (1 + 0.12 * sq), s * (1 - 0.12 * sq)); CB.drawLayers(ctx, CB.PROP[kind], m, { alpha: o.alpha }); }
  function propState(kind, t) {
    const TL = CB.TL, B = CB.beats; const tw = CB.tw(t);
    const base = { indomie: { x: 170, y: 1450, s: 0.85 }, rendang: { x: 910, y: 1450, s: 0.82 }, sack: { x: 780, y: 1230, s: 0.8 } }[kind];
    let { x, y, s } = base; let hop = 0; const pu = B.pulse(tw, 12);
    if (kind === 'sack') { const e0 = TL.hookEnd, e1 = B.nth(e0, 1); if (tw >= e0) { const u = clamp((tw - e0) / (e1 - e0)); x = lerp(780, 410, E.io2(u)); y = lerp(1230, 1478, E.io2(u)); s = lerp(0.8, 0.5, u); hop = 120 * Math.sin(Math.PI * u); } }
    // absorption in power-up
    const absT = [B.nth(TL.drop, -7), B.nth(TL.drop, -6), B.nth(TL.drop, -5)]; const idx = { indomie: 0, rendang: 1, sack: 2 }[kind]; const ta = absT[idx];
    if (tw < TL.powStart - 0.01 || tw >= ta + 0.5) { if (tw >= ta + 0.5) return null; }
    let alpha = 1, sq = pu; if (tw >= ta) { const u = clamp((tw - ta) / 0.5); const hc = Vv.add(CB.heroPoseHome(tw), { x: 0, y: 0 }); const e = E.in3(u); x = lerp(x, hc.x, e); y = lerp(y, hc.y + 100, e) - 160 * Math.sin(Math.PI * u); s *= 1 - 0.85 * e; sq = 0; }
    return { x, y: y - hop, s, sq, shadowY: y };
  }
  CB.heroPoseHome = (t) => { const TL = CB.TL; const lift = 130 * E.io2(sstep(TL.powStart + 1.0, TL.drop - 0.1, t)); const c = CB.homeC('ID'); return { x: c.x, y: c.y - lift }; };

  // ---------------- entity assembly ----------------
  function ballPose(id, st) {
    const R = CB.SPEC[id].R; return Object.assign({ country: CB.SPEC[id].country, R, sa: 1, sb: 1, ax: 0, rot: 0, eye: 'neutral', look: { x: 0, y: 0 } }, st);
  }
  function groundedSt(id, x, gy, o) { const R = CB.SPEC[id].R, sa = o.sa || 1, sb = o.sb || 1; return { cx: x, cy: gy - R * sb - (o.hop || 0), gy, sa, sb, hopH: o.hop || 0 }; }

  // hero weapons rest pose + attack pose
  function heroWeapons(t, c, R, atk, appear) { // appear: {k, glow}
    if (appear.w <= 0) return [];
    const sc = appear.w, sw = 1.0 * Math.min(1, E.outBack(clamp(appear.w))); const wob = Math.sin(t * 5) * 0.06 + CB.beats.pulse(t, 8) * 0.12;
    const mk = (kind, hold, ang, s, back) => { const hx = c.x + Math.cos(hold) * R * 0.92, hy = c.y + Math.sin(hold) * R * 0.92; return { kind, x: hx, y: hy, ang, s, back, glow: appear.glow }; };
    let kerisA = { hold: 2.35, ang: -2.2 + wob, s: 1.25 * sw }, bambuA = { hold: 0.45, ang: -1.28 - wob * 0.6, s: 0.75 * sw };
    if (atk) { const a = atk.ang, h = atk.h; const act = h.weapon;
      const hold = a - 0.5; const spec = { hold, ang: a, s: (act === 'bambu' ? 0.75 : 1.25) * sw };
      if (act === 'bambu') { bambuA = spec; if (atk.ph === 'lunge' || atk.ph === 'contact') { const ext = atk.ph === 'lunge' ? 0.4 + 0.6 * atk.l : 1; spec.hold = a; spec.s = 0.75 * sw; spec.push = ext * R * 0.65; } }
      else if (act === 'both') { kerisA = { hold: a * 1.0 + 2.2, ang: a + 2.2, s: 1.25 * sw }; bambuA = { hold: a - 0.2, ang: a - 0.2, s: 0.75 * sw }; if (atk.ph === 'contact' || atk.ph === 'lunge') { const sp = (atk.ph === 'contact' ? 1 : atk.l); kerisA.hold = sp * 3.1 + 1.0; kerisA.ang = kerisA.hold + 0.6; bambuA.hold = sp * 3.1 - 2.1; bambuA.ang = bambuA.hold + 0.6; } }
      else kerisA = spec; }
    const k = mk('keris', kerisA.hold, kerisA.ang, kerisA.s, false), b = mk('bambu', bambuA.hold, bambuA.ang, bambuA.s, false);
    if (bambuA.push) { b.x += Math.cos(bambuA.ang) * bambuA.push; b.y += Math.sin(bambuA.ang) * bambuA.push; }
    return [b, k];
  }
  // rival weapon
  const WIDLE = { NL: { hold: 0.35, ang: -1.0 }, PT: { hold: Math.PI - 0.35, ang: -Math.PI + 1.0 }, JP: { hold: 0.25, ang: -1.15 } };
  function rivalWeapon(id, c, R, t, o) {
    const w = WIDLE[id]; let hold = w.hold, ang = w.ang + Math.sin(t * 6 + R) * 0.05 + CB.beats.pulse(t, 8) * 0.1 * (id === 'PT' ? -1 : 1);
    if (o && o.aim != null) { hold = o.aim - 0.12; ang = o.aim + (o.raise || 0); }
    if (o && o.rot) { hold += o.rot; ang += o.rot; }
    return [{ kind: CB.SPEC[id].weapon, x: c.x + Math.cos(hold) * R * 0.95, y: c.y + Math.sin(hold) * R * 0.95, ang, s: id === 'JP' ? 1.0 : 0.95 }];
  }


  // ---------------- map layer helpers ----------------
  const eraAt = t => { const TL = CB.TL; if (t < TL.hookEnd) return 0; if (t < TL.hookEnd + 0.4) return E.io2((t - TL.hookEnd) / 0.4); if (t < TL.worldEnd) return 1; return 1 - E.io2(clamp((t - TL.worldEnd) / 0.5)); };
  function regionK(t) { const TL = CB.TL; const hi = {}; const R = TL.regions; const set = (gs, k) => gs.forEach(g => hi[g] = k); const kk = i => E.out3(clamp((t - R[i]) / 0.3));
    if (t >= R[0] && t < CB.TL.drop) { set(['sumatra'], kk(0)); set(['java', 'nusa'], kk(1)); set(['kalimantan'], kk(2)); set(['sulawesi', 'maluku', 'papua', 'other'], kk(3)); } return hi; }
  const idnAllAt = t => { const TL = CB.TL; return t >= TL.worldEnd ? 1 - E.io2(clamp((t - TL.worldEnd) / 0.5)) : 0; };

  // ---------------- main frame ----------------
  CB.renderFrame = function (t, opts = {}) {
    const ctx = CB.ctx, TL = CB.TL, B = CB.beats, F = CB.F; const tw = CB.tw(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.clearRect(0, 0, 1080, 1920);
    if (t >= TL.outro) { drawOutro(ctx, t); return; }
    if (t >= TL.drop && t < TL.cardEnd) { drawCard(ctx, t); return; }
    const phase = t < TL.drop ? 'stage' : t < TL.worldEnd ? 'fight' : 'stage';
    let cam = { z: 1, fx: 540, fy: 960, sx: 0, sy: 0, rot: 0 }; const pu = B.pulse(tw, 9);
    if (phase === 'fight') cam = CB.fightCam(t);
    else if (t < TL.powStart) { cam.z = 1 + 0.006 * pu; ['r6', 'r7', 'r8'].map(id => CB.lines.find(l => l.id === id)).forEach(l => { const d = tw - l.t; if (d >= 0 && d < 0.5) cam.sx += Math.sin(d * 120) * 7 * Math.exp(-d * 7); }); }
    else if (t < TL.drop) { const k = E.io2(sstep(TL.powStart, TL.drop, t)); cam.z = lerp(1, 1.16, k); cam.fy = lerp(960, 1130, k); const bs = sstep(TL.buildStart, TL.drop, t); cam.sx = CB.noise1(Math.floor(tw * 40) * 1.3) * 3.5 * bs; cam.sy = CB.noise1(Math.floor(tw * 40) * 2.1 + 4) * 3.5 * bs; }
    else { const dn = tw - TL.m2, ds = tw - TL.s2; if (dn >= 0 && dn < 1) { cam.z += 0.07 * Math.exp(-dn * 7); cam.sx = CB.noise1(Math.floor(tw * 50) * 1.7) * 18 * Math.exp(-dn * 8); cam.sy = CB.noise1(Math.floor(tw * 50) * 2.7) * 14 * Math.exp(-dn * 8); cam.fx = 540 + 80 * Math.exp(-dn * 5); cam.fy = 1100; } if (ds >= 0 && ds < 1) { cam.z += 0.07 * Math.exp(-ds * 7); cam.sx = CB.noise1(Math.floor(tw * 50) * 1.7) * 16 * Math.exp(-ds * 8); cam.sy = CB.noise1(Math.floor(tw * 50) * 2.7) * 12 * Math.exp(-ds * 8); cam.fx = 540 - 80 * Math.exp(-ds * 5); cam.fy = 1100; } }
    ctx.fillStyle = CB.OCEAN; ctx.fillRect(0, 0, 1080, 1920);
    ctx.save(); ctx.translate(540 + cam.sx, 960 + cam.sy); ctx.rotate(cam.rot || 0); ctx.scale(cam.z, cam.z); ctx.translate(-cam.fx, -cam.fy);
    ctx.fillStyle = CB.OCEAN; ctx.fillRect(-9000, -9000, 24000, 24000);
    if (phase === 'fight') drawFightWorld(ctx, t, tw, cam); else drawStageWorld(ctx, t, tw, cam);
    ctx.restore();
    drawScreen(ctx, t, tw, cam);
  };

  function stageEntities(t, tw) { // hook, rivals, build and aftermath in STAGE coordinates
    const TL = CB.TL, B = CB.beats, F = CB.F; const ents = [], hats = [];
    const heroC = heroCenter(t); const after = t >= TL.worldEnd;
    ['NL', 'PT', 'JP'].forEach(id => { let st = null; if (!after) st = rivalArgue(id, t, tw, t >= TL.powStart); else st = rivalAfterStage(id, t, tw, hats); if (st) ents.push(st); });
    ents.push(heroState(t, tw, heroC, hats, []));
    if (t >= TL.fightEnd - 0.3) { const my = guest('MY', t, tw, ents[ents.length - 1]); if (my) ents.push(my); const sg = guest('SG', t, tw, ents[ents.length - 2]); if (sg) ents.push(sg); }
    return { ents, hats };
  }
  const AFT_HAT = { NL: { dx: 30, dy: 34, rot: 0.25 }, PT: { dx: -30, dy: 34, rot: -0.3 }, JP: { dx: 150, dy: 20, rot: 0.25 } };
  function rivalAfterStage(id, t, tw, hats) {
    const TL = CB.TL, sp = CB.SPEC[id], R = sp.R, af = CB.AFTER[id]; const t0 = TL.fightEnd - 0.55; if (t < t0) return null; const u = clamp((t - t0) / 0.55);
    const fall = (1 - E.in2(u)) * 1100; const age = t - TL.fightEnd; let sa = 1, sb = 1; if (age >= 0) { const s = CB.spr(age, 8, 28) * 0.3; sa = 1 + s; sb = 1 - s; } else { sa = 0.9; sb = 1.12; }
    const ln = { NL: 'a1', PT: 'a2', JP: 'a3' }[id]; const l = CB.lines.find(x => x.id === ln); const tk = talk(id, t); let rot = Math.sin(tw * 9 + R) * 0.04; let dy = 0;
    if (l && tw >= l.t - 0.1 && tw <= l.t + l.dur + 0.3) { const q = (tw - l.t) / (l.dur + 0.3); rot += 0.18 * Math.sin(Math.PI * clamp(q)); dy = 8 * Math.sin(Math.PI * clamp(q)); } sa *= 1 + 0.07 * tk; sb *= 1 - 0.07 * tk;
    const cx = af.x, cy = af.gy - R * sb - fall + dy; const hp = AFT_HAT[id]; const hu = clamp((t - t0 - 0.05) / 0.55); hats.push({ kind: sp.hat, x: af.x + hp.dx, y: af.gy + hp.dy - (1 - E.in2(hu)) * 1100, rot: hp.rot, s: 0.8 });
    return { id, cx, cy, gy: af.gy, sa, sb, ax: 0, rot, eye: 'sad', bandage: 3, tears: true, tearPhase: tw * 1.6, look: lookAt({ x: cx, y: cy }, { x: 540, y: 1300 }), weapons: [], hat: { kind: sp.hat, off: true }, blink: blinkAt(tw, R), shadowGy: af.gy };
  }

  function drawStageWorld(ctx, t, tw, cam) {
    const TL = CB.TL, B = CB.beats; const dark = darkness(t);
    CB.drawStageMap(ctx, { era: eraAt(t), hi: regionK(t), all: idnAllAt(t), glow: false }, cam.z);
    const { ents, hats } = stageEntities(t, tw); const hero = ents.find(e => e.id === 'ID');
    const props = []; if (t < TL.drop) ['indomie', 'rendang', 'sack'].forEach(k => { const ps = propState(k, t); if (ps) props.push(Object.assign({ kind: k }, ps)); });
    if (t >= TL.fightEnd - 0.3) { const pl = { x: 800, y: 1470, s: 0.62 }; props.push({ kind: 'rendang', x: pl.x, y: pl.y, s: pl.s, sq: B.pulse(tw, 10), shadowY: pl.y });
      const sgE = TL.entry.SG; if (t >= sgE.land - B.period * 2) props.push({ kind: 'sambal', x: 345, y: 1470, s: 0.62, sq: B.pulse(tw, 10), shadowY: 1470, gone: t >= TL.s2 }); }
    const sh = e => { const R = CB.SPEC[e.id].R; const hH = Math.max(0, (e.shadowGy || e.gy) - (e.cy + R * (e.sb || 1))); CB.drawShadow(ctx, e.cx, e.shadowGy || e.gy, R * Math.sqrt(Math.max(0.7, e.sa || 1)), hH, 1); };
    props.forEach(p => { if (!p.gone) CB.drawShadow(ctx, p.x, p.shadowY, 85 * p.s, 0, 1); }); ents.forEach(e => { if (!e.hidden) sh(e); });
    props.forEach(p => { if (!p.gone) propDraw(ctx, p.kind, p.x, p.y, p.s, { sq: p.sq }); });
    ents.filter(e => e.id !== 'ID').sort((a, b) => a.gy - b.gy).forEach(e => { if (!e.hidden && !e.front) drawEnt(ctx, e); });
    hats.forEach(h => CB.drawHatWorld(ctx, h));
    if (dark > 0) { ctx.fillStyle = `rgba(6,0,14,${dark})`; ctx.fillRect(-900, -900, 2880, 3720);
      if (t >= TL.regions[0]) CB.stageWrap(ctx, cam.z, px => CB.drawIdnHi(ctx, { hi: regionK(t), px, glow: true })); }
    drawEnt(ctx, hero);
    drawStageFx(ctx, t, tw, hero);
    ents.filter(e => e.front && !e.hidden && e.trail).forEach(e => drawTrail(ctx, e, e.trail.dx, e.trail.dy, 520));
    ents.filter(e => e.front && !e.hidden).forEach(e => drawEnt(ctx, e));
  }
  function drawTrail(ctx, e, dx, dy, len) { const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, Rr = CB.SPEC[e.id].R, nx = -uy, ny = ux; ctx.save(); ctx.globalAlpha = 0.72; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(e.cx + nx * Rr * 0.9, e.cy + ny * Rr * 0.9); ctx.lineTo(e.cx - ux * len, e.cy - uy * len); ctx.lineTo(e.cx - nx * Rr * 0.9, e.cy - ny * Rr * 0.9); ctx.closePath(); ctx.fill(); ctx.restore(); }

  // ---------------- FIGHT world: map space, one duel per island ----------------
  function drawFightWorld(ctx, t, tw, cam) {
    const TL = CB.TL, B = CB.beats, F = CB.F; const px = 1 / cam.z, fin = F.finalT;
    CB.drawGeoMap(ctx, { era: 0.15, all: 1, glow: true, px });
    // flat cracks on the land under every ground impact (stay for a long while)
    F.cracks.forEach(c => { if (t < c.t) return; const age = tw - c.t; CB.drawMapCrack(ctx, CB.genCrack(c.seed, c.p), c.x, c.y, clamp(age / 0.12), 1 - sstep(9, 12, age), px); });
    // skid marks where knocked-back rivals land
    ['NL', 'PT', 'JP'].forEach(id => F.evs[id].forEach(e => { if (e.kind === 'move' || e.final || e.slam || e.kind === 'upper' || e.kind === 'juggle') return; const tl = e.t + e.hs + e.tf, age = tw - tl; if (age < 0 || age > 5) return; const d = V.sub(e.Pn, e.P), L = Math.hypot(d.x, d.y); if (L < 250) return; const ux = d.x / L, uy = d.y / L, gy = e.Pn.y + CB.SPEC[id].R;
      ctx.save(); ctx.clip(CB.landPath); ctx.globalAlpha = 0.55 * (1 - sstep(2.5, 5, age)); ctx.strokeStyle = '#2a2230'; ctx.lineCap = 'round'; ctx.lineWidth = 9 * px; for (const o of [-26, 26]) { ctx.beginPath(); ctx.moveTo(e.Pn.x - ux * 190 + 0 * o, gy - uy * 190 * 0.3 + o * 0.5); ctx.lineTo(e.Pn.x - ux * 20, gy - uy * 20 * 0.3 + o * 0.5); ctx.stroke(); } ctx.restore(); }));
    const ents = []; const hats = []; const hero = fightHero(t, tw); const heroC = { x: hero.cx, y: hero.cy };
    ['NL', 'PT', 'JP'].forEach(id => { const sp = CB.SPEC[id], R = sp.R; const f = CB.rivalFight(id, t); const c = f.pos; const hs = CB.hatState(id, t); const evs = F.evs[id]; let nxt = null, cur = null; for (const e of evs) { if (e.t > t && !nxt && e.kind !== 'move') nxt = e; if (e.t <= t) cur = e; }
      let wopt = null; if (nxt && nxt.lunge && t > nxt.t - 0.22) wopt = { aim: V.ang(V.mul(nxt.v, -1)), raise: lerp(-1.0, 0, sstep(nxt.t - 0.2, nxt.t, t)) }; if (cur && cur.kind !== 'move' && t < cur.t + cur.hs && cur.lunge) wopt = { aim: V.ang(V.mul(cur.v, -1)), raise: 0 };
      if (!wopt) { const aim = V.ang(V.sub(heroC, c)); wopt = { aim, raise: -0.9 + 0.3 * Math.sin(tw * 3 + R) }; }
      const poped = CB.hatPopAge(id, t); const st = { id, cx: c.x, cy: c.y, sa: f.sa, sb: f.sb, ax: f.ax, rot: f.rot, eye: f.eye, bandage: 0, gy: f.gy, shadowGy: f.gy, weapons: rivalWeapon(id, c, R, tw, { aim: wopt.aim, raise: wopt.raise, rot: f.rot }), look: lookAt(c, heroC), hat: hs ? { kind: sp.hat, off: true } : { kind: sp.hat, rot: -6 }, blink: blinkAt(tw, R), dizzy: !!(cur && cur.slam && f.landed != null && f.landed < 0.9), slamLand: f.landed, trail: f.trail };
      if (poped != null && poped < 0.5) { const s = CB.spr(poped, 10, 34); st.sa *= 1 + 0.12 * s; st.sb *= 1 - 0.12 * s; } if (hs) hats.push(Object.assign({ kind: sp.hat }, hs)); ents.push(st); });
    ents.push(hero);
    const sh = e => { const R = CB.SPEC[e.id].R; const hH = Math.max(0, e.shadowGy - (e.cy + R * (e.sb || 1))); CB.drawShadow(ctx, e.cx, e.shadowGy, R * Math.sqrt(Math.max(0.7, e.sa || 1)), hH, 1); };
    ents.forEach(sh);
    ents.filter(e => e.trail).forEach(e => { if (e.id === 'ID') drawTrail(ctx, e, e.trail.x, e.trail.y, 360); else drawTrail(ctx, e, e.trail.x, e.trail.y, 420); });
    ents.sort((a, b) => a.shadowGy - b.shadowGy).forEach(e => drawEnt(ctx, e));
    hats.forEach(h => CB.drawHatWorld(ctx, h));
    drawFightFx(ctx, t, tw, hero, px);
  }
  function fightHero(t, tw) {
    const TL = CB.TL, F = CB.F, sp = CB.SPEC.ID, R = sp.R; const f = CB.heroFight(t); let cx = f.pos.x, cy = f.pos.y, sa = f.sa, sb = f.sb, ax = f.ax, rot = f.rot, eye = f.eye;
    F.hits.forEach(h => { if (h.kind === 'spin') { const tt = tw - (h.t - 0.2); if (tt >= 0 && tt < 0.9) rot += 2 * Math.PI * (h.final ? 3 : 2) * E.out3(clamp(tt / 0.9)); } });
    const glow = (t > TL.drop2 - 0.2 && t < TL.drop2 + 0.5) ? { c: '#ffb020', a: 0.5 } : null;
    let ref = null; for (const h of F.hits) { if (h.t + 0.4 > t && h.t - 0.5 < t) { ref = h; break; } }
    const feet = cy + R * sb; let shadowGy = feet; if (ref && ['upper', 'juggle', 'smash'].includes(ref.kind)) shadowGy = Math.max(feet, ref.defs[0].gy0 - 10);
    const atk = f.atk && f.atk.h && f.atk.ph !== 'ready' && f.atk.ph !== 'follow' ? f.atk : null; const weapons = heroWeapons(tw, { x: cx, y: cy }, R, atk, { w: 1, glow: glow ? 0.7 : 0.15 });
    const look = lookAt({ x: cx, y: cy }, ref ? ref.cp || ref.PH : { x: cx + 100, y: cy }); const tk = talk('ID', t); if (tk > 0) { sa *= 1 + 0.05 * tk; sb *= 1 - 0.05 * tk; }
    let trail = null; if (f.speed > 2200) trail = V.unit({ x: Math.cos(f.ax), y: Math.sin(f.ax) });
    return { id: 'ID', cx, cy, gy: shadowGy, shadowGy, sa, sb, ax, rot, eye, look, glow, hat: { kind: 'garuda', rot: -4, s: 0.7 }, weapons, blink: blinkAt(tw, 5), trail };
  }
  function drawFightFx(ctx, t, tw, hero, px) {
    const TL = CB.TL, F = CB.F; const col = CB.style.physics.smear_arc_opacity;
    F.hits.forEach((h, idx) => { const d = tw - h.t, dr = t - h.t; if (d < -0.12 || dr > 0.7) return; const cp = h.cp || hero;
      if (h.kind !== 'spin' && d > -0.12 && d < 0.26) { const R = CB.SPEC.ID.R, hc = h.PH, av = Vv.ang(h.v); const a1 = av + 0.25, a0 = av - 1.9; const p = d < 0 ? clamp(1 + d / 0.12) : 1; const fade = d > 0 ? 1 - clamp(d / 0.26) : 1; const reach = h.weapon === 'bambu' ? R * 2.9 : R * 2.35; const aa1 = lerp(a0 + 0.3, a1, E.out2(p)); const mid = { x: hc.x + Math.cos(av) * 10, y: hc.y + Math.sin(av) * 10 };
        if (h.weapon === 'bambu') { ctx.save(); ctx.globalAlpha = col * fade; ctx.fillStyle = '#fff'; ctx.translate(hc.x, hc.y); ctx.rotate(av); ctx.beginPath(); ctx.moveTo(R * 0.8, -16); ctx.lineTo(R * 3.0 * Math.max(0.3, p), 0); ctx.lineTo(R * 0.8, 16); ctx.closePath(); ctx.fill(); ctx.restore(); } else CB.smear(ctx, mid.x, mid.y, reach * 0.62, a0 + 0.25, aa1, R * 0.5, col * fade); }
      if (h.kind === 'spin' && d > -0.25 && d < 0.5) { const k = clamp((d + 0.25) / 0.75); const R = CB.SPEC.ID.R; ctx.save(); ctx.globalAlpha = col * (1 - k); ctx.strokeStyle = '#fff'; ctx.lineWidth = 34 * (1 - k * 0.5); ctx.beginPath(); ctx.arc(h.PH.x, h.PH.y, R * (1.9 + k * 0.8), -0.5 + k * 6, -0.5 + k * 6 + 3.6); ctx.stroke(); ctx.restore(); }
      if (h.kind === 'clash') { const dd = h.defs[0], Rr = CB.SPEC[dd.id].R, dir = Vv.ang(Vv.mul(h.v, -1)), P = dd.P; if (d > -0.1 && d < 0.24) { const p = d < 0 ? 1 + d / 0.1 : 1, fade = d > 0 ? 1 - d / 0.24 : 1; const al = col * fade; if (dd.id === 'NL') CB.smear(ctx, P.x, P.y, Rr * 2.1, dir - 1.5, lerp(dir - 1.4, dir + 0.3, E.out2(p)), Rr * 0.5, al); else if (dd.id === 'JP') CB.smear(ctx, P.x, P.y, Rr * 3.0, dir - 2.3, lerp(dir - 2.1, dir + 0.45, E.out2(p)), Rr * 0.55, al); else { ctx.save(); ctx.globalAlpha = al; ctx.fillStyle = '#fff'; ctx.translate(P.x, P.y); ctx.rotate(dir); ctx.beginPath(); ctx.moveTo(Rr * 0.7, -9); ctx.lineTo(Rr * (1.4 + 2.2 * E.out2(p)), 0); ctx.lineTo(Rr * 0.7, 9); ctx.closePath(); ctx.fill(); ctx.restore(); } } }
      if (dr >= -0.005 && dr < 0.24 && h.kind === 'spin') { const k = dr / 0.22; h.defs.forEach((dd, j) => { const q = V.lerp(dd.P, h.PH, 0.35); CB.burst(ctx, q.x, q.y - 20, 36, k, { seed: j * 5 + idx, rot: j, c1: '#fff6a8', n: 8 }); CB.sparks(ctx, q.x, q.y - 20, clamp(dr / 0.4), { seed: j, n: 7, r0: 22, r1: 70 }); }); }
      else if (dr >= -0.005 && dr < 0.24) { const k = dr / 0.22; const off = { x: cp.x, y: cp.y - 30 }; CB.burst(ctx, off.x, off.y, 40 + 22 * h.mag, k, { seed: idx * 3, rot: idx, c1: h.final ? '#ffffff' : '#fff6a8', n: 8 }); CB.sparks(ctx, off.x, off.y, clamp(dr / 0.4), { seed: idx, n: h.kind === 'clash' ? 10 : 7, r0: 22, r1: 80 }); } });
    F.cracks.filter(c => c.big).forEach(c => { const d = tw - c.t; if (d >= 0 && d < 0.4) CB.sparks(ctx, c.x, c.y - 30, d / 0.4, { seed: 77, n: 8, r0: 20, r1: 90 }); });
  }
  function drawStageFx(ctx, t, tw, hero) {
    const TL = CB.TL, B = CB.beats;
    ['NL', 'PT', 'JP', 'MY', 'SG'].forEach(id => { const e = TL.entry[id]; const d = tw - e.land; if (d >= 0 && d < 0.5) { const hm = CB.SPEC[id].home; CB.poof(ctx, hm.x, hm.gy, d / 0.5, id === 'SG' ? 0.6 : 1); } });
    [[TL.m2, 800, 1260, 6], [TL.s2, 300, 1260, 16]].forEach(([te, x, y, sd]) => { const d = t - te; if (d >= -0.01 && d < 0.4) { const k = d / 0.36; CB.burst(ctx, x, y, 60, k, { seed: sd, c1: '#ffffff', n: 8 }); CB.sparks(ctx, x, y, clamp(d / 0.4), { seed: sd, n: 8, r0: 30, r1: 90 }); } });
    { const d = tw - TL.s2 - 0.6; if (d >= 0 && d < 0.5) CB.drawLayer(ctx, { d: CB.star(0, 0, 70 * (1 - d / 0.5), 22 * (1 - d / 0.5), 4, 0), f: '#fff', lw: 5 }, CB.mat(70, 70, d * 3)); }
    TL.unlock.forEach((u, i) => { const d = tw - u; if (d >= 0 && d < 0.45) CB.sparks(ctx, hero.cx, hero.cy - (i === 1 ? 190 : 0), d / 0.45, { seed: 90 + i, n: 12, c: '#ffe27a', r0: 120, r1: 220 }); });
  }

  // ---------------- MERDEKA title card: the ONLY place with radial speedlines (drop_time .. next beat) ----------------
  function drawCard(ctx, t) {
    const TL = CB.TL, B = CB.beats; const d = t - TL.drop; const shake = Math.exp(-d * 8) * CB.style.physics.camera_shake_drop_px * 1.15;
    ctx.save(); ctx.translate(CB.noise1(Math.floor(d * 60) * 1.7) * shake, CB.noise1(Math.floor(d * 60) * 2.9 + 5) * shake);
    ctx.fillStyle = '#c4122b'; ctx.fillRect(-60, -60, 1200, 2040); const cx = 540, cy = 1010;
    CB.speedlines(ctx, cx, cy, t, { n: 70, r0: 240, r1: 2200, color: 'rgba(80,4,18,0.55)', w: 0.03, fps: 20, seed: 5 }); CB.speedlines(ctx, cx, cy, t + 0.03, { n: 44, r0: 340, r1: 2200, color: 'rgba(255,230,230,0.42)', w: 0.016, fps: 20, seed: 9 });
    const s = CB.spr(d, 7, 28), pulse = B.pulse(t, 9); const R = 300; const sa = 1 + 0.12 * s + 0.02 * pulse, sb = 1 - 0.12 * s - 0.02 * pulse;
    const c = { x: cx, y: cy }; const W = heroWeapons(t, c, R, null, { w: 1, glow: 0.9 }); CB.drawShadow(ctx, cx, cy + R * sb + 30, R, 0, 1);
    CB.drawBall(ctx, { country: 'ID', R, cx, cy: cy - 20, sa, sb, eye: 'angry', look: { x: 0, y: -0.2 }, hat: { kind: 'garuda', rot: -4, s: 0.7, glow: 0.8 }, weapons: W.map(w => Object.assign({}, w, { y: w.y - 20 })), maxAspect: 1.2, glow: { c: '#ffd36a', a: 0.7, r: 0.1 } });
    const k = E.outBack(clamp(d / 0.18)); ctx.save(); ctx.translate(540, 300); ctx.scale(k * (1 + 0.04 * pulse), k * (1 + 0.04 * pulse)); ctx.rotate(-0.03); CB.text(ctx, 'MERDEKA!', 0, 0, { size: 168, fill: '#ffffff', stroke: 22, strokeColor: '#111' }); ctx.restore();
    ctx.restore();
    if (d < 0.2) { ctx.fillStyle = `rgba(255,255,255,${0.95 * Math.pow(1 - d / 0.2, 1.5)})`; ctx.fillRect(0, 0, 1080, 1920); }
  }

  function heroCenter(t) { return CB.heroPoseHome(Math.min(t, CB.TL.drop)); }
  function darkness(t) { const TL = CB.TL; if (t < TL.powStart || t >= TL.drop) return 0; const k = [[TL.powStart, 0], [TL.buildStart, 0.5], [TL.drop - 0.5, 0.8], [TL.drop - 0.02, 0.88]]; for (let i = 0; i < k.length - 1; i++) if (t < k[i + 1][0]) return lerp(k[i][1], k[i + 1][1], E.io2((t - k[i][0]) / (k[i + 1][0] - k[i][0]))); return 0.88; }
  function drawEnt(ctx, e) { const p = ballPose(e.id, e); p.hat = e.hat; p.maxAspect = e.id === 'ID' ? 1.2 : 1.7; CB.drawBall(ctx, p); if (e.dizzy && e.slamLand != null && e.slamLand < 0.9) CB.dizzyStars(ctx, e.cx, e.cy - CB.SPEC[e.id].R * 1.15, e.slamLand, 70); }

  // ---- rivals in argue phase (hook -> power) ----
  function rivalArgue(id, t, tw, pow) {
    const sp = CB.SPEC[id], TL = CB.TL, B = CB.beats, home = sp.home, R = sp.R; const en = entry(id, t); if (!en) return null;
    let x = home.x, hop = 0, sa = 1, sb = 1, ax = 0, rot = 0; let st = {};
    if (!en.done) { x = en.x; hop = en.hop; sa = en.sa; sb = en.sb; }
    else { const i = idle(tw, 10); hop = i.h; sa = i.sa; sb = i.sb; const ls = landSquash(en.age); if (en.age < 0.6) { sa = ls.sa; sb = ls.sb; hop = 0; } }
    // talk
    const tk = talk(id, t); sa *= 1 + 0.06 * tk; sb *= 1 - 0.06 * tk; hop += tk * 8;
    // mine! lunges
    const mine = { PT: 'r6', NL: 'r7', JP: 'r8' }[id]; const ml = CB.lines.find(l => l.id === mine); let lunge = 0; if (ml) { const u = (tw - ml.t) / 0.55; if (u > 0 && u < 1) lunge = Math.sin(Math.PI * Math.pow(u, 0.7)); }
    const hc = CB.homeC('ID'); const toward = Vv.unit(Vv.sub({ x: hc.x, y: hc.y }, { x: home.x, y: home.gy - R })); x += toward.x * 120 * lunge; hop -= toward.y * 60 * lunge; if (lunge > 0) { sa *= 1 + 0.12 * lunge; sb *= 1 - 0.1 * lunge; }
    // pow window shaking in awe
    let eye = id === 'NL' ? 'smug' : id === 'PT' ? 'angry' : 'determined'; if (lunge > 0.05) eye = 'angry'; const sp1 = speaking(id, t); if (sp1 && id === 'NL') eye = 'smug';
    let jit = 0; if (t >= TL.buildStart) { const s = sstep(TL.buildStart, TL.drop, t); jit = s * 5 * CB.noise1(Math.floor(tw * 40) + R); eye = t > TL.buildStart + 0.3 ? 'shocked' : eye; sa *= 1 - 0.03 * s; }
    else if (t >= TL.powStart + 0.4) { eye = 'shocked'; }
    if (t >= TL.powStart) { const s2 = sstep(TL.powStart, TL.powStart + 0.4, t); } const gy = home.gy; const cx = x + jit, cy = gy - R * sb - hop;
    const hero = heroCenter(t); const aim = Vv.ang(Vv.sub(hero, { x: cx, y: cy }));
    const wa = en.done ? { aim: aim, raise: -0.9 + 0.35 * Math.sin(tw * 3 + R) + (lunge > 0 ? 0.9 * lunge : 0) } : null; const wp = rivalWeapon(id, { x: cx, y: cy }, R, tw, wa);
    return { id, cx, cy, gy, sa, sb, ax, rot, eye, look: lookAt({ x: cx, y: cy }, hero), weapons: wp, hat: { kind: sp.hat, rot: -6 + (id === 'PT' ? 4 : 0) }, blink: blinkAt(tw, R), poof: !en.done && en.top, shadowGy: gy };
  }
  function afterRival_unused(st, id, t, tw) {
    const TL = CB.TL, R = CB.SPEC[id].R, B = CB.beats; const ln = { NL: 'a1', PT: 'a2', JP: 'a3' }[id]; const l = CB.lines.find(x => x.id === ln); const tk = talk(id, t);
    const sob = Math.sin(tw * 9 + R) * 0.04; st.rot = (st.rot || 0) + sob; st.sa *= 1 + 0.07 * tk; st.sb *= 1 - 0.07 * tk; if (l && tw >= l.t - 0.1 && tw <= l.t + l.dur + 0.3) { const u = (tw - l.t) / (l.dur + 0.3); st.rot += 0.18 * Math.sin(Math.PI * clamp(u)); st.cy += 8 * Math.sin(Math.PI * clamp(u)); }
    const landed = st.slamLand; return st; }

  function guest(id, t, tw, hero) {
    const TL = CB.TL, B = CB.beats, sp = CB.SPEC[id], R = sp.R, home = sp.home; const en = entry(id, t); if (!en) return null; let x = home.x, hop = 0, sa = 1, sb = 1, ax = 0, rot = 0, eye = 'neutral', alpha = 1; let st = {};
    const ln = id === 'MY' ? CB.lines.find(l => l.id === 'm1') : CB.lines.find(l => l.id === 's1'); const ex = id === 'MY' ? TL.m2 : TL.s2;
    if (!en.done) { x = en.x; hop = en.hop; sa = en.sa; sb = en.sb; } else { const i = idle(tw, id === 'SG' ? 22 : 12); hop = i.h; sa = i.sa; sb = i.sb; if (en.age < 0.6) { const ls = landSquash(en.age); sa = ls.sa; sb = ls.sb; hop = 0; } }
    const tk = talk(id, t); sa *= 1 + 0.07 * tk; sb *= 1 - 0.07 * tk; hop += tk * 8;
    eye = id === 'MY' ? 'happy' : 'neutral'; let cx = x, cy = home.gy - R * sb - hop; let hidden = false; let air = false;
    // exit: blasted by Indonesia's NO on the beat
    let trail = null;
    if (tw >= ex) { const u = Math.max(0, tw - ex - (CB.F.hs0 || 0)); const dirx = id === 'MY' ? 1 : -1;
      const posAt = (uu) => { const q = E.in2(Math.min(1, uu / 0.9)); return { x: x + dirx * 2400 * q * (id === 'MY' ? 1 : 0.5), y: home.gy - R - (id === 'SG' ? 1500 * q : 380 * Math.sin(Math.min(1, uu / 0.9) * Math.PI * 0.5)) }; };
      if (tw < ex + CB.F.hs0) { cx = x; cy = home.gy - R * 0.7; sa = 0.62; sb = 1.36 * 0.9; ax = id === 'MY' ? 0 : -0.5; eye = 'squint'; }
      else { const p = posAt(u), p0 = posAt(Math.max(0, u - 0.04)); cx = p.x; cy = p.y; rot = u * dirx * 14; ax = Math.atan2(p.y - p0.y, p.x - p0.x); sa = 1.18; sb = 0.88; eye = 'squint'; air = true; trail = { dx: p.x - p0.x, dy: p.y - p0.y }; if (u > 1.3) hidden = true; }
      air = true; }
    const hc = hero; const lk = lookAt({ x: cx, y: cy }, { x: 540, y: 1230 }); if (id === 'MY' && tw < ex && en.done) { lk.x = -0.2; lk.y = 0.7; eye = tw > (ln ? ln.t - 0.2 : 0) ? 'sad' : 'happy'; if (tw >= (ln ? ln.t : 0) + (ln ? ln.dur : 0) + 0.1) eye = 'neutral'; }
    if (id === 'MY' && tw < ex && tw >= CB.lines.find(l => l.id === 'm1').t - 0.1) eye = 'happy';
    if (id === 'SG' && tw < ex && en.done) { const s1 = CB.lines.find(l => l.id === 's1'); eye = tw < s1.t + s1.dur + 0.05 ? 'neutral' : 'sad'; if (eye === 'sad') st.tears = true; }
    return { id, cx, cy, gy: home.gy + 40, sa, sb, ax, rot, eye, look: lk, hidden, front: true, trail, tears: st.tears, tearPhase: tw * 1.6, blink: blinkAt(tw, R + 3), shadowGy: air ? home.gy : home.gy, alpha: 1 };
  }

  function heroState(t, tw, heroC, hats, fxs) {
    const TL = CB.TL, B = CB.beats, F = CB.F, sp = CB.SPEC.ID, R = sp.R, home = sp.home; let st; const L = id => CB.lines.find(l => l.id === id);
    let cx, cy, sa = 1, sb = 1, ax = 0, rot = 0, eye = 'neutral', gy = home.gy, shadowGy = home.gy, hop = 0; let look = { x: 0, y: 0 }; let glow = null; let hat = null; let weapons = []; let tk = talk('ID', t);
    if (t < TL.hookEnd) { // happy hopping between props
      const i = B.idx(tw); const seq = [540, 395, 540, 685, 540, 395, 540, 685, 540, 395, 540, 685, 540, 395]; let x = 540; let hh = 0; sa = 1; sb = 1;
      if (i >= 0) { const a = B.at(i), b = B.at(i + 1), u = clamp((tw - a) / (b - a)); const x0 = seq[i % seq.length], x1 = seq[(i + 1) % seq.length]; x = lerp(x0, x1, E.io2(u)); hh = 120 * 4 * u * (1 - u); const s = CB.spr(tw - a, 10, 32) * 0.22; sa = 1 + s; sb = 1 - s; if (u > 0.92 || u < 0.0) { } }
      cx = x; cy = gy - R * sb - hh; hop = hh; eye = 'happy'; if (tw < B.at(0)) { eye = 'neutral'; } look = { x: (x - 540) / 300, y: 0.4 };
    } else if (t < TL.powStart) { const i = idle(tw, 16); hop = i.h; sa = i.sa; sb = i.sb; cx = home.x; cy = gy - R * sb - hop; eye = 'neutral';
      const nl = CB.TL.entry.NL.land, ent = tw >= nl; eye = !ent ? 'happy' : 'neutral'; const act = CB.activeLine(t); if (act && ['NL', 'PT', 'JP'].includes(act.spk)) { eye = (t - act.t) < 1.0 ? 'shocked' : 'determined'; look = lookAt({ x: cx, y: cy }, CB.homeC(act.spk)); } if (act && act.spk === 'ID') eye = 'angry'; if (t > L('r5').t) eye = 'determined';
      if (tk > 0) { sa *= 1 + 0.07 * tk; sb *= 1 - 0.07 * tk; } if (t > L('r6').t) { eye = 'angry'; } }
    else if (t < TL.drop) { // power-up
      const lift = 130 * E.io2(sstep(TL.powStart + 1.0, TL.drop - 0.1, t)); const bob = Math.sin(tw * 4) * 6 * sstep(TL.powStart + 1, TL.powStart + 2, t); const c = CB.homeC('ID'); cx = c.x + (t >= TL.buildStart ? CB.noise1(Math.floor(tw * 50)) * 3 * sstep(TL.buildStart, TL.drop, t) : 0); cy = c.y - lift + bob; hop = lift; shadowGy = home.gy;
      const g = sstep(TL.powStart, TL.buildStart, t) * 0.5 + 0.5 * sstep(TL.buildStart, TL.drop, t); glow = { c: '#ffb020', a: g, r: 0.3 * g }; eye = t < TL.buildStart ? 'determined' : (Math.floor((tw - TL.buildStart) / (B.period / 2)) % 2 ? 'squint' : 'angry'); sa = 1 + 0.03 * B.pulse(tw, 10); sb = 1 - 0.03 * B.pulse(tw, 10);
      // absorption pops
      [B.nth(TL.drop, -7), B.nth(TL.drop, -6), B.nth(TL.drop, -5)].forEach(ta => { const d = tw - (ta + 0.5); if (d >= 0 && d < 0.5) { const s = CB.spr(d, 9, 34); sa *= 1 + 0.12 * s; sb *= 1 - 0.12 * s; } });
      // unlocks: headgear (unlock[1]) and weapons (unlock[2])
      const uh = TL.unlock[1], uw = TL.unlock[2]; if (t >= uh) { const u = clamp((t - uh) / 0.35); hat = { kind: 'garuda', rot: -4, y: -180 * (1 - E.outBack(u)) * (u < 1 ? 1 : 0), s: 0.7 * lerp(0.6, 1, E.outBack(u)), glow: 0.8 }; if (u < 0.01) hat = null; }
      const wApp = t >= uw ? clamp((t - uw) / 0.4) : 0; weapons = heroWeapons(tw, { x: cx, y: cy }, R, null, { w: wApp, glow: 0.9 }); look = { x: 0, y: -0.2 };
    } else { // aftermath
      const hc0 = CB.homeC('ID'); cx = hc0.x; cy = hc0.y; const i = idle(tw, 12); cy -= i.h; sa = i.sa; sb = i.sb; hat = { kind: 'garuda', rot: -4, s: 0.7 }; eye = 'smug'; look = { x: 0.4, y: 0.3 };
      const m1 = L('m1'), m2 = TL.m2, s1 = L('s1'), s2 = TL.s2; if (t >= m1.t - 0.1 && t < m2) eye = 'determined'; if (t >= TL.m2 - 0.9 && t < TL.m2) eye = 'angry';
      // NO! lunge
      const hsd = F.hs0; const lung = (te, dirx) => { const d = tw - te; if (d > -0.14 && d < 0) { const u = clamp((d + 0.14) / 0.14); cx += dirx * 150 * E.in3(u); sa *= 1 + 0.3 * u; sb *= 1 - 0.15 * u; eye = 'angry'; } else if (d >= 0 && d < hsd) { cx += dirx * 150; sa *= 1.15; sb *= 0.95; eye = 'angry'; } else if (d >= hsd && d < 0.9) { const u = (d - hsd); cx += dirx * 150 * Math.exp(-u * 6); const s = CB.spr(u, 8, 30); sa *= 1 + 0.2 * s; sb *= 1 - 0.2 * s; eye = u < 0.6 ? 'angry' : eye; } };
      lung(TL.m2, 1); lung(TL.s2, -1); weapons = []; if (tk > 0) { sa *= 1 + 0.06 * tk; sb *= 1 - 0.06 * tk; }
      if (tw >= TL.m2 - 0.14 && tw < TL.m2 + 0.5) look = { x: 0.8, y: 0 }; if (tw >= TL.s2 - 0.14 && tw < TL.s2 + 0.5) look = { x: -0.8, y: 0 };
      shadowGy = home.gy; gy = home.gy;
    }
    // hero talk squash in fight / fallback
    if (t < TL.hookEnd) { sa *= 1 + 0.05 * tk; sb *= 1 - 0.05 * tk; }
    return { id: 'ID', cx, cy, gy: Math.max(gy, cy + R), shadowGy, sa, sb, ax, rot, eye, look, glow, hat, weapons, blink: blinkAt(tw, 5), hopH: hop };
  }

  // ---------------- screen-space overlays ----------------
  function drawScreen(ctx, t, tw, cam) {
    const TL = CB.TL, F = CB.F, B = CB.beats;
    if (t < TL.hookCardOut + 0.5) { const inT = E.outBack(clamp(t / 0.4)); const outU = clamp((t - TL.hookCardOut) / 0.35); const y = lerp(-420, 170, inT) - 600 * E.inBack(outU); const sc = 1 + 0.025 * B.pulse(tw, 9); if (y > -400) { ctx.save(); ctx.translate(60 + 480, y + 165); ctx.scale(sc, sc); ctx.translate(-480, -165); CB.drawComment(ctx, 0, 0, { liked: t > CB.lines.find(l => l.id === 'h1').t + 1.3 }); ctx.restore(); } }
    if (t < 0.18) { ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - t / 0.18)})`; ctx.fillRect(0, 0, 1080, 1920); }
    if (t >= TL.powStart && t < TL.drop) CB.vignette(ctx, 0.65 * sstep(TL.powStart, TL.buildStart, t), '0,0,0', 0.4);
    // whip-pan streaks when the camera travels between islands
    if (t >= TL.cardEnd && t < TL.worldEnd && cam) { const c0 = CB.fightCam(Math.max(TL.cardEnd, t - 1 / 60)); const dx = (cam.fx - c0.fx) * cam.z, dy = (cam.fy - c0.fy) * cam.z; const sp = Math.hypot(dx, dy) * 60;
      if (sp > 2600) { const a = Math.min(0.55, (sp - 2600) / 7000), ang = Math.atan2(dy, dx); ctx.save(); ctx.translate(540, 960); ctx.rotate(ang); ctx.lineCap = 'round'; for (let i = 0; i < 16; i++) { const yy = (CB.hash(i * 3.3 + Math.floor(t * 60)) - 0.5) * 2200, len = 500 + CB.hash(i + 7) * 900, xx = (CB.hash(i * 5.1) - 0.5) * 1800; ctx.strokeStyle = `rgba(255,255,255,${a * (0.5 + 0.5 * CB.hash(i + 2))})`; ctx.lineWidth = 3 + CB.hash(i + 4) * 7; ctx.beginPath(); ctx.moveTo(xx - len / 2, yy); ctx.lineTo(xx + len / 2, yy); ctx.stroke(); } ctx.restore(); } }
    let fl = 0; if (t >= TL.drop2 && t < TL.drop2 + 0.3) fl = Math.max(fl, 0.5 * (1 - (t - TL.drop2) / 0.3));
    const fin = F.finalT; if (t >= fin) { const a = sstep(fin, fin + 0.22, tw) * (1 - sstep(fin + 0.55, fin + 1.3, tw)); fl = Math.max(fl, a); }
    TL.unlock.forEach(u => { const d = tw - u; if (d >= 0 && d < 0.18) fl = Math.max(fl, 0.5 * (1 - d / 0.18)); });
    if (fl > 0) { ctx.fillStyle = `rgba(255,255,255,${clamp(fl)})`; ctx.fillRect(0, 0, 1080, 1920); }
    CB.drawSubs(ctx, t);
  }

  // ---------------- OUTRO: monochrome split screen ----------------
  function drawOutro(ctx, t) {
    const TL = CB.TL, B = CB.beats; const fin = TL.finalBeat; const cut = t - TL.outro; const tt = Math.min(t, fin + 0.5);
    const since = t >= fin ? t - fin : B.since(t); const hold = t >= fin; // final strong beat: pop, then a clean held pose
    const spring = CB.spr(since, 12, 30); const pop = hold ? 1 + 0.10 * Math.exp(-since * 14) : 1 + 0.05 * B.pulse(t, 9);
    const hop = hold ? 0 : 34 * Math.sin(Math.PI * B.phase(t)); const hop2 = hold ? 0 : 34 * Math.sin(Math.PI * B.phase(t + B.period / 2));
    const sq = 0.12 * spring; const R = 185; const FIL = 'grayscale(1) brightness(1.6) contrast(1.15)';
    const panel = (x0, bg, dot, fn) => { ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, 536, 1920); ctx.clip(); ctx.fillStyle = bg; ctx.fillRect(x0, 0, 536, 1920); ctx.fillStyle = dot; for (let y = 24; y < 1920; y += 60) for (let x = x0 + ((y / 60) % 2) * 30 + 10; x < x0 + 540; x += 60) { ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); } fn(); ctx.restore(); };
    const label = (str, cx, cy, size, delay) => { const k = E.outBack(clamp((t - TL.outro - delay) / 0.25)); const w = CB.measure(ctx, str, size); const sx = Math.min(1, (size > 120 ? 430 : 440) / w); ctx.save(); ctx.translate(cx, cy); ctx.scale(k * pop * sx, k * pop); CB.text(ctx, str, 0, 0, { size, fill: '#ffffff', stroke: 18, strokeColor: '#000' }); ctx.restore(); };
    panel(0, '#0b0b0b', 'rgba(255,255,255,0.10)', () => {
      CB.drawShadow(ctx, 268, 1130, R, hop, 1);
      ctx.save(); ctx.filter = FIL; CB.drawBall(ctx, { country: 'ID', R, cx: 268, cy: 1130 - R * (1 - sq) - hop, sa: 1 + sq, sb: 1 - sq, eye: hold ? 'squint' : 'happy', hat: { kind: 'garuda', rot: -4, s: 0.7 }, maxAspect: 1.2 }); ctx.restore();
      label('SUBSCRIBE', 268, 1500, 96, 0.1);
    });
    panel(544, '#f2f2f2', 'rgba(0,0,0,0.10)', () => {
      CB.drawShadow(ctx, 812, 1130, R, hop2, 1);
      ctx.save(); ctx.filter = FIL; CB.drawBall(ctx, { country: 'MY', R, cx: 812, cy: 1130 - R * (1 - sq) - hop2, sa: 1 + sq, sb: 1 - sq, eye: hold ? 'squint' : 'happy', maxAspect: 1.2 }); ctx.restore();
      label('LIKE', 812, 1440, 150, 0.2);
      const th = E.outBack(clamp((t - TL.outro - 0.3) / 0.3)) * pop; ctx.save(); ctx.translate(812, 1690); ctx.scale(th * 2.6, th * 2.6); ctx.rotate(-0.12 + (hold ? 0.1 * Math.exp(-since * 10) : 0)); ctx.translate(-55, -50); CB.drawLayer(ctx, { d: CB.THUMB, f: '#ffffff' }, new DOMMatrix()); ctx.restore();
    });
    ctx.fillStyle = '#8a8a8a'; ctx.fillRect(540 - CB.style.outro_split_screen.divider_px / 2, 0, CB.style.outro_split_screen.divider_px, 1920);
    if (cut < 0.12) { ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - cut / 0.12)})`; ctx.fillRect(0, 0, 1080, 1920); }
  }
})();
