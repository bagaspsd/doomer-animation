// STUB body (adapter9 test scaffolding): capsules + 2-bone IK in the real contract. Replaced by the body agent's body.ts.
import type { ArmCmd, BodyFrame, BodyState, Kind, PartInfo, PartName, Vec } from '../char_types';
const SH_X = 112, SH_Y = -612, HIP_Y = -330, L1 = 150, L2 = 138;
const SKIN = (k: Kind) => (k === 'npc' ? '#8d8d8d' : '#fbf8f2');
function arm(side: -1 | 1, cmd: ArmCmd, S: Vec) {
  let E: Vec, W: Vec;
  if (cmd.hand) {
    let dx = cmd.hand[0] - S[0], dy = cmd.hand[1] - S[1], d = Math.hypot(dx, dy) || 1;
    const reach = (L1 + L2) * (0.97 + 0.3 * cmd.stretch);
    if (d > reach) { dx *= reach / d; dy *= reach / d; d = reach; }
    d = Math.max(d, 20);
    const l1 = L1 * Math.max(1, d / ((L1 + L2) * 0.97)), l2 = L2 * Math.max(1, d / ((L1 + L2) * 0.97));
    const base = Math.atan2(dy, dx), A = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    const c1: Vec = [S[0] + Math.cos(base + A) * l1, S[1] + Math.sin(base + A) * l1], c2: Vec = [S[0] + Math.cos(base - A) * l1, S[1] + Math.sin(base - A) * l1];
    const sc = (e: Vec) => e[1] * 0.6 + side * cmd.elbow * e[0] * 0.5;
    E = sc(c1) > sc(c2) ? c1 : c2; W = [S[0] + dx, S[1] + dy];
  } else {
    const [out, bend] = cmd.fk ?? [0.12, 0.05];
    const a1 = side * out, a2 = side * (out - bend);
    E = [S[0] + Math.sin(a1) * L1, S[1] + Math.cos(a1) * L1]; W = [E[0] + Math.sin(a2) * L2, E[1] + Math.cos(a2) * L2];
  }
  return { E, W, ang: Math.atan2(W[0] - E[0], W[1] - E[1]) };
}
export function solveBody(_k: Kind, st: BodyState): BodyFrame {
  const ph = (st.walk ?? 0) * Math.PI * 2, g = st.gait;
  const lean = st.lean, sinL = Math.sin(lean), cosL = Math.cos(lean);
  const up = (p: Vec): Vec => { const dx = p[0], dy = p[1] - HIP_Y; return [dx * cosL - dy * sinL + st.sway, HIP_Y + dx * sinL + dy * cosL]; };
  const sL = up([-SH_X, SH_Y]), sR = up([SH_X, SH_Y]);
  const aL = arm(-1, st.armL, sL), aR = arm(1, st.armR, sR);
  const foot = (side: -1 | 1, x: Vec): Vec => {
    const w = st.walk !== undefined ? Math.sin(ph + (side > 0 ? 0 : Math.PI)) : 0;
    return [side * (46 + st.legSpread * 60) + w * 20 * g + x[0], -16 - Math.max(0, w) * 54 * g - x[1]];
  };
  const fL = foot(-1, st.legL), fR = foot(1, st.legR);
  return { neck: up([0, -632]), shoulderL: sL, shoulderR: sR, elbowL: aL.E, elbowR: aR.E, wristL: aL.W, wristR: aR.W, handAngleL: aL.ang, handAngleR: aR.ang, hipL: [-46, HIP_Y], hipR: [46, HIP_Y], kneeL: [(-46 + fL[0]) / 2, (HIP_Y + fL[1]) / 2], kneeR: [(46 + fR[0]) / 2, (HIP_Y + fR[1]) / 2], footL: fL, footR: fR, upperRot: lean };
}
function cap(c: CanvasRenderingContext2D, a: Vec, b: Vec, w0: number, w1: number, fill: string) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = -Math.sin(ang), ny = Math.cos(ang);
  c.beginPath(); c.moveTo(a[0] + nx * w0, a[1] + ny * w0); c.lineTo(b[0] + nx * w1, b[1] + ny * w1); c.lineTo(b[0] - nx * w1, b[1] - ny * w1); c.lineTo(a[0] - nx * w0, a[1] - ny * w0); c.closePath();
  c.fillStyle = fill; c.fill(); c.lineWidth = 6; c.strokeStyle = '#141414'; c.stroke();
}
export function drawLegs(c: CanvasRenderingContext2D, k: Kind, fr: BodyFrame) {
  for (const [h, f] of [[fr.hipL, fr.footL], [fr.hipR, fr.footR]] as const) { cap(c, h, [f[0], f[1] - 10], 34, 26, SKIN(k)); cap(c, [f[0] - 10, f[1]], [f[0] + 40, f[1]], 12, 12, SKIN(k)); }
}
export function drawTorso(c: CanvasRenderingContext2D, k: Kind, fr: BodyFrame) {
  c.beginPath(); c.moveTo(fr.shoulderL[0], fr.shoulderL[1]); c.lineTo(fr.shoulderR[0], fr.shoulderR[1]); c.lineTo(fr.hipR[0] + 40, fr.hipR[1]); c.lineTo(fr.hipL[0] - 40, fr.hipL[1]); c.closePath();
  c.fillStyle = SKIN(k); c.fill(); c.lineWidth = 6; c.strokeStyle = '#141414'; c.stroke();
  cap(c, fr.neck, [fr.neck[0], fr.neck[1] + 30], 28, 28, SKIN(k));
}
export function drawArm(c: CanvasRenderingContext2D, k: Kind, fr: BodyFrame, side: -1 | 1) {
  const S = side < 0 ? fr.shoulderL : fr.shoulderR, E = side < 0 ? fr.elbowL : fr.elbowR, W = side < 0 ? fr.wristL : fr.wristR;
  cap(c, S, E, 26, 22, SKIN(k)); cap(c, E, W, 22, 17, SKIN(k));
}
export function withPart(c: CanvasRenderingContext2D, _k: Kind, fr: BodyFrame, part: PartName, fn: (c: CanvasRenderingContext2D, p: PartInfo) => void) {
  c.save();
  let a: Vec = [0, 0], b: Vec = [0, 0], w = 30;
  if (part === 'torso') { a = fr.neck; b = [(fr.hipL[0] + fr.hipR[0]) / 2, fr.hipL[1]]; w = 105; }
  else if (part === 'upperArmL') { a = fr.shoulderL; b = fr.elbowL; w = 26; } else if (part === 'upperArmR') { a = fr.shoulderR; b = fr.elbowR; w = 26; }
  else if (part === 'foreArmL') { a = fr.elbowL; b = fr.wristL; w = 21; } else if (part === 'foreArmR') { a = fr.elbowR; b = fr.wristR; w = 21; }
  else if (part === 'legL') { a = fr.hipL; b = fr.footL; w = 36; } else if (part === 'legR') { a = fr.hipR; b = fr.footR; w = 36; }
  else if (part === 'neck') { a = fr.neck; b = [fr.neck[0], fr.neck[1] + 30]; w = 28; }
  else { a = part === 'footL' ? fr.footL : fr.footR; b = [a[0] + 40, a[1]]; w = 14; }
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2;
  c.translate(a[0], a[1]); c.rotate(ang);
  const path = new Path2D(); path.rect(-w, 0, w * 2, len);
  fn(c, { path, w: w * 2, h: len, anchors: { start: [0, 0], end: [0, len], shoulder: [0, 0], elbow: [0, len], wrist: [0, len], neck: [0, 0], hip: [0, 0] }, length: len });
  c.restore();
}
