// writes rows.json covering the pose vocabulary (faces x arms x turn x walk x hands x props x mirror)
import fs from 'node:fs';
const R = (label, pose, key = 'captain', kind = 'wojak', hist) => ({ label, key, kind, pose, hist });
const rows = [
  R('pill/down', { face: 'pill', arms: 'down' }),
  ...['angry', 'yell', 'shock', 'panic', 'worried', 'smug', 'sad', 'laugh', 'cry', 'wink', 'relieved', 'sleep'].map((f) => R('face ' + f, { face: f, arms: 'relax' })),
  R('talk .8', { face: 'pill', talk: 0.8, arms: 'relax' }),
  R('turn .6 look', { face: 'cold', turn: 0.6, look: 0.5 }),
  R('turn -.6 (left)', { face: 'cold', turn: -0.6 }),
  R('blink', { face: 'pill', blink: true }),
  R('tilt+headSquash', { face: 'smug', tilt: 0.2, headSquash: 0.3 }),
  R('arms up', { face: 'panic', arms: 'up' }),
  R('point', { face: 'angry', arms: 'point', gestR: 'point' }),
  R('hands on hips', { face: 'cold', arms: 'hips' }),
  R('headgrab', { face: 'panic', arms: 'headgrab' }),
  R('IK handR wave', { face: 'smug', handR: [150, -700], armL: [0.2, 0.1] }),
  R('IK both face (cry)', { face: 'cry', handL: [-72, -596], handR: [72, -596] }),
  R('hand too far', { face: 'shock', handR: [420, -300] }),
  R('walk .25', { face: 'cold', walk: 0.25 }),
  R('walk .75 gait1.7', { face: 'cold', walk: 0.75, gait: 1.7 }),
  R('mirror point', { face: 'angry', arms: 'point', mirror: true }),
  R('rot tumble', { face: 'dizzy', rot: 1.2, arms: 'flail' }),
  R('squash+lean', { face: 'yell', squash: 0.2, lean: 0.2, arms: 'fall' }),
  R('hold phone L', { face: 'pill', holdL: 'phone', armL: [0.9, 1.6] }),
  R('wheel item', { face: 'cold', item: { kind: 'wheel', x: 0, y: -330, rot: 0.3, s: 0.9 }, handL: [-120, -330], handR: [120, -330] }),
  R('mark !', { face: 'shock', mark: { kind: '!', k: 0.8 } }),
  R('hatOff', { face: 'pill', hatOff: true }),
  R('hatLift', { face: 'shock', hatLift: 40, hatRot: 0.3 }),
  R('sailor', { face: 'pill' }, 'sailor'),
  R('stoker NPC', { face: 'angry' }, 'stoker', 'npc'),
  R('owner NPC+hist', { face: 'smug', turn: 0.6 }, 'owner', 'npc', 'napoleon'),
];
fs.writeFileSync(process.argv[2] || 'out/char/rows.json', JSON.stringify(rows));
console.log(rows.length, 'rows');
