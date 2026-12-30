// UI: comment screenshot card, subtitles (word-by-word), thumbs-up icon.
(function () {
  const CB = window.CB; const { clamp, lerp, E } = CB;
  CB.THUMB = 'M8 44 H30 V94 H8 Z M36 94 V46 L56 8 C68 4 76 16 70 32 L66 42 H92 C102 42 104 52 98 58 C103 64 101 71 96 73 C100 79 96 86 91 88 C93 94 88 94 82 94 Z';

  const AVA = ['#e8445a', '#f0a030', '#2f9e8f', '#4a6fe0'];
  // k: 0..1 slide-in progress handled by caller via matrix; draws card at (x,y) w=960
  CB.drawComment = function (ctx, x, y, o = {}) {
    const w = 960, h = 330, cfg = CB.cfg.comment_hook;
    ctx.save(); ctx.translate(x, y);
    // shadow + body (ink outline like everything else)
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.roundRect(10, 16, w, h, 34); ctx.fill();
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 34); ctx.fillStyle = '#212121'; ctx.fill(); ctx.strokeStyle = CB.INK; ctx.lineWidth = CB.OUT; ctx.stroke();
    // avatar
    ctx.beginPath(); ctx.arc(86, 86, 50, 0, 7); ctx.fillStyle = AVA[1]; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 5; ctx.stroke();
    CB.text(ctx, 'H', 86, 90, { size: 56, stroke: 0, fill: '#fff' });
    // header
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `700 40px ${CB.FONT.replace('"Archivo Black",', '')}`; ctx.fillStyle = '#fff'; ctx.fillText(cfg.username, 160, 78);
    const uw = ctx.measureText(cfg.username).width; ctx.font = `400 32px "Liberation Sans",Arial,sans-serif`; ctx.fillStyle = '#aaaaaa'; ctx.fillText('2 days ago', 160 + uw + 22, 78);
    // body
    const txt = cfg.text.charAt(0).toUpperCase() === cfg.text.charAt(0) ? cfg.text : cfg.text; ctx.font = `500 62px "Liberation Sans",Arial,sans-serif`; ctx.fillStyle = '#f1f1f1'; ctx.fillText(txt.replace(/^do /, 'do '), 160, 176);
    // actions
    const ay = 262;
    const icon = (ix, flip, col) => { ctx.save(); ctx.translate(ix, ay - 36); ctx.scale(0.5, 0.5); if (flip) { ctx.translate(0, 98); ctx.scale(1, -1); } ctx.fillStyle = col; ctx.fill(new Path2D(CB.THUMB)); ctx.restore(); };
    icon(160, false, o.liked ? '#3ea6ff' : '#f1f1f1'); ctx.font = `400 34px "Liberation Sans",Arial,sans-serif`; ctx.fillStyle = '#f1f1f1'; ctx.fillText(o.liked ? '2.4K' : '2.3K', 224, ay);
    icon(350, true, '#f1f1f1'); ctx.fillText('Reply', 440, ay);
    ctx.restore();
  };

  // ---- subtitles ----
  const SPK = { ID: '#ff4d5e', NL: '#ff9a2e', PT: '#4fd66a', JP: '#ff6ec7', NAR: '#ffd84d', MY: '#ffe14a', SG: '#6fd0ff', HOOK: '#6fd0ff' };
  function wrap(ctx, words, size, maxW) {
    const lines = []; let cur = [];
    for (const w of words) { const test = [...cur, w].map(x => x.s).join(' '); if (cur.length && CB.measure(ctx, test, size) > maxW) { lines.push(cur); cur = [w]; } else cur.push(w); }
    if (cur.length) lines.push(cur); return lines;
  }
  CB.activeLine = function (t) { // dialogue line active at t (start..end+hold)
    let best = null; for (const l of CB.lines) { if (t >= l.t - 0.02 && t <= l.t + l.dur + 0.28) best = l; } return best;
  };
  CB.drawSubs = function (ctx, t, o = {}) {
    const L = CB.activeLine(t); if (!L || L.id === 'p2') return; const st = CB.style.subtitles;
    const big = L.style === 'battle_cry' || L.style === 'shout';
    let size = big ? 128 : st.font_size_px; const age = t - L.t;
    const words = L.text.split(/\s+/).map(s => ({ s })); const total = words.reduce((a, w) => a + w.s.length + 1, 0); let acc = 0;
    for (const w of words) { w.a = acc / total * L.dur; acc += w.s.length + 1; w.b = acc / total * L.dur; }
    const maxW = 1000; let lines = wrap(CB.ctx, words, size, maxW); if (!big) while (lines.length > 2 && size > 56) { size -= 2; lines = wrap(CB.ctx, words, size, maxW); } const lh = size * 1.12; const bottom = CB.H * (1 - st.position_y_ratio) + lh / 2;
    let y0 = bottom - lines.length * lh + lh / 2;
    const pop = 1 + (big ? 0.35 : 0.18) * Math.exp(-age * 12) * Math.cos(age * 30);
    ctx.save(); const fade = 1 - CB.sstep(L.t + L.dur + 0.1, L.t + L.dur + 0.28, t); ctx.globalAlpha *= fade;
    ctx.translate(540, y0 + (lines.length - 1) * lh / 2); ctx.scale(pop, pop); ctx.translate(-540, -(y0 + (lines.length - 1) * lh / 2));
    lines.forEach((ln, li) => {
      const full = ln.map(x => x.s).join(' '); const lw = CB.measure(ctx, full, size); let x = 540 - lw / 2; const y = y0 + li * lh;
      ln.forEach((w, wi) => {
        const ww = CB.measure(ctx, w.s, size), spw = CB.measure(ctx, ' ', size); const vis = age >= w.a - 0.04 - 0.0; const act = age >= w.a - 0.04 && age < w.b + 0.04;
        if (vis || true) { const col = act ? (SPK[L.spk] || '#ffd84d') : st.fill; const sc = act ? 1.0 + 0.1 * Math.max(0, 1 - (age - w.a) * 9) : 1;
          ctx.save(); ctx.translate(x + ww / 2, y); ctx.scale(sc, sc); CB.text(ctx, w.s, 0, 0, { size, fill: col, stroke: st.stroke_width_px, strokeColor: st.stroke }); ctx.restore(); }
        x += ww + spw;
      });
    });
    ctx.restore();
  };
})();
