// Timeline constants for episode_indonesia: EVERYTHING derived from beats.json fields (beats / downbeats / peaks / drop / gap / drop2).
(function () {
  const CB = window.CB;
  CB.SPEC = {
    ID: { R: 170, country: 'ID', home: { x: 540, gy: 1400 } },
    NL: { R: 128, country: 'NL', hat: 'dutch', weapon: 'cutlass', home: { x: 215, gy: 1330 } },
    PT: { R: 124, country: 'PT', hat: 'morion', weapon: 'rapier', home: { x: 865, gy: 1330 } },
    JP: { R: 108, country: 'JP', hat: 'imperial', weapon: 'katana', home: { x: 540, gy: 1085 } },
    MY: { R: 125, country: 'MY', home: { x: 880, gy: 1400 } },
    SG: { R: 96, country: 'SG', home: { x: 200, gy: 1400 } },
  };
  // defeated spots (aftermath)
  CB.AFTER = { NL: { x: 170, gy: 865 }, PT: { x: 910, gy: 865 }, JP: { x: 540, gy: 865 } };
  CB.homeC = id => ({ x: CB.SPEC[id].home.x, y: CB.SPEC[id].home.gy - CB.SPEC[id].R });
  CB.afterC = id => ({ x: CB.AFTER[id].x, y: CB.AFTER[id].gy - CB.SPEC[id].R });

  CB.buildTL = function () {
    const B = CB.beats, dur = B.dur, d = B.drop, TL = {};
    TL.dur = dur; TL.drop = d;
    TL.hookEnd = B.snap(dur * 6 / 62);
    TL.powStart = B.snapDown(d - dur * 5.5 / 62);
    TL.buildStart = B.build ? B.snap(B.build[0]) : B.nth(d, -4);
    TL.drop2 = B.drop2 || B.nth(d, 8);
    TL.gapA = B.gap ? B.gap[0] : B.nth(d, 4); TL.gapB = B.gap ? B.gap[1] : B.nth(d, 7);
    TL.fightEnd = B.snap(d + (dur - d) * 23 / 36);
    TL.outro = B.snap(dur - 2.3);
    TL.finalBeat = (B.down.filter(x => x <= dur - 0.45).pop()) || B.beats.filter(x => x <= dur - 0.45).pop();
    TL.lastBeat = B.beats.filter(x => x <= dur - 0.2).pop();
    // beat-snapped unlock steps inside the build: map, headgear, weapons, drop
    TL.unlock = [B.nth(d, -3), B.nth(d, -2), B.nth(d, -1)]; TL.regions = [B.nth(d, -4), B.nth(d, -3), B.nth(d, -2), B.nth(d, -1)];
    TL.cardEnd = B.ceil(d + 0.88);
    TL.entry = {}; const L = id => CB.lines.find(l => l.id === id);
    TL.entry.NL = { land: B.floor(L('r1').t), n: 2, from: 'left' };
    TL.entry.PT = { land: B.floor(L('r3').t), n: 2, from: 'right' };
    TL.entry.JP = { land: B.floor(L('r5').t), n: 1, from: 'top' };
    TL.entry.MY = { land: B.floor(L('m1').t), n: 2, from: 'right' };
    TL.entry.SG = { land: B.floor(L('s1').t), n: 1, from: 'left' };
    TL.hookCardOut = B.snap(L('h2').t + 2.2);
    TL.m2 = B.snap(L('m2').t); TL.s2 = B.snap(L('s2').t);
    CB.TL = TL; return TL;
  };
})();
