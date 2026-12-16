// STUB hands + marks (adapter9 test scaffolding). Replaced by the hands_marks agent's hands.ts / marks.ts.
import type { HandGesture, HeadAnchors, ItemKind, Kind, MarkKind, PropName, Vec } from '../char_types';
const SKIN = (k: Kind) => (k === 'npc' ? '#8d8d8d' : '#fbf8f2');
export function drawHand(c: CanvasRenderingContext2D, k: Kind, g: HandGesture) {
  c.beginPath(); c.ellipse(0, 34, 20, g === 'fist' ? 24 : 32, 0, 0, 7); c.fillStyle = SKIN(k); c.fill(); c.lineWidth = 6; c.strokeStyle = '#141414'; c.stroke();
  if (g === 'point') { c.beginPath(); c.moveTo(0, 50); c.lineTo(0, 100); c.stroke(); }
}
export function gestureFor(prop?: PropName, item?: ItemKind): HandGesture | undefined { return prop ? 'grip' : item ? 'rim' : undefined; }
export function drawProp(c: CanvasRenderingContext2D, _k: Kind, prop: PropName, o: { text?: string; mirror: boolean }) {
  c.fillStyle = '#b08040'; c.fillRect(-14, 20, 28, 70); c.lineWidth = 5; c.strokeStyle = '#141414'; c.strokeRect(-14, 20, 28, 70);
  c.fillStyle = '#000'; c.font = '18px sans-serif'; c.save(); if (o.mirror) c.scale(-1, 1); c.fillText(prop, -20, 60); c.restore();
}
export function drawItem(c: CanvasRenderingContext2D, _k: Kind, it: { kind: ItemKind; x?: number; y?: number; rot?: number; s?: number }) {
  c.save(); c.translate(it.x ?? 0, it.y ?? -330); c.rotate(it.rot ?? 0); c.scale(it.s ?? 1, it.s ?? 1);
  c.lineWidth = 8; c.strokeStyle = '#7a4a1c'; c.beginPath(); c.arc(0, 0, it.kind === 'wheel' ? 130 : 60, 0, 7); c.stroke(); c.restore();
}
export function drawMark(c: CanvasRenderingContext2D, _k: Kind, m: { kind: MarkKind; k: number; side?: 1 | -1 }, head: { at: Vec; anchors: HeadAnchors }, mirror: boolean) {
  c.save(); c.translate(head.at[0] + (m.side ?? 1) * (mirror ? -1 : 1) * 150, head.at[1] - 230); c.font = 'bold ' + 80 * Math.min(1, m.k * 3) + 'px sans-serif'; c.fillStyle = '#d22'; c.fillText(m.kind, 0, 0); c.restore();
}
