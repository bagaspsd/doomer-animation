// Crisp vector flags rendered to 512x512 textures (then wrapped over the sphere by ball.js)
(function () {
  const CB = window.CB;
  const S = 512, K = 2;
  const star = (ctx, cx, cy, ro, ri, n, fill, rot = -Math.PI / 2) => {
    ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, a = rot + i * Math.PI / n; ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  };
  const crescent = (ctx, cx, cy, r, fill, bg, off = 0.28) => {
    ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx + r * off * 1.4, cy, r * 0.82, 0, 7); ctx.fill();
  };
  const F = {
    ID(c) { c.fillStyle = '#E8112D'; c.fillRect(0, 0, S, S / 2); c.fillStyle = '#FFFFFF'; c.fillRect(0, S / 2, S, S / 2); },
    NL(c) { const h = S / 3; ['#AE1C28', '#FFFFFF', '#21468B'].forEach((k, i) => { c.fillStyle = k; c.fillRect(0, i * h, S, h + 1); }); },
    PT(c) {
      c.fillStyle = '#046A38'; c.fillRect(0, 0, S * 0.4, S); c.fillStyle = '#DA291C'; c.fillRect(S * 0.4, 0, S * 0.6, S);
      const cx = S * 0.4, cy = S / 2;
      c.fillStyle = '#FFD21F'; c.beginPath(); c.arc(cx, cy, 92, 0, 7); c.fill(); c.strokeStyle = '#8a1a10'; c.lineWidth = 8; c.stroke();
      c.strokeStyle = '#E5A800'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, 70, 0, 7); c.stroke();
      c.fillStyle = '#DA291C'; c.beginPath(); c.moveTo(cx - 46, cy - 54); c.lineTo(cx + 46, cy - 54); c.lineTo(cx + 46, cy + 12); c.quadraticCurveTo(cx + 46, cy + 62, cx, cy + 74); c.quadraticCurveTo(cx - 46, cy + 62, cx - 46, cy + 12); c.closePath(); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 7; c.stroke();
      c.fillStyle = '#fff'; c.fillRect(cx - 24, cy - 32, 48, 52); c.fillStyle = '#21468B'; for (const [dx, dy] of [[0, -20], [-12, 0], [12, 0], [0, 8], [0, -6]]) { c.beginPath(); c.arc(cx + dx, cy + dy + 2, 6, 0, 7); c.fill(); }
    },
    JP(c) { c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, S, S); c.fillStyle = '#BC002D'; c.beginPath(); c.arc(S / 2, S / 2, S * 0.3, 0, 7); c.fill(); },
    MY(c) {
      const h = S / 14; for (let i = 0; i < 14; i++) { c.fillStyle = i % 2 ? '#FFFFFF' : '#CC0001'; c.fillRect(0, i * h, S, h + 1); }
      c.fillStyle = '#010066'; c.fillRect(0, 0, S * 0.5, h * 8);
      crescent(c, 108, h * 4, 66, '#FFCC00', '#010066'); star(c, 150, h * 4, 54, 24, 14, '#FFCC00');
    },
    SG(c) {
      c.fillStyle = '#EF3340'; c.fillRect(0, 0, S, S / 2); c.fillStyle = '#FFFFFF'; c.fillRect(0, S / 2, S, S / 2);
      crescent(c, 190, 128, 84, '#fff', '#EF3340', 0.34);
      const cx = 350, cy = 128, R = 60; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; star(c, cx + Math.cos(a) * R, cy + Math.sin(a) * R + 2, 32, 13, 5, '#fff', a); }
    },
  };
  const cache = {};
  CB.flagTex = function (code) {
    if (cache[code]) return cache[code];
    const cv = document.createElement('canvas'); cv.width = cv.height = S * K; const c = cv.getContext('2d'); c.scale(K, K); c.imageSmoothingQuality = 'high'; (F[code] || F.ID)(c);
    return (cache[code] = cv);
  };
  CB.flagMain = { ID: '#E8112D', NL: '#AE1C28', PT: '#DA291C', JP: '#FFFFFF', MY: '#CC0001', SG: '#EF3340' };
})();
