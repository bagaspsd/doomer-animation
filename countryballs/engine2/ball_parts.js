/* engine2/ball_parts.js  [agent BALL]  Hats, weapons and props for CB2.ball.
 * All drawing is in UNIT space: 1 unit = ball diameter d, +y down. Widths are in units.
 * Ink: ball 0.0382; hat 0.80x; detail 0.55x; weapon 0.42x. Colour #0A0709, round joins/caps, uniform.
 */
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});
  const B = (CB2.ball = CB2.ball || {});
  const INK = '#0A0709', K = 0.0382;
  const HAT_LW = K * 0.8, DET_LW = K * 0.55, WEP_LW = K * 0.42;
  B.INK = INK; B.INK_K = K;

  function stroke(ctx, lw, col) { ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = col || INK; ctx.stroke(); }
  function fs(ctx, fill, lw) { if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (lw) stroke(ctx, lw); }
  function ell(ctx, cx, cy, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, rot || 0, 0, Math.PI * 2); }
  function poly(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }
  // hard-edged shade band on the right part of a shape (cel logic): path fn builds the shape
  function shadeRight(ctx, pathFn, xr, w, frac, alpha) {
    ctx.save(); pathFn(); ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,' + (alpha || 0.21) + ')';
    ctx.fillRect(xr - w * frac, -2, w * frac + 1, 4);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ HATS
   * origin = the SEAT: the lowest point of the hat on the head centre line; hat extends to -y. */
  const H = {};
  const hatInfo = {
    tophat: { w: 1.1, h: 0.7, seat: 0.37 },
    dutch: { w: 1.1, h: 0.66, seat: 0.35 },
    morion: { w: 1.25, h: 1.0, seat: 0.5 },
    imperial: { w: 0.7, h: 0.35, seat: 0.3 },
    blangkon: { w: 0.78, h: 0.42, seat: 0.3 },
    garuda: { w: 1.0, h: 0.78, seat: 0.3 },
    tanjak: { w: 1.0, h: 0.86, seat: 0.3 },
    bicorne: { w: 1.36, h: 0.77, seat: 0.42 },
    tyrolean: { w: 1.14, h: 0.8, seat: 0.29 },
  };
  B.hatInfo = hatInfo;
  B.hatBBox = (h) => hatInfo[h] || null;

  H.tophat = (ctx) => {
    const crown = () => { ctx.beginPath(); ctx.moveTo(-0.295, -0.085); ctx.lineTo(-0.34, -0.64); ctx.quadraticCurveTo(0, -0.7, 0.34, -0.64); ctx.lineTo(0.295, -0.085); ctx.quadraticCurveTo(0, -0.03, -0.295, -0.085); ctx.closePath(); };
    ell(ctx, 0, -0.1, 0.55, 0.1); fs(ctx, '#39373F', HAT_LW);
    crown(); fs(ctx, '#39373F', HAT_LW);
    shadeRight(ctx, crown, 0.34, 0.68, 0.12, 0.21);
    // red band: trapezoid following crown base curve
    const band = () => { ctx.beginPath(); ctx.moveTo(-0.3, -0.2); ctx.quadraticCurveTo(0, -0.145, 0.3, -0.2); ctx.lineTo(0.295, -0.085); ctx.quadraticCurveTo(0, -0.03, -0.295, -0.085); ctx.closePath(); };
    band(); fs(ctx, '#B4232B', DET_LW);
    shadeRight(ctx, band, 0.3, 0.6, 0.12, 0.25);
    crown(); stroke(ctx, HAT_LW);
  };

  H.dutch = (ctx) => {
    ell(ctx, 0, -0.08, 0.55, 0.08); fs(ctx, '#1F1D24', HAT_LW);
    const crown = () => { ctx.beginPath(); ctx.moveTo(-0.3, -0.08); ctx.lineTo(-0.27, -0.6); ctx.quadraticCurveTo(0, -0.66, 0.27, -0.6); ctx.lineTo(0.3, -0.08); ctx.quadraticCurveTo(0, -0.02, -0.3, -0.08); ctx.closePath(); };
    crown(); fs(ctx, '#2A2830', HAT_LW);
    shadeRight(ctx, crown, 0.3, 0.6, 0.12, 0.3);
    const band = () => { ctx.beginPath(); ctx.moveTo(-0.3, -0.21); ctx.quadraticCurveTo(0, -0.16, 0.3, -0.21); ctx.lineTo(0.3, -0.08); ctx.quadraticCurveTo(0, -0.02, -0.3, -0.08); ctx.closePath(); };
    band(); fs(ctx, '#E8801E', DET_LW);
    // gold buckle
    ctx.beginPath(); ctx.rect(-0.075, -0.2, 0.15, 0.13); fs(ctx, '#F0C030', DET_LW);
    ctx.beginPath(); ctx.rect(-0.04, -0.17, 0.08, 0.07); fs(ctx, '#2A2830', DET_LW * 0.8);
    crown(); stroke(ctx, HAT_LW);
  };

  H.morion = (ctx) => {
    const steel = '#C2CBD8', steelL = '#DDE3EC';
    // back crest dome (second hump behind the main dome)
    ctx.beginPath(); ctx.moveTo(-0.34, -0.5); ctx.bezierCurveTo(-0.34, -0.92, -0.02, -1.0, 0.14, -0.88); ctx.bezierCurveTo(0.2, -0.78, 0.2, -0.6, 0.2, -0.5); ctx.closePath(); fs(ctx, '#B4BDCB', HAT_LW);
    // crescent brim, lowest at the centre, ends turned up
    const brim = () => { ctx.beginPath(); ctx.moveTo(-0.62, -0.33); ctx.bezierCurveTo(-0.5, 0.0, -0.25, 0.0, 0, 0.0); ctx.bezierCurveTo(0.25, 0.0, 0.5, 0.0, 0.62, -0.33); ctx.bezierCurveTo(0.42, -0.2, 0.25, -0.22, 0, -0.22); ctx.bezierCurveTo(-0.25, -0.22, -0.42, -0.2, -0.62, -0.33); ctx.closePath(); };
    const dome = () => { ctx.beginPath(); ctx.moveTo(-0.42, -0.2); ctx.bezierCurveTo(-0.46, -0.62, -0.2, -0.76, 0, -0.76); ctx.bezierCurveTo(0.2, -0.76, 0.46, -0.62, 0.42, -0.2); ctx.bezierCurveTo(0.25, -0.16, -0.25, -0.16, -0.42, -0.2); ctx.closePath(); };
    dome(); fs(ctx, steel, HAT_LW);
    shadeRight(ctx, dome, 0.44, 0.88, 0.12, 0.2);
    // sheen arcs on the dome (flat light strokes, no gradient)
    ctx.beginPath(); ctx.moveTo(-0.33, -0.28); ctx.bezierCurveTo(-0.36, -0.5, -0.24, -0.64, -0.1, -0.69); stroke(ctx, 0.016, 'rgba(255,255,255,0.7)');
    // gold rod over the dome
    ctx.beginPath(); ctx.moveTo(-0.03, -0.92); ctx.lineTo(0.06, -0.3); stroke(ctx, 0.05 + DET_LW * 1.1);
    ctx.beginPath(); ctx.moveTo(-0.03, -0.92); ctx.lineTo(0.06, -0.3); stroke(ctx, 0.05, '#E2B030');
    brim(); fs(ctx, steel, HAT_LW);
    shadeRight(ctx, brim, 0.62, 1.24, 0.1, 0.2);
    ctx.beginPath(); ctx.moveTo(-0.52, -0.3); ctx.bezierCurveTo(-0.36, -0.14, 0.36, -0.14, 0.52, -0.3); stroke(ctx, 0.014, '#E2B030');
    for (const rx of [-0.3, 0, 0.3]) { ctx.beginPath(); ctx.arc(rx, -0.085 + rx * rx * 0.1, 0.017, 0, 7); fs(ctx, '#E8C860', DET_LW * 0.5); }
    brim(); stroke(ctx, HAT_LW);
  };

  H.imperial = (ctx) => {
    const crown = () => { ctx.beginPath(); ctx.moveTo(-0.34, -0.05); ctx.bezierCurveTo(-0.38, -0.22, -0.3, -0.32, 0, -0.33); ctx.bezierCurveTo(0.3, -0.32, 0.38, -0.22, 0.34, -0.05); ctx.quadraticCurveTo(0, 0.02, -0.34, -0.05); ctx.closePath(); };
    // visor peak
    ctx.beginPath(); ctx.moveTo(-0.28, -0.03); ctx.quadraticCurveTo(0, 0.1, 0.28, -0.03); ctx.quadraticCurveTo(0, 0.02, -0.28, -0.03); ctx.closePath(); fs(ctx, '#2B2A1E', HAT_LW);
    crown(); fs(ctx, '#7A8442', HAT_LW);
    shadeRight(ctx, crown, 0.36, 0.72, 0.12, 0.22);
    const band = () => { ctx.beginPath(); ctx.moveTo(-0.345, -0.1); ctx.quadraticCurveTo(0, -0.05, 0.345, -0.1); ctx.lineTo(0.34, -0.05); ctx.quadraticCurveTo(0, 0.02, -0.34, -0.05); ctx.closePath(); };
    band(); fs(ctx, '#D6A92E', DET_LW);
    poly(ctx, [[0, -0.255], [0.02, -0.215], [0.06, -0.21], [0.03, -0.185], [0.04, -0.145], [0, -0.165], [-0.04, -0.145], [-0.03, -0.185], [-0.06, -0.21], [-0.02, -0.215]]);
    fs(ctx, '#D8272A', DET_LW * 0.8);
    crown(); stroke(ctx, HAT_LW);
  };

  H.blangkon = (ctx) => {
    const dome = () => { ctx.beginPath(); ctx.moveTo(-0.36, -0.03); ctx.bezierCurveTo(-0.38, -0.36, 0.3, -0.42, 0.36, -0.12); ctx.lineTo(0.36, -0.03); ctx.quadraticCurveTo(0, 0.04, -0.36, -0.03); ctx.closePath(); };
    // mondholan knot at the back
    ell(ctx, 0.36, -0.1, 0.09, 0.1); fs(ctx, '#5A3115', HAT_LW);
    dome(); fs(ctx, '#7B4A22', HAT_LW);
    ctx.save(); dome(); ctx.clip();
    // batik diamond lattice
    ctx.strokeStyle = '#E3B766'; ctx.lineWidth = 0.012; ctx.lineCap = 'round';
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath(); ctx.moveTo(i * 0.09 - 0.2, -0.45); ctx.lineTo(i * 0.09 + 0.2, 0.05); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i * 0.09 + 0.2, -0.45); ctx.lineTo(i * 0.09 - 0.2, 0.05); ctx.stroke();
    }
    for (let i = -3; i <= 3; i++) for (let j = 0; j < 3; j++) { ell(ctx, i * 0.12 + (j % 2) * 0.06, -0.08 - j * 0.1, 0.012, 0.012); ctx.fillStyle = '#F1D28C'; ctx.fill(); }
    ctx.fillStyle = 'rgba(0,0,0,0.21)'; ctx.fillRect(0.24, -0.5, 0.2, 0.6);
    // band
    ctx.fillStyle = '#4A2810'; ctx.fillRect(-0.4, -0.085, 0.8, 0.1);
    ctx.restore();
    dome(); stroke(ctx, HAT_LW);
    ctx.beginPath(); ctx.moveTo(-0.37, -0.085); ctx.quadraticCurveTo(0, -0.03, 0.37, -0.085); stroke(ctx, DET_LW);
  };

  H.garuda = (ctx) => {
    ctx.scale(1.18, 1.18);
    const gold = '#E0B030', goldD = '#B8841E', red = '#8D1D2A';
    // wings: fan of three feathers per side
    for (const sd of [-1, 1]) {
      ctx.save(); ctx.scale(sd, 1);
      const fth = [[0.12, -0.14, 0.62, -0.28, 0.54, -0.42], [0.1, -0.2, 0.5, -0.45, 0.38, -0.58], [0.06, -0.26, 0.3, -0.58, 0.18, -0.66]];
      fth.forEach((f, i) => {
        ctx.beginPath(); ctx.moveTo(0.2, -0.1); ctx.bezierCurveTo(f[0] + 0.15, f[1], f[2] - 0.05, f[3] + 0.05, f[2], f[3]);
        ctx.bezierCurveTo(f[4] + 0.06, f[5], f[0] - 0.05, f[1] - 0.1, 0.12, -0.18 - i * 0.03); ctx.closePath(); fs(ctx, i % 2 ? gold : '#F0C848', HAT_LW);
      });
      ctx.restore();
    }
    // crown body
    const body = () => { ctx.beginPath(); ctx.moveTo(-0.34, -0.02); ctx.lineTo(-0.3, -0.2); ctx.lineTo(-0.16, -0.3); ctx.lineTo(0, -0.5); ctx.lineTo(0.16, -0.3); ctx.lineTo(0.3, -0.2); ctx.lineTo(0.34, -0.02); ctx.quadraticCurveTo(0, 0.05, -0.34, -0.02); ctx.closePath(); };
    body(); fs(ctx, gold, HAT_LW);
    shadeRight(ctx, body, 0.34, 0.68, 0.12, 0.2);
    // red band with gems
    const band = () => { ctx.beginPath(); ctx.moveTo(-0.33, -0.12); ctx.quadraticCurveTo(0, -0.07, 0.33, -0.12); ctx.lineTo(0.34, -0.02); ctx.quadraticCurveTo(0, 0.05, -0.34, -0.02); ctx.closePath(); };
    band(); fs(ctx, red, DET_LW);
    for (let i = -3; i <= 3; i++) { poly(ctx, [[i * 0.085, -0.07], [i * 0.085 + 0.02, -0.04], [i * 0.085, -0.01], [i * 0.085 - 0.02, -0.04]]); fs(ctx, '#F5D060', 0); }
    // red jewel centre
    ell(ctx, 0, -0.27, 0.05, 0.065); fs(ctx, red, DET_LW);
    ctx.beginPath(); ctx.moveTo(0, -0.46); ctx.lineTo(0.03, -0.3); stroke(ctx, DET_LW * 0.7, goldD);
    body(); stroke(ctx, HAT_LW);
  };

  H.tanjak = (ctx) => {
    const HAT_LW = K * 0.45; // songket cloth: finer ink than rigid hats (measured on mal735/mal590)
    const red = '#AE2C3A', redD = '#8D1D2A', redL = '#B93242', gold = '#E0B030';
    const dots = (clipFn, x0, y0, x1, y1, step) => {
      ctx.save(); clipFn(); ctx.clip(); ctx.fillStyle = gold;
      for (let j = 0; y0 + j * step < y1; j++) for (let i = 0; x0 + i * step < x1; i++) {
        const x = x0 + i * step + (j % 2) * step / 2, y = y0 + j * step;
        poly(ctx, [[x, y - 0.014], [x + 0.01, y], [x, y + 0.014], [x - 0.01, y]]); ctx.fill();
      }
      ctx.restore();
    };
    // back-right leaf (darkest)
    const Bk = () => { ctx.beginPath(); ctx.moveTo(0.0, -0.3); ctx.bezierCurveTo(0.05, -0.5, 0.25, -0.62, 0.42, -0.64); ctx.bezierCurveTo(0.47, -0.5, 0.42, -0.36, 0.4, -0.24); ctx.closePath(); };
    // tall left sail
    const L = () => { ctx.beginPath(); ctx.moveTo(-0.42, -0.22); ctx.bezierCurveTo(-0.48, -0.5, -0.3, -0.78, -0.07, -0.88); ctx.bezierCurveTo(-0.07, -0.66, -0.0, -0.45, 0.12, -0.24); ctx.closePath(); };
    // front-right leaf
    const F = () => { ctx.beginPath(); ctx.moveTo(-0.05, -0.24); ctx.bezierCurveTo(0.02, -0.36, 0.18, -0.48, 0.34, -0.52); ctx.bezierCurveTo(0.42, -0.42, 0.42, -0.31, 0.38, -0.24); ctx.closePath(); };
    Bk(); fs(ctx, redD, HAT_LW); dots(Bk, 0, -0.64, 0.5, -0.24, 0.06);
    L(); fs(ctx, red, HAT_LW); dots(L, -0.5, -0.88, 0.15, -0.24, 0.065);
    ctx.beginPath(); ctx.moveTo(-0.4, -0.26); ctx.bezierCurveTo(-0.45, -0.5, -0.28, -0.73, -0.09, -0.82); stroke(ctx, DET_LW * 0.7, gold);
    F(); fs(ctx, redL, HAT_LW); dots(F, -0.05, -0.52, 0.45, -0.24, 0.06);
    ctx.beginPath(); ctx.moveTo(-0.02, -0.28); ctx.bezierCurveTo(0.05, -0.38, 0.18, -0.46, 0.31, -0.49); stroke(ctx, DET_LW * 0.7, gold);
    // songket headband, slightly tilted, gold edge lines
    ctx.save(); ctx.rotate(0.05);
    const band = () => { ctx.beginPath(); ctx.moveTo(-0.5, -0.27); ctx.quadraticCurveTo(0, -0.09, 0.5, -0.27); ctx.lineTo(0.48, -0.03); ctx.quadraticCurveTo(0, 0.15, -0.48, -0.03); ctx.closePath(); };
    band(); fs(ctx, red, HAT_LW); dots(band, -0.5, -0.27, 0.5, 0.04, 0.05);
    shadeRight(ctx, band, 0.5, 1.0, 0.12, 0.22);
    ctx.beginPath(); ctx.moveTo(-0.49, -0.255); ctx.quadraticCurveTo(0, -0.08, 0.49, -0.255); stroke(ctx, DET_LW * 0.75, gold);
    ctx.beginPath(); ctx.moveTo(-0.47, -0.045); ctx.quadraticCurveTo(0, 0.13, 0.47, -0.045); stroke(ctx, DET_LW * 0.75, gold);
    band(); stroke(ctx, HAT_LW);
    ctx.restore();
  };

  H.tyrolean = (ctx) => {
    const brim = () => { ctx.beginPath(); ctx.moveTo(-0.57, -0.1); ctx.bezierCurveTo(-0.55, -0.2, -0.3, -0.2, -0.12, -0.2); ctx.lineTo(0.12, -0.2); ctx.bezierCurveTo(0.3, -0.2, 0.55, -0.2, 0.57, -0.1); ctx.bezierCurveTo(0.45, 0.0, 0.25, 0.02, 0, 0.02); ctx.bezierCurveTo(-0.25, 0.02, -0.45, 0.0, -0.57, -0.1); ctx.closePath(); };
    const crown = () => { ctx.beginPath(); ctx.moveTo(-0.35, -0.16); ctx.bezierCurveTo(-0.37, -0.3, -0.33, -0.45, -0.2, -0.5); ctx.quadraticCurveTo(-0.08, -0.52, 0, -0.45); ctx.quadraticCurveTo(0.08, -0.52, 0.2, -0.5); ctx.bezierCurveTo(0.33, -0.45, 0.37, -0.3, 0.35, -0.16); ctx.quadraticCurveTo(0, -0.1, -0.35, -0.16); ctx.closePath(); };
    // big feather behind the crown, right
    ctx.beginPath(); ctx.moveTo(0.16, -0.33); ctx.bezierCurveTo(0.28, -0.58, 0.52, -0.76, 0.7, -0.84); ctx.bezierCurveTo(0.82, -0.7, 0.68, -0.42, 0.34, -0.28); ctx.closePath(); fs(ctx, '#E5E1D5', HAT_LW * 0.8);
    ctx.beginPath(); ctx.moveTo(0.26, -0.32); ctx.quadraticCurveTo(0.5, -0.55, 0.7, -0.78); stroke(ctx, DET_LW * 0.45, '#A9A595');
    brim(); fs(ctx, '#2F5D3A', HAT_LW);
    shadeRight(ctx, brim, 0.57, 1.14, 0.12, 0.22);
    crown(); fs(ctx, '#376F43', HAT_LW);
    shadeRight(ctx, crown, 0.37, 0.74, 0.12, 0.22);
    const band = () => { ctx.beginPath(); ctx.moveTo(-0.355, -0.25); ctx.quadraticCurveTo(0, -0.19, 0.355, -0.25); ctx.lineTo(0.35, -0.16); ctx.quadraticCurveTo(0, -0.1, -0.35, -0.16); ctx.closePath(); };
    band(); fs(ctx, '#BF1D26', DET_LW);
    ctx.beginPath(); ctx.arc(0.3, -0.19, 0.035, 0, 7); fs(ctx, '#E9B82C', DET_LW * 0.8);
    crown(); stroke(ctx, HAT_LW);
  };

  H.bicorne = (ctx) => {
    const hat = () => { ctx.beginPath(); ctx.moveTo(-0.66, -0.02); ctx.bezierCurveTo(-0.66, -0.3, -0.5, -0.5, -0.25, -0.62); ctx.quadraticCurveTo(0.05, -0.77, 0.3, -0.75); ctx.bezierCurveTo(0.5, -0.66, 0.68, -0.35, 0.7, -0.04); ctx.bezierCurveTo(0.4, -0.2, -0.4, -0.2, -0.66, -0.02); ctx.closePath(); };
    hat(); fs(ctx, '#17151A', HAT_LW);
    shadeRight(ctx, hat, 0.7, 1.36, 0.1, 0.3);
    // gold trim along the front-left edge
    ctx.save(); hat(); ctx.clip();
    ctx.beginPath(); ctx.moveTo(-0.63, -0.04); ctx.bezierCurveTo(-0.63, -0.3, -0.48, -0.48, -0.24, -0.59); ctx.quadraticCurveTo(0.02, -0.73, 0.2, -0.72); stroke(ctx, 0.05, '#E0B030');
    ctx.restore();
    // cockade
    ctx.beginPath(); ctx.arc(0.04, -0.5, 0.085, 0, 7); fs(ctx, '#C81D1E', DET_LW * 0.6);
    ctx.beginPath(); ctx.arc(0.04, -0.5, 0.058, 0, 7); fs(ctx, '#E5E5E5', 0);
    ctx.beginPath(); ctx.arc(0.04, -0.5, 0.035, 0, 7); fs(ctx, '#17151A', 0);
    hat(); stroke(ctx, HAT_LW);
  };

  /* hat draw: ctx must be in unit space at the seat; `scale` extra scale. */
  B.drawHat = function (ctx, kind, scale) {
    const f = H[kind]; if (!f) return;
    ctx.save(); if (scale && scale !== 1) ctx.scale(scale, scale); f(ctx); ctx.restore();
  };
  B.hatKinds = Object.keys(H);

  /* ------------------------------------------------------------------ WEAPONS
   * local frame: hand knob centre at the origin, blade points to +x, +y = down. */
  function bladeShape(o) {
    const N = 48, Lp = [], Rp = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N, x = o.x0 + s * o.len;
      let yc = (o.curve || 0) * s * s * o.len;
      if (o.luk) yc += o.wave * Math.sin(Math.PI * o.luk * s) * (0.25 + 0.75 * Math.min(1, s * 4));
      let w = o.w0 + (o.w1 - o.w0) * s;
      if (s > 0.9) w *= Math.max(o.tipW === undefined ? 0.2 : o.tipW, 1 - Math.pow((s - 0.9) / 0.1, 1.6));
      Lp.push([x, yc - w / 2]); Rp.push([x, yc + w / 2]);
    }
    return { L: Lp, R: Rp };
  }
  function bladePath(ctx, sh, k) {
    k = k === undefined ? 1 : k;
    ctx.beginPath();
    sh.L.forEach((p, i) => { const q = sh.R[i]; const yc = (p[1] + q[1]) / 2; const y = yc + (p[1] - yc) * k; i ? ctx.lineTo(p[0], y) : ctx.moveTo(p[0], y); });
    for (let i = sh.R.length - 1; i >= 0; i--) { const p = sh.L[i], q = sh.R[i]; const yc = (p[1] + q[1]) / 2; ctx.lineTo(q[0], yc + (q[1] - yc) * k); }
    ctx.closePath();
  }
  function drawBlade(ctx, o) {
    const sh = bladeShape(o);
    bladePath(ctx, sh, 1); ctx.fillStyle = o.edge || '#F0F2F7'; ctx.fill();
    bladePath(ctx, sh, o.midK || 0.5); ctx.fillStyle = o.mid || '#AEB6C8'; ctx.fill();
    bladePath(ctx, sh, 1); stroke(ctx, WEP_LW);
  }
  let KNOB = null;
  function knob(ctx, col, ring) {
    col = KNOB || col;
    if (ring) { // gold ring guard loop below-behind the knob
      ctx.beginPath(); ctx.arc(0.0, 0.125, 0.065, 0, Math.PI * 2); stroke(ctx, 0.03 + 2 * DET_LW * 0.6);
      ctx.beginPath(); ctx.arc(0.0, 0.125, 0.065, 0, Math.PI * 2); stroke(ctx, 0.03, '#E8B73A');
    }
    ctx.beginPath(); ctx.arc(0, 0, 0.1, 0, Math.PI * 2); fs(ctx, col, DET_LW);
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 0.1, 0, Math.PI * 2); ctx.clip(); // cel crescent on the knob
    ctx.beginPath(); ctx.arc(0, 0, 0.12, 0, Math.PI * 2); ctx.arc(0, -0.035, 0.12, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fill('evenodd'); ctx.restore();
    ctx.beginPath(); ctx.arc(0, 0, 0.1, 0, Math.PI * 2); stroke(ctx, DET_LW);
  }
  function guardBar(ctx, x, h, col) {
    ctx.beginPath(); ctx.roundRect(x - 0.022, -h / 2, 0.044, h, 0.02); fs(ctx, col || '#E8B73A', DET_LW * 0.7);
  }

  const W = {};
  W.cutlass = (ctx) => {
    drawBlade(ctx, { x0: 0.06, len: 0.8, w0: 0.14, w1: 0.145, curve: 0.1 });
    guardBar(ctx, 0.07, 0.2); knob(ctx, '#E87F1E', true);
  };
  W.sabre = (ctx) => {
    drawBlade(ctx, { x0: 0.06, len: 0.93, w0: 0.1, w1: 0.09, curve: 0.07 });
    guardBar(ctx, 0.07, 0.2); knob(ctx, '#D8352A', true);
  };
  W.rapier = (ctx, w) => {
    drawBlade(ctx, { x0: 0.1, len: 0.85, w0: 0.05, w1: 0.03, curve: 0, tipW: 0.3 });
    // cup guard
    const gc = (w && w.guard) || '#C8CEDA';
    ctx.beginPath(); ctx.moveTo(0.04, -0.14); ctx.quadraticCurveTo(0.2, 0, 0.04, 0.14); ctx.quadraticCurveTo(0.09, 0, 0.04, -0.14); ctx.closePath(); fs(ctx, gc, DET_LW);
    ctx.beginPath(); ctx.roundRect(0.075, -0.17, 0.035, 0.34, 0.015); fs(ctx, gc, DET_LW * 0.8);
    for (const yy of [-0.18, 0.18]) { ctx.beginPath(); ctx.arc(0.092, yy, 0.026, 0, 7); fs(ctx, '#E5E5E5', DET_LW * 0.8); }
    knob(ctx, '#E8A81E', false);
  };
  W.katana = (ctx) => {
    // wrapped hilt behind the hand
    ctx.beginPath(); ctx.roundRect(-0.3, -0.035, 0.37, 0.07, 0.03); fs(ctx, '#1F2D63', DET_LW);
    ctx.save(); ctx.beginPath(); ctx.roundRect(-0.3, -0.035, 0.37, 0.07, 0.03); ctx.clip();
    ctx.strokeStyle = '#E5E5E5'; ctx.lineWidth = 0.012;
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(-0.28 + i * 0.04, -0.04); ctx.lineTo(-0.26 + i * 0.04, 0.04); ctx.stroke(); }
    ctx.restore();
    drawBlade(ctx, { x0: 0.1, len: 0.9, w0: 0.07, w1: 0.06, curve: -0.06, tipW: 0.25 });
    ctx.beginPath(); ctx.ellipse(0.09, 0, 0.022, 0.085, 0, 0, Math.PI * 2); fs(ctx, '#C9A24A', DET_LW);
    knob(ctx, '#C23A2A', false);
  };
  W.keris = (ctx) => {
    // carved wooden hilt (curved end) behind the hand
    ctx.beginPath(); ctx.moveTo(-0.07, -0.05); ctx.quadraticCurveTo(-0.2, -0.06, -0.21, 0.01); ctx.quadraticCurveTo(-0.22, 0.09, -0.15, 0.09); ctx.quadraticCurveTo(-0.08, 0.09, -0.07, 0.05); ctx.closePath(); fs(ctx, '#7A4A22', DET_LW);
    drawBlade(ctx, { x0: 0.14, len: 0.9, w0: 0.1, w1: 0.075, wave: 0.04, luk: 5, tipW: 0.2, edge: '#EEF0F5', mid: '#A9B2C6' });
    // flared base (ganja)
    ctx.beginPath(); ctx.moveTo(0.05, -0.085); ctx.lineTo(0.17, -0.06); ctx.lineTo(0.18, 0.07); ctx.lineTo(0.05, 0.085); ctx.closePath(); fs(ctx, '#9AA2B6', DET_LW);
    ctx.beginPath(); ctx.moveTo(0.1, -0.05); ctx.lineTo(0.1, 0.05); stroke(ctx, DET_LW * 0.6, '#4C5468');
    knob(ctx, '#E8B32A', false);
  };
  W.bambu = (ctx) => {
    const x0 = -0.3, x1 = 0.88, w = 0.07, tipX = 0.7;
    const shaft = () => { ctx.beginPath(); ctx.moveTo(x0, -w / 2); ctx.lineTo(tipX, -w / 2); ctx.quadraticCurveTo(tipX + 0.1, -w / 2 + 0.005, x1, 0.0); ctx.quadraticCurveTo(tipX + 0.1, w / 2 - 0.005, tipX, w / 2); ctx.lineTo(x0, w / 2); ctx.closePath(); };
    shaft(); ctx.fillStyle = '#D2DB66'; ctx.fill();
    ctx.save(); shaft(); ctx.clip(); ctx.fillStyle = '#9DB535'; ctx.fillRect(x0, -w * 0.22, 1.3, w * 0.62); ctx.restore();
    // nodes
    for (const nx of [-0.16, 0.14, 0.42]) { ctx.beginPath(); ctx.roundRect(nx - 0.012, -w / 2 - 0.012, 0.024, w + 0.024, 0.01); fs(ctx, '#6F8A25', DET_LW * 0.7); }
    // split tip
    ctx.beginPath(); ctx.moveTo(0.76, 0); ctx.lineTo(x1 - 0.005, 0); stroke(ctx, DET_LW * 0.55, '#4F6418');
    shaft(); stroke(ctx, WEP_LW);
    knob(ctx, '#C97A2A', false);
  };
  B.weaponKinds = Object.keys(W);
  B.weaponInfo = { cutlass: { len: 0.83 }, sabre: { len: 0.97 }, rapier: { len: 0.95 }, katana: { len: 1.0 }, keris: { len: 0.88 }, bambu: { len: 0.88 } };
  B.drawWeaponLocal = function (ctx, kind, w) { const f = W[kind]; KNOB = (w && w.knob) || null; if (f) f(ctx, w); KNOB = null; };

  /* ------------------------------------------------------------------ PROPS (unit = s, origin = ground centre) */
  const P = {};
  P.indomie = (ctx, o) => {
    const ph = o.steam || 0;
    ell(ctx, 0.02, 0.02, 0.5, 0.075); ctx.fillStyle = 'rgba(15,15,30,0.33)'; ctx.fill();
    const bowl = () => { ctx.beginPath(); ctx.moveTo(-0.5, -0.36); ctx.bezierCurveTo(-0.5, -0.04, -0.3, 0.0, 0, 0.0); ctx.bezierCurveTo(0.3, 0.0, 0.5, -0.04, 0.5, -0.36); ctx.closePath(); };
    bowl(); fs(ctx, '#E65A2B', 0.036);
    shadeRight(ctx, bowl, 0.5, 1, 0.14, 0.22);
    // yellow stripe on the bowl
    ctx.save(); bowl(); ctx.clip(); ctx.fillStyle = '#F7D13F'; ctx.fillRect(-0.6, -0.2, 1.2, 0.05); ctx.restore();
    bowl(); stroke(ctx, 0.036);
    // rim + noodles
    ell(ctx, 0, -0.36, 0.5, 0.13); fs(ctx, '#F3F0EA', 0.036);
    ell(ctx, 0, -0.355, 0.44, 0.1); fs(ctx, '#F4C842', 0.02);
    ctx.save(); ell(ctx, 0, -0.355, 0.44, 0.1); ctx.clip();
    ctx.strokeStyle = '#D69A22'; ctx.lineWidth = 0.014; ctx.lineCap = 'round';
    for (let r = 0; r < 5; r++) { ctx.beginPath(); for (let i = 0; i <= 24; i++) { const x = -0.44 + i * 0.037, y = -0.43 + r * 0.04 + Math.sin(i * 0.9 + r * 1.7) * 0.018; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); }
    ctx.restore();
    // egg + green onion
    ell(ctx, 0.12, -0.37, 0.15, 0.07, -0.1); fs(ctx, '#F4F1EA', 0.02);
    ell(ctx, 0.13, -0.375, 0.05, 0.03, -0.1); fs(ctx, '#F2A81D', 0.012);
    [[-0.2, -0.33], [-0.1, -0.39], [-0.28, -0.38], [0.3, -0.33], [-0.02, -0.31]].forEach((p) => { ell(ctx, p[0], p[1], 0.022, 0.012, 0.4); ctx.fillStyle = '#4C9B3A'; ctx.fill(); });
    if (o.steam !== undefined) {
      for (let k = 0; k < 3; k++) {
        const bx = -0.2 + k * 0.2; ctx.beginPath();
        for (let i = 0; i <= 20; i++) { const u = i / 20, y = -0.46 - u * 0.4, x = bx + Math.sin(u * 6 + ph * 3 + k) * 0.04 * (0.3 + u); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.strokeStyle = 'rgba(240,244,255,' + (0.5 * (1 - 0.3 * k * 0.5)) + ')'; ctx.lineWidth = 0.035; ctx.lineCap = 'round'; ctx.stroke();
      }
    }
  };
  P.rendang = (ctx, o) => {
    ell(ctx, 0.02, 0.03, 0.56, 0.12); ctx.fillStyle = 'rgba(15,15,30,0.33)'; ctx.fill();
    ell(ctx, 0, -0.06, 0.55, 0.2); fs(ctx, '#EDEDF2', 0.036);
    ell(ctx, 0, -0.07, 0.4, 0.145); fs(ctx, '#D7D9E4', 0.016);
    shadeRight(ctx, () => ell(ctx, 0, -0.06, 0.55, 0.2), 0.55, 1.1, 0.12, 0.14);
    // rice mound
    ctx.beginPath(); ctx.moveTo(-0.36, -0.07); ctx.bezierCurveTo(-0.34, -0.25, -0.1, -0.27, -0.06, -0.08); ctx.quadraticCurveTo(-0.2, -0.02, -0.36, -0.07); ctx.closePath(); fs(ctx, '#F5F1E8', 0.026);
    for (const p of [[-0.26, -0.15], [-0.18, -0.19], [-0.14, -0.11], [-0.28, -0.09]]) { ell(ctx, p[0], p[1], 0.02, 0.011, 0.5); ctx.fillStyle = '#DAD3C2'; ctx.fill(); }
    // beef chunks
    const ch = [[0.08, -0.14, 0.11, 0.075, 0.2], [0.22, -0.1, 0.1, 0.07, -0.3], [0.04, -0.05, 0.09, 0.06, 0.1], [0.19, -0.2, 0.09, 0.06, 0.5]];
    for (const c of ch) {
      ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(c[4]); ctx.beginPath(); ctx.roundRect(-c[2], -c[3], c[2] * 2, c[3] * 2, 0.04); fs(ctx, '#5A2D14', 0.022);
      ctx.beginPath(); ctx.roundRect(-c[2] * 0.7, -c[3] * 0.8, c[2] * 1.2, c[3] * 0.7, 0.03); ctx.fillStyle = '#7B4524'; ctx.fill(); ctx.restore();
    }
    for (const p of [[0.3, -0.04], [0.12, -0.02], [0.28, -0.17]]) { ell(ctx, p[0], p[1], 0.018, 0.01); ctx.fillStyle = '#8A4A1E'; ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(0.0, -0.06, 0.4, 0.145, 0, 0.1, Math.PI * 0.95); ctx.strokeStyle = 'rgba(255,255,255,0.0)'; ctx.stroke();
  };
  P.sack = (ctx, o) => {
    ell(ctx, 0.04, 0.02, 0.5, 0.09); ctx.fillStyle = 'rgba(15,15,30,0.33)'; ctx.fill();
    const sk = () => { ctx.beginPath(); ctx.moveTo(-0.14, -0.78); ctx.bezierCurveTo(-0.3, -0.6, -0.46, -0.4, -0.44, -0.12); ctx.bezierCurveTo(-0.44, 0.0, -0.3, 0.02, 0, 0.02); ctx.bezierCurveTo(0.3, 0.02, 0.44, 0.0, 0.44, -0.12); ctx.bezierCurveTo(0.46, -0.4, 0.3, -0.6, 0.14, -0.78); ctx.closePath(); };
    sk(); fs(ctx, '#C9A35A', 0.034);
    shadeRight(ctx, sk, 0.46, 0.92, 0.14, 0.2);
    ctx.save(); sk(); ctx.clip(); ctx.strokeStyle = 'rgba(120,80,30,0.45)'; ctx.lineWidth = 0.012;
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(-0.45, -0.7 + i * 0.09); ctx.lineTo(0.45, -0.7 + i * 0.09); ctx.stroke(); }
    ctx.restore(); sk(); stroke(ctx, 0.034);
    // frilled neck + tie
    ctx.beginPath(); ctx.moveTo(-0.17, -0.78); ctx.quadraticCurveTo(-0.28, -0.9, -0.14, -0.88); ctx.quadraticCurveTo(0, -0.97, 0.14, -0.88); ctx.quadraticCurveTo(0.28, -0.9, 0.17, -0.78); ctx.closePath(); fs(ctx, '#C9A35A', 0.03);
    ctx.beginPath(); ctx.roundRect(-0.17, -0.8, 0.34, 0.05, 0.02); fs(ctx, '#7A4A22', 0.022);
    // label
    ctx.beginPath(); ctx.roundRect(-0.25, -0.52, 0.5, 0.34, 0.03); fs(ctx, '#F2EBD6', 0.026);
    ell(ctx, -0.12, -0.35, 0.07, 0.07); fs(ctx, '#C8302A', 0.018);
    ctx.beginPath(); ctx.moveTo(-0.12, -0.42); ctx.lineTo(-0.1, -0.47); stroke(ctx, 0.018, '#3E8A2E');
    ctx.strokeStyle = '#3A2A1A'; ctx.lineWidth = 0.022; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -0.4); ctx.lineTo(0.18, -0.4); ctx.moveTo(0, -0.32); ctx.lineTo(0.14, -0.32); ctx.stroke();
    // spilled peppercorns
    for (let i = 0; i < 12; i++) { const a = i * 2.399, r = 0.05 + (i % 5) * 0.035; ell(ctx, 0.42 + Math.cos(a) * r * 1.2, 0.0 + Math.abs(Math.sin(a)) * r * 0.35, 0.026, 0.022); fs(ctx, '#2B2119', 0.01); }
  };
  B.propKinds = Object.keys(P);
  B.drawPropLocal = function (ctx, kind, o) { const f = P[kind]; if (f) f(ctx, o || {}); };
})();
