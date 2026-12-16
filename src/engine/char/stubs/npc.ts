// STUB npc modular layers (adapter9 test scaffolding). Replaced by the npc_modular agent's npc.ts.
import type { HeadAnchors, HistoricalDef, HistoricalRef, PartInfo, PartName, View } from '../char_types';
export function loadHistorical(ref: HistoricalRef): HistoricalDef { return typeof ref === 'string' ? { id: ref } : { id: 'inline', ...ref }; }
export function hasHat(h: HistoricalDef) { return !!(h as any).hat; }
export function replacesCostume(_h: HistoricalDef) { return false; }
export function drawHistorical(c: CanvasRenderingContext2D, h: HistoricalDef, ha: HeadAnchors, _v: View, _f: 1 | -1, layer: 'behind' | 'face' | 'top', o: { lift: number }) {
  if (layer !== 'face') return;
  c.save(); c.fillStyle = '#ddd'; c.strokeStyle = '#141414'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(ha.mouth[0] - 40, ha.mouth[1] - 10); c.lineTo(ha.mouth[0] + 40, ha.mouth[1] - 10); c.lineTo(ha.chin[0], ha.chin[1] + 40); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#000'; c.font = '20px sans-serif'; c.fillText(h.id, ha.mouth[0] - 30, ha.mouth[1] + 12 - o.lift * 0); c.restore();
}
export function drawHistoricalBody(_c: CanvasRenderingContext2D, _h: HistoricalDef, _p: PartName, _pi: PartInfo, _v: View) {}
