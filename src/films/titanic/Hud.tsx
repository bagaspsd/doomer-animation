// The HUD: a timeline badge top-left (it glitch-swaps at the flip) and big callouts for the cutaway and the payoff. A pure function of t.
import React from 'react';
import { T, glitch } from './times';

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const GARBLE = 'ABCDEFGHKMNPRSTUVWXYZ0123456789#%&/<>=';
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

function scramble(target: string, swap: number, t: number) {
  if (swap <= 0.001) return target;
  const f = Math.floor(t * 30);
  const done = Math.floor((1 - swap) * target.length);
  let out = '';
  for (let i = 0; i < target.length; i++) {
    const ch = target[i];
    if (ch === ' ' || ch === ':' || ch === '|') out += ch;
    else if (i < done) out += ch;
    else out += GARBLE[Math.floor(hash(i * 3.1 + f) * GARBLE.length)];
  }
  return out;
}

const pill = (bg: string): React.CSSProperties => ({
  position: 'absolute',
  left: 48,
  top: 140,
  padding: '10px 24px 8px',
  borderRadius: 18,
  border: '5px solid #111',
  background: bg,
  color: '#fff',
  fontFamily: 'CapSans',
  fontSize: 40,
  letterSpacing: '0.02em',
  boxShadow: '0 6px 0 #111',
  whiteSpace: 'nowrap',
});

const call = (bg: string, top: number): React.CSSProperties => ({
  position: 'absolute',
  left: 0,
  right: 0,
  top,
  margin: '0 auto',
  width: 'fit-content',
  padding: '14px 34px 10px',
  borderRadius: 22,
  border: '6px solid #111',
  background: bg,
  color: '#fff',
  fontFamily: 'CapSans',
  fontSize: 58,
  lineHeight: 1.05,
  textAlign: 'center',
  boxShadow: '0 8px 0 #111',
  WebkitTextStroke: '3px #111',
  paintOrder: 'stroke fill',
});

export const TitanicHud: React.FC<{ t: number }> = ({ t }) => {
  const els: React.ReactNode[] = [];
  const g = glitch(t);
  // the timeline badge
  if (t >= T.wait && t < T.now) els.push(<div key="b" style={pill('#b8231a')}>{scramble('TIMELINE A: REAL 1912', 1 - clamp((t - T.wait) / 0.35), t)}</div>);
  if (t >= T.now && t < T.what1 + 0.6) els.push(<div key="b" style={{ ...pill('#b8231a'), opacity: 0.9 }}>{scramble('TIMELINE A: REAL 1912', clamp(g * 1.2), t)}</div>);
  if (t >= T.what1 + 0.6) els.push(<div key="b" style={pill('#1f8a3a')}>{scramble('TIMELINE B: HEAD-ON', 1 - clamp((t - T.what1 - 0.6) / 0.5), t)}</div>);
  // the VHS on-screen display while it rewinds
  if (t >= T.now && t < T.now + 0.9) {
    els.push(
      <div key="vhs" style={{ position: 'absolute', left: 60, top: 1500, fontFamily: 'Inter', fontWeight: 900, fontSize: 64, color: '#fff', textShadow: '0 0 6px #5fe, 3px 0 #f06' }}>
        {'◀◀ REW'}
      </div>,
    );
  }
  // the cutaway callouts
  const place = 262;
  if (t >= T.here && t < T.built - 0.2) els.push(<div key="c1" style={call('#1d5fd6', place)}>HOW IT WORKS</div>);
  if (t >= T.built && t < T.swerving) els.push(<div key="c2" style={call('#1d5fd6', place)}>{t < T.ice3 ? 'BUILT LIKE…' : '16 WATERTIGHT WALLS'}</div>);
  if (t >= T.swerving && t < T.but) els.push(<div key="c3" style={call('#c4311f', place)}>SWERVE: 6 FLOODED<br />SHIP SINKS</div>);
  if (t >= T.but && t < T.in2) els.push(<div key="c4" style={call('#1f8a3a', place)}>{t < T.slam ? 'HEAD-ON: ONLY 2 CRUSHED' : 'DOORS SHUT. OCEAN LOCKED OUT'}</div>);
  // the payoff
  if (t >= T.no && t < T.safety) els.push(<div key="p2" style={call('#444', place)}>{t < T.blockbuster ? 'NO FAMOUS WRECK' : 'NO BLOCKBUSTER'}</div>);
  if (t >= T.safety) els.push(<div key="p3" style={call('#444', place)}>SAFETY LAWS: NEVER WRITTEN</div>);
  return <>{els}</>;
};
