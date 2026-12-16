// STUB costume (adapter9 test scaffolding). Maps a legacy StumbleSpec (or {id}) to flat garment fills. Replaced by the costume agent's costume.ts.
import type { CostumeDef, HeadAnchors, Kind, PartInfo, PartName, View, CostumeRef } from '../char_types';
export function loadCostume(ref: CostumeRef | string | object): CostumeDef {
  const o: any = typeof ref === 'string' ? { id: ref } : ref;
  return { id: o.id ?? 'legacy', main: o.topMain ?? '#18265a', pants: o.pants ?? '#18265a', hat: o.hat ?? 'captain', hatMain: o.hatMain ?? '#f4f1e8', shoes: o.shoes ?? '#101010' };
}
export function hasHat(c: CostumeDef) { return c.hat !== 'none'; }
export function drawGarment(c: CanvasRenderingContext2D, cos: CostumeDef, part: PartName, p: PartInfo, _v: View, _k: Kind) {
  if (part.startsWith('foot') || part === 'neck') return;
  c.fillStyle = part.startsWith('leg') ? (cos.pants as string) : (cos.main as string);
  c.fill(p.path); c.lineWidth = 6; c.strokeStyle = '#141414'; c.stroke(p.path);
}
export function drawHat(c: CanvasRenderingContext2D, cos: CostumeDef, ha: HeadAnchors, _v: View, _f: 1 | -1, o: { lift: number; rot: number }) {
  c.save(); c.translate(ha.hatSeat.x, ha.hatSeat.y - o.lift); c.rotate(ha.hatSeat.rot + o.rot);
  c.fillStyle = cos.hatMain as string; c.lineWidth = 6; c.strokeStyle = '#141414';
  c.beginPath(); c.roundRect(-ha.hatSeat.w / 2, -70, ha.hatSeat.w, 80, 14); c.fill(); c.stroke();
  c.restore();
}
