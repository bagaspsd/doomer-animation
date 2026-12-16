// The HUD badge (top-left, inside the Shorts safe area) and the VHS rewind's on-screen display. A pure function of t (seconds), drawn in the DOM so the
// text stays crisp at any scale: AUG 1991 | 02:14 AM -> DEC 1991 -> (the flip: glitch) TIMELINE B: WHAT IF? -> TIMELINE B + the fast-ticking year 1995 -> 2005 -> 2026.
import React from 'react';
import { FLIP, W, glitchAmount, yearAt } from './beats';

const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const GARBLE = 'ABCDEFGHKMNPRSTUVWXYZ0123456789#%&/<>=';
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** which text the badge shows at t, and how far into a text swap we are (glitching) */
function badgeText(t: number): { text: string; swap: number; theme: 'A' | 'B' } {
  if (t < FLIP.a) {
    if (t >= W.christmas) return { text: 'DEC 1991', swap: 1 - clamp((t - W.christmas) / 0.35), theme: 'A' };
    return { text: 'AUG 1991 | 02:14 AM', swap: 1 - clamp((t - W.august) / 0.3), theme: 'A' };
  }
  return { text: 'TIMELINE B: WHAT IF?', swap: 1 - clamp((t - FLIP.a) / 1.1), theme: t < FLIP.a + 0.55 ? 'A' : 'B' };
}
/** text mid-swap: characters resolve left to right out of garbage */
function scramble(target: string, swap: number, t: number, from?: string): string {
  if (swap <= 0.001) return target;
  const f = Math.floor(t * 30);
  const n = target.length;
  const done = Math.floor((1 - swap) * n);
  let out = '';
  for (let i = 0; i < n; i++) {
    const ch = target[i];
    if (ch === ' ' || ch === '|' || ch === ':') out += ch;
    else if (i < done) out += ch;
    else out += hash(i * 7.3 + f * 1.7) < 0.75 * swap + 0.1 ? GARBLE[Math.floor(hash(i * 3.1 + f) * GARBLE.length)] : (from?.[i] ?? ch);
  }
  return out;
}

export const CoupHud: React.FC<{ t: number }> = ({ t }) => {
  const g = glitchAmount(t);
  const f = Math.floor(t * 30);
  const show = t >= W.august;
  const b = badgeText(t);
  const yr = yearAt(t);
  const B = b.theme === 'B';
  const col = B ? '#ff4a42' : '#ffc14a';
  const dim = B ? 'rgba(255,74,66,0.35)' : 'rgba(255,193,74,0.35)';
  const tape = g > 0.02 || (t >= FLIP.b && t < FLIP.b + 0.6);
  // glitch on the badge during the flip and for a few frames at each text swap
  const jit = Math.max(g, b.swap > 0 ? 0.4 * b.swap : 0);
  const dx = (hash(f * 1.3) - 0.5) * 22 * jit;
  const dy = (hash(f * 2.9) - 0.5) * 6 * jit;
  const split = 3 + 7 * jit;
  const text = scramble(b.text, b.swap, t, t >= FLIP.a ? 'DEC 1991 | 02:14 AM' : undefined);
  const pop = 1 + 0.12 * Math.max(0, 1 - (t - W.august) / 0.15) * (t >= W.august ? 1 : 0);
  const blink = Math.floor(t * 2) % 2 === 0;
  // the year counter: two stacked numbers sliding up as the year ticks
  const yInt = yr === null ? 0 : Math.floor(yr + 1e-6);
  const yFrac = yr === null ? 0 : yr - yInt;
  const yTick = yr !== null && yFrac > 1e-3 ? 1 : 0;
  const font = '"Inter", "CapSans", sans-serif';
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', fontFamily: font }}>
      {show ? (
        <div style={{ position: 'absolute', left: 52, top: 176, transform: `translate(${dx}px, ${dy}px) scale(${pop})`, transformOrigin: '0 0' }}>
          <div
            style={{
              display: 'flex', alignItems: 'center', gap: 16, padding: '14px 26px 14px 20px',
              background: B ? 'rgba(30,6,14,0.78)' : 'rgba(8,12,34,0.74)', border: `3px solid ${col}`, borderRadius: 10,
              boxShadow: `0 0 22px ${dim}, inset 0 0 18px ${dim}`, color: col,
            }}
          >
            <div style={{ width: 18, height: 18, borderRadius: 9, background: col, opacity: blink || B ? 1 : 0.25, boxShadow: `0 0 12px ${col}` }} />
            <div style={{ fontWeight: 800, fontSize: 38, letterSpacing: '0.06em', whiteSpace: 'nowrap', textShadow: `-${split}px 0 rgba(255,40,110,0.85), ${split}px 0 rgba(40,230,255,0.85), 0 0 14px ${dim}` }}>{text}</div>
          </div>
          {yr !== null ? (
            <div
              style={{
                marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 18, padding: '6px 26px 6px 20px', background: 'rgba(30,6,14,0.78)',
                border: `3px solid ${col}`, borderRadius: 10, boxShadow: `0 0 22px ${dim}, inset 0 0 18px ${dim}`, color: col,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 26, letterSpacing: '0.12em', opacity: 0.9 }}>YEAR</div>
              <div style={{ height: 84, width: 214, overflow: 'hidden', position: 'relative' }}>
                <div style={{ position: 'absolute', left: 0, top: 0, transform: `translateY(${-yFrac * 84}px)`, fontWeight: 900, fontSize: 76, lineHeight: '84px', fontVariantNumeric: 'tabular-nums', letterSpacing: '0.04em', textShadow: `-${split * (0.5 + yTick)}px 0 rgba(255,40,110,0.8), ${split * (0.5 + yTick)}px 0 rgba(40,230,255,0.8), 0 0 18px ${dim}` }}>
                  <div>{yInt}</div>
                  <div>{yInt + 1}</div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {tape ? (
        <div style={{ position: 'absolute', left: 52, top: 1620, color: '#f4f4f4', fontWeight: 800, fontSize: 46, letterSpacing: '0.1em', textShadow: '-3px 0 rgba(255,40,110,0.9), 3px 0 rgba(40,230,255,0.9)', opacity: g > 0.02 ? 1 : clamp(1 - (t - FLIP.b) / 0.6) }}>
          {g > 0.02 ? (
            <div style={{ display: 'flex', gap: 22, alignItems: 'baseline' }}>
              <span>{'◀◀'} REW</span>
              <span style={{ fontSize: 34, opacity: 0.9, fontVariantNumeric: 'tabular-nums' }}>{`00:${String(Math.max(0, Math.floor(41 - (t - FLIP.a) * 9))).padStart(2, '0')}:${String(Math.floor(hash(f) * 60)).padStart(2, '0')}`}</span>
            </div>
          ) : (
            <span>PLAY {'▶'}</span>
          )}
        </div>
      ) : null}
    </div>
  );
};
