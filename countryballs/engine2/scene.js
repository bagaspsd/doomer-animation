/* engine2/scene.js : integrator.  ONE 10-second proof-of-concept slice of the Indonesia episode (6 core beats) over the REAL SE-Asia map.
   Everything is a pure function of slice time t (seconds).  t = 0 is beat index 0 of config/beats.json; every event time is k * beat_period
   (beat_period 0.4617 s, 129.95 BPM).  The slice is 21.65 beats = 10.0 s.   API: CB2.scene.renderAt(t) draws into the 1080x1920 canvas.
   Layout rule: the 1:1 reference square lives in the middle of the portrait frame (y 420..1500) so every pair crop is a 1:1 square; extra map above/below.  */
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});
  const C = () => CB2.core, M = () => CB2.motion, FX = () => CB2.fx, UI = () => CB2.ui, BALL = () => CB2.ball, MAP = () => CB2.map;
  const W = 1080, H = 1920, SQ = 420;            // SQ = top of the reference square inside the portrait canvas
  const K = W / 576;                              // reference px -> our px
  const P = 0.4617, bt = (k) => Math.round(k * P * 30) / 30, DUR = 10.0;   // event times sit on the 30 fps grid (nearest frame to the beat)
  const fr = (t, k) => C().fidx(t, bt(k));       // frames since beat k  (k may be fractional)
  const frT = (t, t0) => C().fidx(t, t0);
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, k) => a + (b - a) * k;
  const eOut = (x) => 1 - Math.pow(1 - cl(x, 0, 1), 3), eIn = (x) => Math.pow(cl(x, 0, 1), 2), eIO = (x) => M().ease.cubicInOut(x);

  /* ------------------------------------------------------------------ layout (world px; ball d = 262 = 24.3 % of W at z = 1) */
  const D = 262, G = 1210, HX = 790, RD = 236;   // RD = rival ball diameter (0.9 hero)
  const NLX = HX + 410, NLY = G - 60, PTX = HX - 410, PTY = G - 80, JPX = HX + 40, JPY = G - 270;   // rivals triangle (left / top / right) around the hero
  const E = { CARD_OUT: 3.2, NL: 3, ZOOM: 4.6, PT: 5, JP: 7, LEAP: 8.5, HIT: 9, REC2: 10, REC3: 11, DARK: 10, SNAP: 12, HAT: 12.5, CARD0: 13, CARD1: 15.5, STEP: 16, IMPACT: 17, AFTER: 19.5 };
  const HOOK_CAM = { cx: 930, cy: 1060, z: 1.2 }, B_CAM = { cx: 790, cy: 1050, z: 0.95 };
  const IMP = { hx: 800, nx: 1050, cx: 925 };                       // impact positions: blades cross at mid gap, crack on the land under it
  const AFT = { z: 1.0, cx: 1120, cy: 1100, hx: 770 };

  /* ------------------------------------------------------------------ camera timeline */
  let _cam = null;
  function camera() {
    if (_cam) return _cam;
    const c = CB2.cam.make(Object.assign({}, HOOK_CAM));
    c.hold(0, HOOK_CAM);
    c.move(bt(E.ZOOM), 13 / 30, B_CAM, { sharp: 1.9 });                    // one smooth bell zoom-out (mal109-118: 5-13 frames)
    c.punch(bt(E.HIT), { zoom: 0.07, v: [-10, -22], decay: 0.7, frames: 10 });
    c.shake(bt(E.HIT), { amp: 7, dur: 0.25, decay: 0.78, seed: 3 });
    c.hold(bt(E.CARD1), { cx: 1060, cy: 1100, z: 1.0 });                  // hard cut out of the card onto the clash framing
    c.move(bt(E.STEP), 0.36, { cx: 970, cy: 1100, z: 1.1 }, { sharp: 1.6 });
    const ti = bt(E.IMPACT);
    c.punch(ti, { zoom: 0.08, v: [14, -16], decay: 0.72, frames: 9 });
    c.whip(ti + 1 / 30, { dir: [1, 0.06], peak: 56, decay: 0.8, frames: 12, zoomOut: 0.04 });
    c.hold(bt(E.AFTER), { cx: AFT.cx, cy: AFT.cy, z: AFT.z });
    c.sort(); return (_cam = c);
  }

  /* ------------------------------------------------------------------ common ball skeleton */
  const ball = (flag, x, extra) => Object.assign({ flag, d: D, x, y: G, lift: 0, sx: 1, sy: 1, axis: 0, rot: 0, eyes: { kind: 'neutral' }, hat: null, weapon: null }, extra || {});
  const idle = (t, b, amp) => { const s = M().sq.idle(t, 0, P, amp || 0.045); b.sx *= s.sx; b.sy *= s.sy; b.lift += s.dy * D; };
  const blurOf = (vx, vy, cap = 300) => { const m = Math.hypot(vx, vy); if (m < 8) return null; const k = Math.min(1, cap / m); return { x: vx * k, y: vy * k }; };
  const wp = (kind, side, angle, extra) => Object.assign({ kind, side, angle }, extra || {});
  const HEROC = { x: HX, y: G - D / 2 };
  /** blade angle so the blade of a ball at (x,y,lift) with its hand on `side` points at the hero centre */
  const aim = (b, side, to) => { const kx = b.x + side * 0.56 * b.d, ky = b.y - b.lift - b.d / 2 + 0.08 * b.d; return Math.atan2(to.y - ky, to.x - kx); };

  /* hero --------------------------------------------------------------- */
  function hero(t) {
    const b = ball('ID', HX);
    if (t >= bt(E.AFTER)) { b.x = AFT.hx; b.eyes = { kind: 'bored' }; idle(t, b, 0.025); return b; }
    if (t >= bt(E.CARD1)) return clashHero(t, b);
    if (t < bt(E.HIT)) {
      idle(t, b);
      b.eyes = t < bt(E.NL) ? { kind: 'dome', look: 0.5, y: 0.05, scale: 1.07 } : t < bt(E.NL + 1.5) ? { kind: 'shock' } : t < bt(E.PT + 1) ? { kind: 'neutral' } : t < bt(E.LEAP) ? { kind: 'angry' } : { kind: 'shock' };
      return b;
    }
    const f = fr(t, E.HIT);
    if (t < bt(E.SNAP)) {                                                   // knocked flat by the convergence hit, lying on its side
      b.flash = f === 0 ? 1 : 0;
      const sq = M().sq.pancake(f - 1); if (f >= 1) { b.sx = sq.sx; b.sy = sq.sy; }
      b.rot = f >= 1 ? Math.PI / 2 : 0;
      const lie = { fixed: true, pairRot: f >= 1 ? Math.PI / 2 : 0, shapeRot: 0, ox: -0.2 };
      b.eyes = Object.assign(t < bt(10.4) ? { kind: 'vscar' } : t < bt(11) ? { kind: 'lens', open: cl((t - bt(10.4)) / (bt(11) - bt(10.4)), 0.3, 1) } : t < bt(11.5) ? { kind: 'halflid', open: 0.6 } : { kind: 'angry', brow: 1 }, lie);
      return b;
    }
    const fs = fr(t, E.SNAP);                                               // snap upright with a hop
    b.eyes = { kind: 'angry', brow: 1 };
    if (fs < 7) { b.lift = 70 * Math.sin(Math.PI * fs / 7); b.sy = 1.12; b.sx = 0.94; }
    else { const s = M().sq.landing(fs - 7); b.sx = s.sx; b.sy = s.sy; }
    const fh = fr(t, E.HAT);
    if (fh >= 0) {
      b.hat = 'garuda'; b.hatScale = 0.8; const n = 7, dy = fh < n ? -760 * (1 - Math.pow(fh / n, 2)) : 0;
      b.hatOff = { dx: 0, dy: dy + (fh >= n && fh < n + 3 ? -10 * Math.sin(Math.PI * (fh - n + 1) / 4) : 0), rot: 0 };
      if (fh >= n) { const s = M().sq.landing(fh - n); b.sx *= 1 + (s.sx - 1) * 0.5; b.sy *= 1 + (s.sy - 1) * 0.5; }
    }
    if (t >= bt(E.HAT) + 3 / 30) { b.weapon = wp('keris', 1, -1.15); b.weapon2 = wp('bambu', -1, -2.0); }
    return b;
  }

  function clashHero(t, b) {
    const ti = bt(E.IMPACT), tS = bt(E.STEP), f = frT(t, ti);
    b.eyes = { kind: 'angry', brow: 1 }; b.hat = 'garuda'; b.hatScale = 0.8; b.weapon2 = wp('bambu', -1, -2.05);
    let x = HX, ang = -0.4;
    if (t < tS) { x = HX; }
    else if (t < ti - 6 / 30) {                                              // anticipation: crouch + step back, blade cocked behind
      const k = cl(frT(t, tS) / 4, 0, 1); x = HX - 100 * eOut(k); const sq = M().ss(1 + 0.14 * (frT(t, tS) < 3 ? 1 : 0.6)); b.sx = sq.sx; b.sy = sq.sy; ang = -0.4 + 0.5 * eOut(k);
    } else if (f < 0) {                                                      // dash with stretch (6 frames, cubic in), blade swings up and across
      x = lerp(HX - 100, IMP.hx, eIn((f + 7) / 7)); b.sx = 1.2; b.sy = 0.88; b.blur = blurOf((IMP.hx - HX + 100) * 0.22, 0, 200);
      ang = lerp(0.1, -2.2, eIn((f + 7) / 7));
    } else {                                                                 // impact recoil + settle
      x = IMP.hx - 22 * (1 - Math.pow(0.7, Math.min(f, 8))); ang = -2.2 - 0.1 * Math.min(1, f / 5); const s = M().punchScale(f, 0.07); b.sx = s; b.sy = s;
    }
    b.x = x; b.weapon = wp('keris', 1, ang);
    return b;
  }

  /* NL in the clash ---------------------------------------------------- */
  function nlClash(t) {
    const ti = bt(E.IMPACT), tS = bt(E.STEP), f = frT(t, ti), X0 = NLX + 160;
    const o = { x: X0, y: NLY, lift: 0, sx: 1, sy: 1, eyes: { kind: 'angry' }, flash: 0, ang: -2.5 };
    if (f < 0) {
      if (t < tS) return o;
      const k = cl((t - tS) / (ti - tS), 0, 1), e = eIO(k);                  // charges in over ~14 frames with stretch
      o.x = lerp(X0, IMP.nx, e); const sp = e - eIO(Math.max(0, k - 0.07));
      if (k > 0.2 && k < 0.97) { o.sx = 1.14; o.sy = 0.9; o.blur = blurOf(sp * (X0 - IMP.nx) * 1.2, 0, 160); }
      o.ang = lerp(-2.5, -1.0, eIO(cl((k - 0.5) / 0.5, 0, 1))); o.y = G;
      return o;
    }
    o.y = G; o.flash = f === 0 ? 0.55 : 0; const kb = f < 10 ? eOut(f / 9) : 1, dist = 560; o.x = IMP.nx + dist * kb;
    o.lift = f < 10 ? 120 * Math.sin(Math.PI * cl(f / 10, 0, 1)) : 0;
    o.eyes = f < 20 ? { kind: 'shock' } : { kind: 'dome' };
    const sq = M().sq.knockback(f - 1); if (f >= 1) { o.sx = sq.sx; o.sy = sq.sy; }
    if (f >= 10) { const s = M().sq.landing(f - 10); o.sx = s.sx; o.sy = s.sy; }
    if (f >= 1 && f < 10) o.blur = blurOf((eOut((f + 1) / 9) - eOut(f / 9)) * dist * 1.1 + 0.001, 0, 300);
    o.ang = lerp(-1.0, -1.4, cl(f / 3, 0, 1));
    o.pop = M().hatPop(t, ti, { vx: 150, vy: 1050, g: 2700, spin: 150, landDy: 170, e: 0.3 });
    return o;
  }

  /* NL ------------------------------------------------------------------ */
  function nl(t) {
    const b = ball('NL', NLX, { hat: 'dutch', y: NLY, d: RD, hatScale: 0.85 });
    if (t < bt(E.NL)) return null;
    if (t >= bt(E.AFTER)) return afterRival(b, 1, t);
    if (t >= bt(E.CARD1)) {
      const o = nlClash(t); b.x = o.x; b.y = o.y; b.lift = o.lift; b.sx = o.sx; b.sy = o.sy; b.flash = o.flash; b.eyes = o.eyes; if (o.blur) b.blur = o.blur;
      b.weapon = wp('cutlass', -1, o.ang);
      if (o.pop) b.hatOff = { dx: o.pop.hatOff.dx - (o.x - IMP.nx), dy: o.pop.hatOff.dy + o.lift, rot: o.pop.hatOff.rot };
      return b;
    }
    const f = fr(t, E.NL);
    if (f < 8) {                                                             // falls from above as a blurred streak
      const p = f / 8; b.lift = 1050 * (1 - p * p); b.blur = blurOf(0, 1050 * (2 * p + 1 / 8) / 8 * 0.9, 320);
      const s = M().sq.dropIn(Math.min(6, f)); b.sx = s.sx; b.sy = s.sy;
    } else {
      const s = M().sq.landing(f - 8); b.sx = s.sx; b.sy = s.sy;
      if (f >= 14) idle(t, b, 0.03);
    }
    b.eyes = { kind: 'angry' };
    const fj = fr(t, E.JP + 10 / 30 / P);                                     // JP landing bumps NL slightly
    if (fj >= 0 && fj < 8) { const s = M().punchScale(fj, 0.04); b.sx *= s; b.sy *= s; }
    const k8 = fr(t, E.LEAP);
    b.weapon = wp('cutlass', -1, t < bt(E.LEAP) ? -2.1 : lerp(-2.1, 0, 0));
    if (t >= bt(E.LEAP)) { const k = cl(k8 / 8, 0, 1); b.x = NLX - 50 * eIO(k); b.eyes = { kind: 'angry', brow: t >= bt(E.HIT) ? 1 : 0 }; b.sx = lerp(b.sx, 1.0, 1); b.weapon = wp('cutlass', -1, lerp(-2.1, aim(b, -1, HEROC), eIn(k))); }
    if (t >= bt(E.HIT) + 6 / 30 && t < bt(E.SNAP)) b.eyes = { kind: 'bored', tilt: 10, open: 0.45 };
    if (t >= bt(E.SNAP)) {                                                   // blown away by the snap
      const fs = fr(t, E.SNAP), k = cl(fs / 9, 0, 1); b.x = NLX - 50 + 200 * eOut(k); b.lift = 90 * Math.sin(Math.PI * k);
      const s = fs < 9 ? M().sq.knockback(fs) : M().sq.landing(fs - 9); b.sx = s.sx; b.sy = s.sy; b.eyes = { kind: 'shock' };
      if (fs < 9) b.blur = blurOf(200 * (eOut((fs + 1) / 9) - eOut(fs / 9)) + 1, 0, 200);
      b.weapon = wp('cutlass', -1, -2.3);
    }
    return b;
  }

  /* PT ------------------------------------------------------------------ */
  function pt(t) {
    const b = ball('PT', PTX, { hat: 'morion', hatScale: 0.72, y: PTY, d: RD });
    if (t >= bt(E.AFTER)) return afterRival(b, 2, t);
    if (t < bt(E.PT) || t >= bt(E.CARD0)) return null;
    const f = fr(t, E.PT);
    if (f < 12) {                                                            // slides in from the left
      b.x = lerp(PTX - 760, PTX, eOut(f / 11)); const s = M().sq.slideIn(f); b.sx = s.sx; b.sy = s.sy;
      if (f < 10) b.blur = blurOf((eOut((f + 1) / 11) - eOut(f / 11)) * 760 * 1.2, 0, 330);
    } else idle(t, b, 0.03);
    b.eyes = { kind: 'angry' }; b.weapon = wp('rapier', 1, -1.35);
    if (t >= bt(E.LEAP)) { const k = cl(fr(t, E.LEAP) / 8, 0, 1); b.x = PTX + 50 * eIO(k); b.sx = 1; b.sy = 1; b.lift = 0; b.weapon = wp('rapier', 1, lerp(-1.35, aim(b, 1, HEROC), eIn(k))); b.eyes = { kind: 'angry', brow: t >= bt(E.HIT) ? 1 : 0 }; }
    if (t >= bt(E.HIT) + 6 / 30 && t < bt(E.SNAP)) b.eyes = { kind: 'bored', tilt: 10, open: 0.45 };
    if (t >= bt(E.SNAP)) {
      const fs = fr(t, E.SNAP), k = cl(fs / 11, 0, 1); b.x = PTX + 50 - 900 * eOut(k); b.lift = 120 * Math.sin(Math.PI * k * 0.8); b.eyes = { kind: 'shock' }; b.weapon = wp('rapier', 1, -1.0);
      if (fs < 11) { const s = M().sq.knockback(fs); b.sx = s.sx; b.sy = s.sy; b.blur = blurOf(-900 * (eOut((fs + 1) / 11) - eOut(fs / 11)) - 1, 0, 200); }
    }
    return b;
  }

  /* JP ------------------------------------------------------------------ */
  function jp(t) {
    const b = ball('JP', JPX, { hat: 'imperial', y: JPY, d: RD });
    if (t >= bt(E.AFTER)) return afterRival(b, 3, t);
    if (t < bt(E.JP) || t >= bt(E.CARD0)) return null;
    const f = fr(t, E.JP), dive = 10;
    b.eyes = { kind: 'angry' };
    if (f < dive) {                                                          // dive-bomb from the top right
      const p = f / dive; b.x = lerp(JPX + 520, JPX, p); b.lift = 1150 * (1 - p * p);
      b.blur = blurOf(520 / dive * 0.9, 1150 * ((2 * p + 1 / dive) / dive) * 0.9, 320); b.sx = 0.82; b.sy = 1.22;
    } else { const s = M().sq.landing(f - dive); b.sx = s.sx; b.sy = s.sy; if (f >= dive + 6) idle(t, b, 0.03); }
    b.weapon = wp('katana', -1, -2.5);
    if (t >= bt(E.LEAP)) { const k = cl(fr(t, E.LEAP) / 8, 0, 1); b.y = JPY + 20 * eIO(k); b.lift = 0; b.sx = 1; b.sy = 1; b.weapon = wp('katana', -1, lerp(-2.5, aim(b, -1, HEROC), eIn(k))); b.eyes = { kind: 'angry', brow: t >= bt(E.HIT) ? 1 : 0 }; }
    if (t >= bt(E.HIT) + 6 / 30 && t < bt(E.SNAP)) b.eyes = { kind: 'bored', tilt: 10, open: 0.45 };
    if (t >= bt(E.SNAP)) {
      const fs = fr(t, E.SNAP), k = cl(fs / 12, 0, 1); b.x = JPX + 300 * eOut(k); b.lift = 1300 * eIn(k); b.eyes = { kind: 'shock' }; b.weapon = wp('katana', -1, -1.9);
      b.sy = 1.15; b.sx = 0.9; b.blur = blurOf(300 * 0.25, -1300 * 0.2, 300);
    }
    return b;
  }

  /* aftermath ----------------------------------------------------------- */
  const AFTPOS = { 1: { x: 1010, y: G + 14 }, 2: { x: 1205, y: G - 125 }, 3: { x: 1400, y: G - 95 } };
  function afterRival(b, i, t) {
    const p = AFTPOS[i]; b.x = p.x; b.y = p.y; b.d = 215; b.bandage = 0.25; b.hat = i === 1 ? 'dutch' : null; b.hatScale = 0.85; b.eyes = { kind: 'bored', tilt: i === 2 ? -6 : 6, open: 0.45 }; idle(t, b, 0.02); return b;
  }
  /* hats lying on the ground in the aftermath (small, in front of each rival, never over a neighbour) */
  function groundHats(ctx, cam) {
    const spec = [['morion', 1250, G + 66, -0.35], ['imperial', 1440, G + 56, 0.2]];
    for (const [h, x, y, rot] of spec) {
      const z = cam.z, sx = (x - cam.cx) * z + W / 2, sy = (y - cam.cy) * z + H / 2, sc = 215 * z * 0.62;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(rot); ctx.scale(sc, sc * 0.9);
      ctx.fillStyle = 'rgba(15,15,30,0.33)'; ctx.beginPath(); ctx.ellipse(0, 0.03, 0.52, 0.1, 0, 0, 7); ctx.fill();
      BALL().drawHat(ctx, h, 1); ctx.restore();
    }
  }

  /* ------------------------------------------------------------------ props (hook) */
  const PROPS = [{ kind: 'indomie', x: 1020, s: 165 }, { kind: 'rendang', x: 1150, s: 165 }, { kind: 'sack', x: 1275, s: 150 }];
  function drawProps(ctx, cam, t) {
    const tl = bt(E.NL) + 8 / 30;                                              // NL's landing shock throws the props out of the way
    PROPS.forEach((p, i) => {
      let x = p.x, lift = 0, rot = 0;
      if (t >= tl) { const T = (t - tl), vx = [1300, 1600, 1900][i], vy = [700, 800, 900][i]; x += vx * T; lift = vy * T - 0.5 * 2600 * T * T; rot = (i - 1) * 9 * T; if (lift < -60 || T > 0.8) return; }
      BALL().drawProp(ctx, cam, { kind: p.kind, x, y: G - lift, s: p.s, rot, steam: t });
    });
  }

  /* ------------------------------------------------------------------ map options per time */
  const RED = '#E3283A';
  function mapOpts(t) {
    const o = { W, H, vignetteMode: 'width', hero: 'indonesia', era: 'modern' };
    if (t >= bt(E.AFTER)) return o;
    if (t >= bt(E.NL)) o.era = 'colonial1900';
    if (t >= bt(E.HIT)) {
      const f = fr(t, E.HIT), rc = {}, OR = '#E7782A', GR = '#2D884A';          // hero land: hard swap to orange + green first (ref mal399), then the red highlight
      if (f >= 3) rc.sumatra = t >= bt(E.REC3) ? RED : OR; else o.blooms = [{ region: 'sumatra', x: 870, y: 1190, r: 12 + 120 * eOut((f + 1) / 3), color: OR }];
      if (t >= bt(E.REC2)) rc.java = t >= bt(E.REC3) ? RED : GR;
      o.recolor = rc;
      if (t >= bt(E.CARD1)) { o.era = 'modern2'; o.hero = null; o.recolor = { sumatra: RED }; }        // fight: only the engaged island is red, the rest keeps its pastel
    }
    return o;
  }

  /* ------------------------------------------------------------------ world render */
  const scratch = {};
  function layer(w, h, key) { let c = scratch[key]; if (!c) { c = scratch[key] = document.createElement('canvas'); c.width = w; c.height = h; } const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); return [c, x]; }

  function drawWorld(ctx, t, cam) {
    MAP().draw(ctx, cam, mapOpts(t));
    const sumatra = MAP().region('sumatra');
    const ti = bt(E.IMPACT);                                                  // persistent crack, flat on the land polygon, under the balls
    if (t >= ti && t < bt(E.AFTER)) FX().crack(ctx, cam, { x: IMP.cx, y: G + 16, d: D, seed: 5, branches: 3, t0: ti, t, clip: (c) => c.clip(sumatra.path2D) });
    if (t < bt(E.NL) + 1.4) drawProps(ctx, cam, t);
    const list = [pt(t), nl(t), jp(t), hero(t)].filter(Boolean);
    const heroLast = t >= bt(E.HIT) && t < bt(E.SNAP);
    list.sort((a, b) => (heroLast ? ((a.flag === 'ID') - (b.flag === 'ID')) : 0) || a.y - b.y);
    for (const b of list) BALL().draw(ctx, cam, b);
    if (t >= bt(E.AFTER)) groundHats(ctx, cam);
    drawFx(ctx, cam, t);
  }

  /* FX: dust pairs on landings, impact set */
  function drawFx(ctx, cam, t) {
    const FXm = FX(), dust = (x, y, tt) => FXm.dust(ctx, cam, { x, y, d: D, t, t0: tt });
    dust(NLX, NLY, bt(E.NL) + 8 / 30); dust(PTX, PTY, bt(E.PT) + 11 / 30); dust(JPX, JPY, bt(E.JP) + 10 / 30); dust(HX, G, bt(E.SNAP) + 7 / 30);
    const th = bt(E.HIT);                                                     // convergence hit
    FXm.sparks(ctx, cam, { x: HX, y: G - 131, d: D, t, t0: th, seed: 4, n: 7, r0: 0.3 });
    const ti = bt(E.IMPACT), ox = IMP.cx + 8, oy = G - 135;                       // clash
    const kx = IMP.hx + 0.56 * D, ky = G - 131 + 0.08 * D;
    FXm.slash(ctx, cam, { x: kx, y: ky, r: 1.04 * D, a0: 0.1, a1: -2.2, d: D, t, t0: ti - 3 / 30, life: 7, alpha: 0.95 });
    FXm.sparks(ctx, cam, { x: ox, y: oy, d: D, t, t0: ti, seed: 9, n: 9, r0: 0.1, life: 3 });
    FXm.diamonds(ctx, cam, { x: ox, y: oy, d: D, t, t0: ti + 1 / 30, seed: 2, spread: 0.7 });
    FXm.dust(ctx, cam, { x: IMP.cx, y: G, d: D, t, t0: ti });
    FXm.dust(ctx, cam, { x: IMP.nx + 560, y: G, d: D, t, t0: ti + 10 / 30 });   // NL landing after the knock-back
  }

  /* ------------------------------------------------------------------ subtitles */
  const SUBS = [
    { t0: 1, t1: 3.1, text: 'Ooh, my favorites!', y: 705 },
    { t0: 3, t1: 5, text: 'Spice islands back!', y: 436 },
    { t0: 5, t1: 7, text: 'I found them first!', y: 436 },
    { t0: 7, t1: 9, text: 'And I took them last!', y: 436 },
    { t0: 10.5, t1: 12.9, text: 'Get up, Indonesia.', y: 575 },
    { t0: 19.5, t1: 21.8, text: 'SORRY, INDONESIA...', y: 520, x: 760 },
  ];
  function subs(ctx, t) {
    for (const s of SUBS) if (t >= bt(s.t0) && t < bt(s.t1)) UI().subtitle(ctx, { text: s.text, t, t0: bt(s.t0), y: s.y, x: s.x, cap: 0.0585 });
  }

  /* card hero (big hero with headgear + keris + bambu) */
  function cardHero(ctx, o) {
    const cam = { cx: 540, cy: 960, z: 1, shakeX: 0, shakeY: 0 };
    const b = ball('ID', o.x, { d: o.d, y: o.y + o.d / 2, hat: 'garuda', hatScale: 0.78, shadowAlpha: 0.5, eyes: { kind: 'angry', brow: 1, tilt: 17 } });
    b.weapon = wp('keris', 1, -1.25);
    const sh = o.d; ctx.save(); ctx.filter = 'blur(7px)'; ctx.fillStyle = 'rgba(0,0,0,0.34)'; ctx.beginPath(); ctx.ellipse(o.x, o.y + o.d + 6, 0.52 * sh, 0.075 * sh, 0, 0, 7); ctx.fill(); ctx.restore();
    // world == screen for the card: shift so ball.draw sees z=1 at canvas centre
    BALL().draw(ctx, { cx: 540, cy: 960, z: 1, shakeX: 0, shakeY: 0 }, Object.assign(b, { x: o.x, y: o.y + o.d / 2 }));
  }

  /* final softening: the reference frames are 576 px video upscaled 1.875x: every ink edge has a 10-90 % rise of 3-4 px at 1080 (ours 1.6 px unfiltered).
     A gaussian of sigma 1.1 px reproduces it (measured: ref ink edge 3.3 px, ours with the blur 3.4 px).  CB2.cfg.finalBlur = 0 disables. */
  function finalSoften(ctx) {
    const sg = CB2.cfg.finalBlur === undefined ? 1.1 : CB2.cfg.finalBlur; if (!sg) return;
    const [c, x] = layer(W, H, 'soft'); x.drawImage(ctx.canvas, 0, 0);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#4B597E'; ctx.fillRect(0, 0, W, H);
    ctx.filter = 'blur(' + sg + 'px)'; ctx.translate(W / 2, H / 2); ctx.scale(1 + 6 * sg / W, 1 + 6 * sg / H); ctx.drawImage(c, -W / 2, -H / 2); ctx.restore();
  }

  /* ------------------------------------------------------------------ frame */
  function renderAt(ctx, t) {
    t = Math.max(0, Math.min(DUR, t));
    const tq = C().qt(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    const tc0 = bt(E.CARD0), tc1 = bt(E.CARD1);
    const inCard = tq >= tc0 && tq < tc1;
    const cam = camera().at(tq);
    if (!inCard) {
      const needBlur = !window.__noSmear && (cam.blurX > 3 || cam.blurY > 3);
      if (needBlur) { const [c, x] = layer(W, H, 'world'); drawWorld(x, tq, cam); const [c2, x2] = layer(W, H, 'sm'); FX().smear(x2, c, cam.blurX * Math.sign(cam.vx || 1), cam.blurY * Math.sign(cam.vy || 1) * 0); ctx.drawImage(c2, 0, 0); }
      else drawWorld(ctx, tq, cam);
      if (cam.blurX > 120) { /* whip streaks only while whipping */ FX().streaks(ctx, { t: tq, dir: [Math.sign(cam.vx || 1), 0], intensity: cl((cam.blurX - 120) / 220, 0, 0.7) }); }
      // power-up darkness (map AND balls)
      const dk = UI().darkAmount(tq, bt(E.DARK), bt(E.SNAP), 3);
      if (dk.amount > 0 || dk.flash > 0) UI().darkOverlay(ctx, dk);
      subs(ctx, tq);
      // hook comment card
      if (tq < bt(E.CARD_OUT)) UI().commentCard(ctx, { t: tq, t0: 0.0, y: SQ + 11 * K, lines: ['do Indonesia next!'], handle: '@historyfan99 \u2022 1 week ago', initial: 'H', avatar: '#0277BB', dur: bt(E.CARD_OUT) });
    }
    // (card drawn below)
    // MERDEKA card (iris disc the frame before)
    UI().titleCard(ctx, { t: tq, t0: tc0, dur: tc1 - tc0, palette: 'indo', hero: cardHero, text: 'MERDEKA!', cx: 0.5, cy: (SQ + 0.52 * 576 * K) / H, heroD: 0.40, heroY: (SQ + 0.60 * 576 * K) / H, textY: (SQ + 0.045 * 576 * K) / H, seed: 21 });
    finalSoften(ctx);
  }

  CB2.scene = {
    P, E, DUR, SQ, IMP, bt, mapOpts, camera, renderAt: (t) => { const c = document.getElementById('c'); renderAt(c.getContext('2d'), t); return c; },
    start(canvas, ctx) { window.renderAt = (t) => { renderAt(ctx, t); return canvas.toDataURL('image/png'); }; window.sceneReady = true; },
  };
})();
