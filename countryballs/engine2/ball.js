/* engine2/ball.js  [agent BALL]  CB2.ball.draw(ctx, cam, b) - clean countryball renderer.
 * Depends on (loaded any order before the first draw): ball_flags.js, ball_parts.js.
 * Contract: see engine2/CONTRACT.md "CB2.ball". Extensions (all optional):
 *   b.hatScale (default 1), b.eyes.tilt (deg), b.eyes.brow (0|1), b.bandage 0..1, b.weapon.knob (css colour),
 *   b.alpha (0..1 whole ball), b.noShadow.
 * Everything in the ball is drawn in UNIT space (1 unit = ball diameter in screen px, origin = ball centre,
 * +y down) under the body transform (squash/stretch about `axis`), so ink, flag, eyes deform together.
 */
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});
  const B = (CB2.ball = CB2.ball || {});
  const INK = '#0A0709', K = 0.0382;
  const EYE_LW = K * 0.75;
  const R_IN = 0.5 - K / 2; // stroke-centre radius of the outline

  function strokeW(ctx, lw, col) { ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = col || INK; ctx.stroke(); }

  /* ------------------------------------------------------------- eyes (left-eye frame: inner end = +x) */
  // almond eye: peak heights hTop/hBot above/below the centre line, heavy lid (top) ink, lighter bottom ink
  function lensEye(ctx, w, hTop, hBot, lid, brow) {
    const a = w / 2, h = hTop + hBot, yc = hTop - h / 2, ct = 1.333 * hTop, cb = 1.333 * hBot;
    const topC = () => { ctx.moveTo(-a, yc); ctx.bezierCurveTo(-a * 0.72, yc - ct, a * 0.72, yc - ct, a, yc); };
    ctx.beginPath(); topC(); ctx.bezierCurveTo(a * 0.72, yc + cb, -a * 0.72, yc + cb, -a, yc); ctx.closePath();
    ctx.fillStyle = '#FFFFFF'; ctx.fill(); strokeW(ctx, EYE_LW * 0.85);
    ctx.beginPath(); topC(); strokeW(ctx, EYE_LW * (lid || 1.6));
    if (brow) { // two tiny brow ticks above the inner half
      const ty = yc - hTop - 0.045;
      ctx.beginPath(); ctx.moveTo(-0.01, ty); ctx.lineTo(0.07, ty + 0.012); strokeW(ctx, K * 0.32);
      ctx.beginPath(); ctx.moveTo(0.075, ty - 0.012); ctx.lineTo(0.14, ty + 0.004); strokeW(ctx, K * 0.28);
    }
  }
  function eyeShape(ctx, kind, side, wk, e) {
    const open = e.open === undefined ? 1 : Math.max(0, Math.min(1, e.open));
    const fillEye = () => { ctx.fillStyle = '#FFFFFF'; ctx.fill(); strokeW(ctx, EYE_LW); };
    const tilt = ((e.tilt === undefined ? 14 : e.tilt) * Math.PI) / 180;
    switch (kind) {
      case 'neutral':
      case 'shock': {
        const rx = (kind === 'shock' ? 0.16 : 0.145) * wk, ry = (kind === 'shock' ? 0.19 : 0.152) * Math.max(0.1, open);
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); fillEye(); break;
      }
      case 'angry':
      case 'halflid': {
        ctx.save(); ctx.rotate(kind === 'angry' ? tilt : tilt * 0.3);
        const o2 = Math.max(0.12, open);
        if (kind === 'angry') lensEye(ctx, 0.345 * wk, 0.03 * o2 + 0.005, 0.1 * o2, 1.3, e.brow);
        else lensEye(ctx, 0.34 * wk, 0.0, 0.07 + 0.1 * o2, 1.9, true);
        ctx.restore(); break;
      }
      case 'bored': { // flat top lid, fuller bottom, pointed ends
        ctx.save(); ctx.rotate(((e.tilt === undefined ? 0 : e.tilt) * Math.PI) / 180);
        lensEye(ctx, 0.35 * wk, 0.0, 0.17 * Math.max(0.2, open), 1.5, e.brow); ctx.restore(); break;
      }
      case 'dome': {
        const a = 0.145 * wk, h = 0.17 * Math.max(0.2, open);
        ctx.beginPath(); ctx.moveTo(-a, 0.03); ctx.ellipse(0, 0.03, a, h, 0, Math.PI, 0); ctx.closePath(); fillEye(); break;
      }
      case 'closed': // sleeping/blink: arcs bowing down
        ctx.beginPath(); ctx.arc(0, -0.045, 0.1 * wk, Math.PI * 0.14, Math.PI * 0.86); strokeW(ctx, EYE_LW * 1.2); break;
      case 'happy': // ^ arcs
        ctx.beginPath(); ctx.arc(0, 0.06, 0.1 * wk, Math.PI * 1.14, Math.PI * 1.86); strokeW(ctx, EYE_LW * 1.2); break;
      case 'squint': // '> <'
        ctx.beginPath(); ctx.moveTo(-0.09 * wk, -0.085); ctx.lineTo(0.075 * wk, 0); ctx.lineTo(-0.09 * wk, 0.085); strokeW(ctx, EYE_LW * 1.25); break;
      case 'vscar': // V on the left eye, mirrored lambda on the right
        ctx.beginPath();
        if (side < 0) { ctx.moveTo(-0.11, -0.1); ctx.lineTo(0, 0.07); ctx.lineTo(0.11, -0.1); }
        else { ctx.moveTo(-0.11, 0.08); ctx.lineTo(0, -0.1); ctx.lineTo(0.11, 0.08); }
        strokeW(ctx, EYE_LW * 1.35); break;
    }
  }
  function drawEyes(ctx, e) {
    e = e || { kind: 'neutral' };
    if (e.ox || e.oy) { ctx.save(); ctx.translate(e.ox || 0, e.oy || 0); drawEyes(ctx, Object.assign({}, e, { ox: 0, oy: 0 })); ctx.restore(); return; }
    const kind = e.kind || 'neutral', look = Math.max(-1, Math.min(1, e.look || 0));
    if (kind === 'lens') { // power-up opening: stacked rotated lenses (big upper + small lower)
      const open = e.open === undefined ? 1 : e.open, w = 0.02 + 0.115 * open;
      const L = (cx, cy, ww, hh, rot) => {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(0, -hh / 2); ctx.quadraticCurveTo(ww, 0, 0, hh / 2); ctx.quadraticCurveTo(-ww, 0, 0, -hh / 2); ctx.closePath();
        ctx.fillStyle = '#FFFFFF'; ctx.fill(); strokeW(ctx, EYE_LW); ctx.restore();
      };
      L(look * 0.06 - 0.02, -0.12, w * 1.9, 0.33, 0.12);
      L(look * 0.06 - 0.02 + 0.03, 0.17, w * 1.5, 0.16, 0.25);
      return;
    }
    const sp = kind === 'angry' ? 0.48 : 0.42, cx = look * 0.17, cy = e.y === undefined ? 0.0 : e.y, pr = e.pairRot || 0;
    ctx.save(); if (pr) ctx.rotate(pr);                       // pairRot: the eye PAIR layout turns (ball lying on its side) while each eye keeps its shape orientation
    for (const side of [-1, 1]) {
      const toward = side * look; // eye on the side we look toward sits near the limb: narrower
      const wk = toward > 0 ? 1 - 0.45 * toward : 1 + 0.05 * -toward;
      ctx.save(); ctx.translate(cx + (side * sp) / 2, cy); if (pr) ctx.rotate(-pr + (e.shapeRot || 0));
      if (side > 0) ctx.scale(-1, 1);
      if (e.scale && e.scale !== 1) ctx.scale(e.scale, e.scale);
      eyeShape(ctx, kind, side, wk, e);
      ctx.restore();
    }
    ctx.restore();
  }
  B.drawEyes = drawEyes;

  /* ------------------------------------------------------------- bandage / plasters / tears */
  function drawBandage(ctx, a) {
    const plaster = (x, y, rot) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.beginPath(); ctx.roundRect(-0.13, -0.045, 0.26, 0.09, 0.03); ctx.fillStyle = '#EBCFA0'; ctx.fill(); strokeW(ctx, K * 0.55);
      ctx.fillStyle = '#D2B07A'; ctx.beginPath(); ctx.roundRect(-0.05, -0.045, 0.1, 0.09, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(10,7,9,0.5)'; ctx.lineWidth = 0.008; for (const dx of [-0.1, 0.1]) for (const dy of [-0.015, 0.015]) { ctx.beginPath(); ctx.arc(dx, dy, 0.004, 0, 7); ctx.stroke(); }
      ctx.restore();
    };
    if (a > 0.45) { // head wrap across the top of the face
      ctx.save(); ctx.rotate(-0.16); ctx.beginPath(); ctx.roundRect(-0.6, -0.33, 1.2, 0.13, 0.04); ctx.fillStyle = '#EFEDE8'; ctx.fill(); strokeW(ctx, K * 0.55);
      ctx.beginPath(); ctx.moveTo(-0.6, -0.265); ctx.lineTo(0.6, -0.265); strokeW(ctx, K * 0.25, 'rgba(10,7,9,0.35)'); ctx.restore();
    }
    if (a > 0.05) { plaster(0.2, -0.26, 0.7); plaster(0.2, -0.26, -0.7); }
    if (a > 0.7) plaster(-0.2, 0.2, 0.25);
    if (a > 0.3) { // tears under the eyes
      for (const sx of [-0.17, 0.2]) {
        ctx.beginPath(); ctx.moveTo(sx, 0.12); ctx.quadraticCurveTo(sx + 0.05, 0.19, sx, 0.215); ctx.quadraticCurveTo(sx - 0.05, 0.19, sx, 0.12); ctx.closePath();
        ctx.fillStyle = '#8CD3F5'; ctx.fill(); strokeW(ctx, K * 0.45);
      }
    }
  }

  /* ------------------------------------------------------------- shadow (world space, not deformed) */
  function drawShadow(ctx, gx, gy, D, wScale, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    try { ctx.filter = 'blur(' + Math.max(0.6, 1.0) + 'px)'; } catch (e) { /* ignore */ }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(15,15,30,0.33)'; // multiply of dark blue-grey at 0.33 coverage
    ctx.beginPath(); ctx.ellipse(gx, gy + 0.02 * D, 0.475 * D * wScale, 0.0925 * D * wScale, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------- one ball copy */
  function drawBody(ctx, cam, b, o) {
    const z = cam.z || 1, D = b.d * z;
    const gx = (b.x - cam.cx) * z + 540 + (cam.shakeX || 0) + (o.ox || 0);
    const gy = (b.y - cam.cy) * z + 960 + (cam.shakeY || 0) + (o.oy || 0);
    const sx = b.sx === undefined ? 1 : b.sx, sy = b.sy === undefined ? 1 : b.sy, ax = b.axis || 0;
    const sa = Math.sin(ax), ca = Math.cos(ax);
    const extY = 0.5 * D * Math.sqrt(sx * sx * sa * sa + sy * sy * ca * ca);
    const extX = 0.5 * D * Math.sqrt(sx * sx * ca * ca + sy * sy * sa * sa);
    const lift = (b.lift || 0) * z;
    const cx = gx, cy = gy - lift - extY;

    if (!o.noShadow && !b.noShadow) {
      const k = 1 / (1 + (b.lift || 0) / (b.d * 1.2));
      drawShadow(ctx, gx, gy - (o.oy || 0) * 0, D, Math.pow(extX / (0.5 * D), 0.8) * (0.55 + 0.45 * k), (b.shadowAlpha === undefined ? 1 : b.shadowAlpha) * (0.35 + 0.65 * k) * (o.alpha === undefined ? 1 : 1));
    }

    const baseInv = ctx.getTransform().inverse();
    ctx.save();
    ctx.globalAlpha *= (o.alpha === undefined ? 1 : o.alpha) * (b.alpha === undefined ? 1 : b.alpha);
    ctx.translate(cx, cy); ctx.rotate(ax); ctx.scale(sx, sy); ctx.rotate(-ax); ctx.scale(D, D);
    const M = ctx.getTransform();
    const pt = (x, y) => { const p = baseInv.transformPoint(M.transformPoint(new DOMPoint(x, y))); return [p.x, p.y]; };

    // --- body: flag + cel crescent + ink
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, o.noInk ? 0.5 : R_IN, 0, Math.PI * 2); ctx.clip();
    if (b.flag && typeof b.flag === 'object' && b.flag.draw) b.flag.draw(ctx, b.rot || 0);
    else B.flags.draw(ctx, b.flag || 'ID', b.rot || 0, { x: ((b.flagOff && b.flagOff.x) || 0) + 0.2 * ((b.eyes && b.eyes.look) || 0), y: (b.flagOff && b.flagOff.y) || 0 });
    // cel-shade: silhouette minus silhouette shifted up by 0.08 d, hard edge, flat
    ctx.beginPath(); ctx.arc(0, 0, R_IN + 0.02, 0, Math.PI * 2); ctx.arc(0, -0.08, R_IN + 0.02, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.33)'; ctx.fill('evenodd');
    ctx.restore();

    // --- eyes + bandage
    if (b.rot && !(b.eyes && b.eyes.fixed)) { ctx.save(); ctx.rotate(b.rot); drawEyes(ctx, b.eyes); ctx.restore(); } else drawEyes(ctx, b.eyes);
    if (b.bandage) { ctx.save(); ctx.beginPath(); ctx.arc(0, 0, R_IN, 0, Math.PI * 2); ctx.clip(); drawBandage(ctx, b.bandage); ctx.restore(); }
    // --- ink outline (uniform, deforms with the ball like the reference)
    if (!o.noInk) {
      let ink = INK;
      if (o.fade) { // trailing ink dissolves into the smear (reference mal648)
        const inv = M.inverse(), a = inv.transformPoint(new DOMPoint(o.fade[0], o.fade[1])), z0 = inv.transformPoint(new DOMPoint(0, 0));
        let vx = a.x - z0.x, vy = a.y - z0.y; const L = Math.hypot(vx, vy) || 1; vx /= L; vy /= L;
        const g = ctx.createLinearGradient(vx * 0.5, vy * 0.5, -vx * 0.5, -vy * 0.5);
        g.addColorStop(0, INK); g.addColorStop(0.45, INK); g.addColorStop(0.85, 'rgba(10,7,9,0)'); ink = g;
      }
      ctx.beginPath(); ctx.arc(0, 0, R_IN, 0, Math.PI * 2); strokeW(ctx, K, ink);
    }
    if (b.flash > 0) { ctx.beginPath(); ctx.arc(0, 0, 0.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,' + Math.min(1, b.flash) + ')'; ctx.fill(); }
    ctx.restore();

    // anchors from the deformed body
    const hatTop = pt(0, -0.5);
    const tan = pt(1, 0), tan0 = pt(0, 0);
    const hatTilt = Math.atan2(tan[1] - tan0[1], tan[0] - tan0[0]);

    // --- weapon (hand knob at the edge near the eye line, no arms)
    for (const w of [b.weapon, b.weapon2]) if (w) {
      const side = w.side === undefined ? 1 : w.side;
      const a = pt(side * 0.56, w.y === undefined ? 0.08 : w.y);
      const ang = w.angle === undefined ? -Math.PI / 2.4 : w.angle;
      const ext = (w.extend || 0) * 0.3;
      ctx.save(); ctx.globalAlpha *= (o.alpha === undefined ? 1 : o.alpha) * (b.alpha === undefined ? 1 : b.alpha);
      ctx.translate(a[0] + Math.cos(ang) * ext * D, a[1] + Math.sin(ang) * ext * D); ctx.rotate(ang); ctx.scale(D, D);
      B.drawWeaponLocal(ctx, w.kind, w);
      ctx.restore();
    }
    // --- hat (anchored at the deformed top; pop offsets in WORLD px)
    if (b.hat) {
      const info = B.hatInfo[b.hat] || { h: 0.6, seat: 0.12 }, off = b.hatOff || {}, hs = b.hatScale || 1;
      ctx.save(); ctx.globalAlpha *= (o.alpha === undefined ? 1 : o.alpha) * (b.alpha === undefined ? 1 : b.alpha);
      ctx.translate(hatTop[0] + (off.dx || 0) * z, hatTop[1] + (off.dy || 0) * z + (b.hatSeat === undefined ? info.seat : b.hatSeat) * D * hs);
      ctx.rotate(hatTilt * 0.6);
      if (off.rot) { ctx.translate(0, -info.h * D * hs * 0.5); ctx.rotate(off.rot); ctx.translate(0, info.h * D * hs * 0.5); }
      ctx.scale(D * Math.pow(extX / (0.5 * D), 0.45), D * Math.pow(extY / (0.5 * D), 0.45));
      B.drawHat(ctx, b.hat, hs);
      if (b.flash > 0) { /* hats flash only through the ball body (reference flashes the ball) */ }
      ctx.restore();
    }
    return { cx, cy, D, extX, extY };
  }

  B.draw = function (ctx, cam, b) {
    const bl = b.blur;
    if (bl && (bl.x || bl.y)) {
      const z = cam.z || 1, alphas = [0.1, 0.13, 0.17, 0.22, 0.3, 0.4, 0.55];
      for (let i = 0; i < alphas.length; i++) {
        const t = 1 - i / alphas.length; // far -> near
        drawBody(ctx, cam, b, { ox: -bl.x * z * t, oy: -bl.y * z * t, alpha: alphas[i], noShadow: i > 0, noInk: true });
      }
      drawBody(ctx, cam, b, { noShadow: true, fade: [bl.x, bl.y] });
      return;
    }
    return drawBody(ctx, cam, b, {});
  };

  /* ------------------------------------------------------------- props */
  B.drawProp = function (ctx, cam, p) {
    const z = cam.z || 1;
    const x = (p.x - cam.cx) * z + 540 + (cam.shakeX || 0), y = (p.y - cam.cy) * z + 960 + (cam.shakeY || 0);
    ctx.save(); ctx.translate(x, y); if (p.rot) ctx.rotate(p.rot); ctx.scale(p.s * z, p.s * z);
    B.drawPropLocal(ctx, p.kind, p);
    ctx.restore();
  };
})();
