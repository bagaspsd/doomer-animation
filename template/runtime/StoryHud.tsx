// A generic HUD for template films: beat.text ("REWIND", "16 CELLS", ...) pops in as a pill for the first 1.8 s of its beat.
// A pure function of t. Films with their own HUD (titanic/Hud.tsx) keep it.
import React from 'react';
import type { Beat } from './types';

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOutBack = (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);

export const makeStoryHud = (beats: Beat[]): React.FC<{ t: number }> => {
  const withText = beats.filter((b) => b.text);
  const Hud: React.FC<{ t: number }> = ({ t }) => {
    const b = withText.find((x) => t >= x.t0 && t < Math.min(x.t1, x.t0 + 1.8));
    if (!b) return null;
    const k = clamp((t - b.t0) / 0.28);
    const out = clamp((b.t0 + 1.8 - t) / 0.2);
    const s = easeOutBack(k) * out;
    return (
      <div style={{ position: 'absolute', left: 0, right: 0, top: 150, display: 'flex', justifyContent: 'center', transform: `scale(${s})` }}>
        <div style={{ padding: '14px 34px 10px', borderRadius: 22, border: '6px solid #111', background: '#ffd23a', color: '#111', fontFamily: 'CapSans', fontSize: 64, boxShadow: '0 8px 0 #111', whiteSpace: 'nowrap' }}>{b.text}</div>
      </div>
    );
  };
  return Hud;
};
