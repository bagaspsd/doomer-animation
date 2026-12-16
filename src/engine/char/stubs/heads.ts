// STUB heads (adapter9 test scaffolding). NOT the real heads.ts: the heads agent's implementation replaces it. Crude ellipse head, enough to see wiring.
import type { ExprName, HeadAnchors, HeadState, Kind } from '../char_types';
const KNOWN = new Set<ExprName>(['neutral', 'smirk', 'angry', 'shock', 'worried', 'sad', 'talk', 'laugh', 'cry', 'wink', 'blink', 'closed', 'cold', 'deadpan', 'smug', 'terror', 'disgust', 'relieved']);
export function hasExpr(_k: Kind, n: ExprName) { return KNOWN.has(n); }
export function headAnchors(_k: Kind, st: HeadState): HeadAnchors {
  const f = st.facing, sk = st.view === 'front' ? 0 : 0.5 * f;
  const y0 = -250;
  return { neck: [0, 0], headTop: [0, -250], chin: [0, -10], eyeL: [-38 + sk * 30, -150], eyeR: [38 + sk * 30, -150], nose: [sk * 40, -110], mouth: [sk * 25, -60], hatSeat: { x: 0, y: y0 + 30, rot: st.tilt, w: 190 }, skullW: 100 };
}
export function drawHead(c: CanvasRenderingContext2D, k: Kind, st: HeadState): HeadAnchors {
  const a = headAnchors(k, st);
  c.save();
  c.rotate(st.tilt);
  c.scale(1 + st.squash * 0.12, 1 - st.squash * 0.1);
  c.lineWidth = 6; c.strokeStyle = '#141414';
  c.beginPath(); c.ellipse(0, -130, 106, 125, 0, 0, Math.PI * 2); c.fillStyle = k === 'npc' ? '#8d8d8d' : '#fbf8f2'; c.fill(); c.stroke();
  const hide = st.view === 'back';
  if (!hide) {
    c.fillStyle = '#141414';
    for (const e of [a.eyeL, a.eyeR]) {
      c.beginPath(); c.ellipse(e[0] + st.gazeX * 8, e[1] + st.gazeY * 6, 9 * st.eyeScale, Math.max(1.5, 9 * (1 - st.lid)) * st.eyeScale, 0, 0, Math.PI * 2); c.fill();
    }
    c.lineWidth = 5; c.beginPath();
    for (const [e, b] of [[a.eyeL, st.browL], [a.eyeR, st.browR]] as const) { const y = e[1] - 28 - st.browLift - b[0]; c.moveTo(e[0] - 18, y - b[1] * 18); c.lineTo(e[0] + 18, y + b[1] * 18); }
    c.stroke();
    const m = a.mouth, o = Math.max(st.talk, st.mouth === 'o' || st.mouth === 'scream' ? 0.8 : 0);
    c.beginPath();
    if (o > 0.05) c.ellipse(m[0], m[1], 14 * st.mouthW, 6 + 22 * o, 0, 0, Math.PI * 2); else c.moveTo(m[0] - 18, m[1]), c.lineTo(m[0] + 18, m[1] + (st.expr === 'smirk' ? -6 : 0));
    c.stroke();
    if (st.sweat !== undefined) { c.fillStyle = '#7fc8f0'; c.beginPath(); c.arc(110, -230 + st.sweat * 120, 9, 0, 7); c.fill(); }
    c.fillStyle = '#7fc8f0'; if (st.tear > 0) c.fillRect(a.eyeL[0] - 3, a.eyeL[1], 6, 70 * st.tear);
    c.font = '22px sans-serif'; c.fillStyle = '#c00'; c.fillText(st.expr + (st.view !== 'front' ? ' ' + st.view : ''), -60, -272);
  }
  c.restore();
  return a;
}
