// Keyframe list (all times derived from beats.json via TL/F) + SFX event timeline for assets/audio/events.json
(function () {
  const CB = window.CB;
  CB.keyframes = function () {
    const B = CB.beats, TL = CB.TL, F = CB.F, V = CB.V, L = id => CB.lines.find(l => l.id === id); const kf = []; const add = (name, t, note) => kf.push({ name, t: +t.toFixed(4), note });
    const fr = 1 / 60;
    const en = id => { const e = TL.entry[id]; return B.at(B.idx(e.land + 1e-6) - e.n); };
    add('hook_card', 0.62, 'comment screenshot hook, Indonesia idle');
    add('props_hop_air', B.at(3) + 0.2, 'hero hops toward bowl, 3 props visible');
    add('props_land_bowl', B.at(5) + 0.04, 'landing squash next to indomie bowl');
    add('props_plate', B.at(7) + 0.06, 'hero by rendang plate');
    add('nl_entry_air', en('NL') + B.period * 0.5, 'Netherlands hops in (hop 1) on beat');
    add('nl_line_r1', L('r1').t + 0.6, 'NL: I want my spice islands back (subtitle)');
    add('id_r2', L('r2').t + 0.5, 'Indonesia answers (subtitle)');
    add('pt_entry_air', en('PT') + B.period * 0.5, 'Portugal hops in');
    add('pt_line_r3', L('r3').t + 0.7, 'PT: I found them first');
    add('nl_line_r4', L('r4').t + 1.2, 'NL: three hundred years (2-line subtitle)');
    add('jp_fall', en('JP') + B.period * 0.62, 'Japan drops from the top');
    add('jp_line_r5', L('r5').t + 0.5, 'JP: And I took them last');
    add('mine_r6', L('r6').t + 0.14, 'Mine! PT lunges');
    add('mine_r8', L('r8').t + 0.16, 'Mine! all three claimants');
    add('power_dim', TL.powStart + 1.7, 'dramatic darkening begins, narrator');
    add('power_dark', TL.buildStart + 0.25, 'bass out: build, hero glowing, props absorbed');
    add('unlock_map', TL.unlock[0] + 0.28, 'archipelago territory unlocked');
    add('unlock_headgear', TL.unlock[1] + 0.3, 'blangkon + golden garuda crest');
    add('unlock_weapons', TL.unlock[2] + 0.3, 'keris + bambu runcing');
    add('riser_peak', TL.drop - 0.05, 'riser peak, screen darkest');
    TL.regions.forEach((r, i) => add('region_unlock_' + ['sumatra', 'java_nusa', 'kalimantan', 'sulawesi_maluku_papua'][i], r + 0.28, 'Indonesia territory unlocks region by region on the beat'));
    add('card_flash', TL.drop + 0.06, 'MERDEKA title card (only speedline moment) drop flash');
    add('card_mid', TL.drop + 0.45, 'MERDEKA title card');
    add('card_end', TL.cardEnd - 0.05, 'MERDEKA title card last frame before whip');
    F.hits.forEach((h, i) => { const w = h.wave === 1 ? 'w1' : h.wave === 2 ? 'w2' : 'fin'; const nm = String(i).padStart(2, '0'); const d0 = h.defs[0];
      if (i > 0 && V.len(V.sub(h.camT.f, F.hits[i - 1].camT.f)) > 700) add(`whip${nm}`, h.t - 0.09, `whip pan between islands before hit ${i}`);
      add(`hit${nm}_${w}_${h.kind}_${h.defs.map(d => d.id).join('')}`, h.t + 0.012, `impact peak ${h.t.toFixed(3)} ${h.kind}${h.final ? ' FINISHER' : ''}${h.slow ? ' SLOW-MO' : ''}`);
      if (i < 12 || i % 5 === 0) add(`fly${nm}_${d0.id}`, h.t + h.hs + Math.min(0.35, d0.tf * 0.55), `knocked-back ${d0.id} in flight / bouncing to the next island`); });
    add('gap_ready', (TL.gapA + TL.gapB) / 2, 'bass gap: ready pose / push-in');
    add('drop2_flash', TL.drop2 + 0.03, 'SECOND DROP: wave 2 begins');
    add('white_out', F.finalT + 0.9, 'finisher white-out fading, slow-mo debris');
    add('after_fall', TL.fightEnd + 0.15, 'bandaged rivals land, hats on the floor');
    ['a1', 'a2', 'a3'].forEach(id => add('apology_' + id, L(id).t + 0.7, 'bandaged rival apologizes'));
    add('my_entry', en('MY') + B.period * 0.5, 'Malaysia hops in');
    add('my_m1', L('m1').t + 0.5, 'MY: Can I claim Rendang?');
    add('no_impact', TL.m2 + 0.01, 'NO. impact (hit-stop 1st frame)');
    add('no_after', TL.m2 + 0.2, 'MY blasted off');
    add('sg_entry', en('SG') + B.period * 0.5, 'Singapore hops in');
    add('sg_s1', L('s1').t + 0.6, 'SG: chili sauce?');
    add('sg_launch', TL.s2 + 0.012, 'NO! on the beat');
    add('sg_gone', TL.s2 + 0.35, 'Singapore launched out of frame');
    add('outro_cut', TL.outro + 0.06, 'outro split-screen cut');
    add('outro_mid', TL.outro + 0.7, 'SUBSCRIBE | LIKE');
    add('outro_pop', TL.finalBeat + 0.03, 'final strong beat pop');
    add('outro_final', TL.finalBeat + 0.5, 'clean held final pose');
    return kf;
  };
  CB.renderMapOnly = function (o) { const ctx = CB.ctx; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = 'none'; ctx.fillStyle = CB.OCEAN; ctx.fillRect(0, 0, 1080, 1920);
    const f = 1080 / (60 * CB.mapK), c = CB.mapP(121, 3); ctx.save(); ctx.translate(540, 960); ctx.scale(f, f); ctx.translate(-c.x, -c.y); CB.drawGeoMap(ctx, { era: o.era, hi: o.hi, all: o.all, glow: !!o.glow, px: 1 / f }); ctx.restore(); };
  CB.hitstopSet = function (i) { const h = CB.F.hits[i]; return [h.t - 0.034, h.t + 0.004, h.t + 0.025, h.t + h.hs - 0.004, h.t + h.hs + 0.03].map(x => +x.toFixed(4)); };

  CB.sfxEvents = function () {
    const B = CB.beats, TL = CB.TL, F = CB.F; const ev = []; const add = (t, sfx, gain = 1) => ev.push({ t: +Math.max(0, t).toFixed(3), sfx, gain }); const L = id => CB.lines.find(l => l.id === id);
    add(0.0, 'shutter', 0.8);
    B.beats.filter(b => b < TL.hookEnd - 0.01 && b > 0.3).forEach((b, i) => { if (i % 2 === 1) add(b, 'boing', 0.28); });
    ['NL', 'PT', 'JP', 'MY', 'SG'].forEach((id, i) => { const e = TL.entry[id]; const st = B.at(B.idx(e.land + 1e-6) - e.n); add(st, ['whoosh1', 'whoosh2', 'whoosh3', 'whoosh4', 'whoosh1'][i], 0.7); add(e.land, id === 'JP' ? 'boom' : 'pop', id === 'JP' ? 0.35 : 0.8); });
    ['r6', 'r7', 'r8'].forEach((id, i) => add(L(id).t, 'pop2', 0.7));
    add(TL.drop - 3.5, 'riser', 0.85);
    [-7, -6, -5].forEach(n => add(B.nth(TL.drop, n) + 0.5, 'ding', 0.6));
    add(TL.unlock[0], 'pop', 0.8); add(TL.unlock[1], 'pop2', 0.9); add(TL.unlock[2], 'whoosh2', 0.9);
    add(TL.drop, 'powerup_flash', 1.0); add(TL.drop, 'boom', 0.9); add(TL.drop2, 'boom', 1.0); add(TL.drop2, 'whoosh4', 0.7);
    let cl = 0;
    F.hits.forEach((h, i) => { const pre = h.t - h.ld;
      if (h.kind === 'clash') { add(pre - 0.01, 'whoosh1', 0.6); add(h.t, 'clang' + (1 + cl++ % 4), 0.9); add(h.t, 'hit1', 0.5); }
      else if (h.kind === 'slash') { add(pre, 'whoosh3', 0.55); add(h.t, 'hit' + (1 + i % 3), 0.85); }
      else if (h.kind === 'stab') { add(pre, 'whoosh1', 0.5); add(h.t, 'slap', 0.8); add(h.t, 'hit2', 0.5); }
      else if (h.kind === 'upper') { add(pre, 'whoosh2', 0.6); add(h.t, 'hit3', 0.95); add(h.t + 0.05, 'boing', 0.5); }
      else if (h.kind === 'juggle') { add(pre, 'whoosh3', 0.6); add(h.t, 'hit1', 0.95); add(h.t, 'clang' + (1 + cl++ % 4), 0.55); }
      else if (h.kind === 'smash') { add(pre, 'whoosh4', 0.7); add(h.t, 'hit3', 1.0); add(h.t + h.hs + h.defs[0].tf, 'crack', 1.0); add(h.t + h.hs + h.defs[0].tf, 'boom', 0.55); }
      else if (h.kind === 'spin') { add(pre - 0.1, 'whoosh4', 0.9); add(h.t, 'clang' + (1 + cl++ % 4), 0.9); add(h.t, h.final ? 'boom' : 'hit3', h.final ? 1.0 : 0.9); if (h.final) { add(h.t, 'crack', 1.0); add(h.t + 0.4, 'wah', 0.5); } } });
    F.cracks.filter(c => !c.big).forEach((c, i) => { if (i % 3 === 0) add(c.t + 0.02, 'crack', 0.45); });
    add(TL.fightEnd + 0.1, 'pop', 0.6);
    add(TL.m2, 'slap', 1.0); add(TL.m2, 'boom', 0.7); add(TL.m2 + 0.05, 'whoosh4', 0.8);
    add(TL.s2, 'slap', 1.0); add(TL.s2 + 0.05, 'whoosh2', 0.8); add(TL.s2 + 0.6, 'ding', 0.9);
    add(TL.outro, 'pop', 0.9); add(TL.outro, 'shutter', 0.5); add(TL.outro + 0.3, 'pop2', 0.8); add(TL.finalBeat, 'ding', 0.8); add(TL.finalBeat, 'boom', 0.55);
    return ev.sort((a, b) => a.t - b.t);
  };
})();
