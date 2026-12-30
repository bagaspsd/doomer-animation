/* engine2/ball_flags.js  [agent BALL]  Vector flags for CB2.ball.
 * Every flag is a list of polygons in FLAG SPACE (unit = ball diameter, origin = ball centre, +y down),
 * densified, warped on the ball (stripes bow: middle lowest, dy = -0.22 x^2 in units of d) and rotated by `rot`.
 * True vector (no textures): no aliasing at any zoom. Adjacent stripes are painted OVER a base colour (no seams).
 * Palette = measured pixels (study/ART.md 1.9).
 */
(function () {
  const CB2 = (window.CB2 = window.CB2 || {});
  const B = (CB2.ball = CB2.ball || {});

  const WHITE = '#E5E5E5';
  const COL = {
    ID: { red: '#E3283A', white: WHITE },
    NL: { red: '#A01925', white: '#E7E6E7', blue: '#1E3C79' },
    UK: { red: '#B00E27', white: '#DFE0DF', blue: '#001B5A' },
    PT: { red: '#E80000', green: '#015702', gold: '#F1CC1B' },
    JP: { red: '#BC002D', white: WHITE },
    MY: { red: '#B80001', white: '#E0E2E4', blue: '#010060', gold: '#F2B22D' },
    SG: { red: '#E93B45', white: WHITE },
    IT: { green: '#00703C', white: '#E5E4E5', red: '#BA1D22' },
    FR: { blue: '#021D48', white: '#E0E0E0', red: '#C81D1E' },
    ES: { red: '#BE1E2D', yellow: '#DCA200' },
    AT: { red: '#BF1D26', white: '#E7E6E7' },
  };
  B.flagColors = COL;

  const BOW = 0.22;
  const H6 = 0.195; // a third of the flag window (window is ~1.17 d tall in the references)

  // ---- polygon helpers (flag space) ----
  function dens(pts, maxSeg) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxSeg));
      for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    return out;
  }
  const rectP = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  function circP(cx, cy, r, n) {
    n = n || 40;
    const p = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    return p;
  }
  function starP(cx, cy, R, r, n, rot) {
    const p = [];
    for (let i = 0; i < n * 2; i++) {
      const a = rot + (i * Math.PI) / n, rr = i % 2 ? r : R;
      p.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    return p;
  }
  function bandP(x0, y0, x1, y1, w) { // thick segment
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = (-dy / L) * w / 2, ny = (dx / L) * w / 2;
    return [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]];
  }

  function makeG(ctx, rot, off) {
    const c = Math.cos(rot), s = Math.sin(rot), ox = (off && off.x) || 0, oy = (off && off.y) || 0;
    const warp = (x, y) => { x += ox; y += oy; const yy = y - BOW * x * x; return [x * c - yy * s, x * s + yy * c]; };
    const g = {
      fill(pts, col) {
        const d = dens(pts, 0.035);
        ctx.beginPath();
        for (let i = 0; i < d.length; i++) {
          const w = warp(d[i][0], d[i][1]);
          if (i) ctx.lineTo(w[0], w[1]); else ctx.moveTo(w[0], w[1]);
        }
        ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      },
      rect(x0, y0, x1, y1, col) { g.fill(rectP(x0, y0, x1, y1), col); },
      circle(cx, cy, r, col) { g.fill(circP(cx, cy, r), col); },
      star(cx, cy, R, r, n, rt, col) { g.fill(starP(cx, cy, R, r, n, rt), col); },
      band(x0, y0, x1, y1, w, col) { g.fill(bandP(x0, y0, x1, y1, w), col); },
    };
    return g;
  }

  const F = {};
  F.ID = (g, k) => { g.rect(-1.2, -1.2, 1.2, 1.2, k.white); g.rect(-1.2, -1.2, 1.2, 0, k.red); };
  F.NL = (g, k) => {
    g.rect(-1.2, -1.2, 1.2, 1.2, k.white);
    g.rect(-1.2, -1.2, 1.2, -H6, k.red);
    g.rect(-1.2, H6, 1.2, 1.2, k.blue);
  };
  F.PT = (g, k) => {
    g.rect(-1.2, -1.2, 1.2, 1.2, k.red);
    g.rect(-1.2, -1.2, -0.12, 1.2, k.green);
    g.circle(-0.12, 0, 0.19, k.gold);
    g.circle(-0.12, 0, 0.17, k.red);
    g.circle(-0.12, 0, 0.145, k.gold);
    g.circle(-0.12, 0, 0.128, k.red);
    g.rect(-0.2, -0.105, -0.04, 0.04, '#E5E5E5');
    g.fill([[-0.2, 0.0], [-0.04, 0.0], [-0.04, 0.05], [-0.12, 0.13], [-0.2, 0.05]], '#E5E5E5');
    g.rect(-0.185, -0.09, -0.055, 0.03, '#1B3F94');
    g.fill([[-0.185, 0.0], [-0.055, 0.0], [-0.055, 0.045], [-0.12, 0.11], [-0.185, 0.045]], '#1B3F94');
    for (const p of [[-0.155, -0.04], [-0.085, -0.04], [-0.12, 0.0], [-0.155, 0.04], [-0.085, 0.04]]) g.circle(p[0], p[1], 0.017, '#E5E5E5');
  };
  F.JP = (g, k) => { g.rect(-1.2, -1.2, 1.2, 1.2, k.white); g.circle(0, 0, 0.34, k.red); };
  F.MY = (g, k) => {
    g.rect(-1.2, -1.2, 1.2, 1.2, k.white);
    const h = 1.05 / 14, top = -0.49; // measured mal228: pitch 0.084 d, canton ends at the ball centre line
    for (let i = 0; i < 14; i += 2) g.rect(-1.2, i === 0 ? -1.2 : top + i * h, 1.2, top + (i + 1) * h, k.red);
    g.rect(-1.2, -1.2, 0.0, top + 8 * h, k.blue);
    g.circle(-0.37, -0.085, 0.088, k.gold);
    g.circle(-0.34, -0.115, 0.077, k.blue);
    g.star(-0.21, -0.245, 0.118, 0.052, 14, -Math.PI / 2, k.gold);
  };
  F.SG = (g, k) => {
    g.rect(-1.2, -1.2, 1.2, 1.2, k.white); g.rect(-1.2, -1.2, 1.2, 0, k.red);
    g.circle(-0.3, -0.26, 0.13, k.white); g.circle(-0.255, -0.26, 0.112, k.red);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      g.star(-0.14 + Math.cos(a) * 0.085, -0.26 + Math.sin(a) * 0.085, 0.034, 0.014, 5, -Math.PI / 2, k.white);
    }
  };
  F.IT = (g, k) => {
    g.rect(-1.2, -1.2, 1.2, 1.2, k.white);
    g.rect(-1.2, -1.2, -H6, 1.2, k.green);
    g.rect(H6, -1.2, 1.2, 1.2, k.red);
  };
  F.FR = (g, k) => {
    g.rect(-1.2, -1.2, 1.2, 1.2, k.white);
    g.rect(-1.2, -1.2, -H6, 1.2, k.blue);
    g.rect(H6, -1.2, 1.2, 1.2, k.red);
  };
  F.ES = (g, k) => {
    g.rect(-1.2, -1.2, 1.2, 1.2, k.yellow);
    g.rect(-1.2, -1.2, 1.2, -0.25, k.red);
    g.rect(-1.2, 0.25, 1.2, 1.2, k.red);
  };
  F.AT = (g, k) => {
    g.rect(-1.2, -1.2, 1.2, 1.2, k.white);
    g.rect(-1.2, -1.2, 1.2, -H6, k.red);
    g.rect(-1.2, H6, 1.2, 1.2, k.red);
  };
  F.UK = (g, k) => {
    const cx = -0.2, cy = 0.0, e = 2.2, sl = 0.62; // cross centre measured on mal250 (-0.176 d, 0); diagonal slope
    g.rect(-1.5, -1.5, 1.5, 1.5, k.blue);
    const arm = (dx, dy, w, col, off) => { // band from the cross centre towards a corner, optional perpendicular offset
      const L = Math.hypot(dx, dy), nx = (-dy / L) * off, ny = (dx / L) * off;
      g.band(cx + nx, cy + ny, cx + nx + dx * e, cy + ny + dy * e, w, col);
    };
    const arms = [[-1, -sl], [1, sl], [1, -sl], [-1, sl]];
    for (const a of arms) arm(a[0], a[1], 0.15, k.white, 0);
    // counter-changed thin red saltire: opposite arms offset to opposite sides (180 deg symmetry)
    arm(-1, -sl, 0.06, k.red, 0.045); arm(1, sl, 0.06, k.red, 0.045);
    arm(1, -sl, 0.06, k.red, 0.045); arm(-1, sl, 0.06, k.red, 0.045);
    g.rect(-1.6, cy - 0.1, 1.6, cy + 0.1, k.white);
    g.rect(cx - 0.1, -1.6, cx + 0.1, 1.6, k.white);
    g.rect(-1.6, cy - 0.06, 1.6, cy + 0.06, k.red);
    g.rect(cx - 0.06, -1.6, cx + 0.06, 1.6, k.red);
  };

  B.flags = {
    names: Object.keys(F),
    draw(ctx, name, rot, off) { // caller sets up unit space + clip; off = {x,y} flag offset in units of d
      const f = F[name] || F.ID;
      f(makeG(ctx, rot || 0, off), COL[name] || COL.ID);
    },
  };
})();
