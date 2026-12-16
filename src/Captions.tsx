// The captions, set per film (FilmDef.captions) from the reference teardown (teardown/pacing_spec.md, five reference shorts).
// MEASURED LOOK (defaults): captions are on screen 99.9 % of the time -- no gaps -- and switch EXACTLY on the spoken word (median
// offset 0.00 s, no lead); 1-3 words each (about 60 % one word, 33 % two, 6 % three; a caption stays up >= ~0.3 s, so fast
// speech groups short words: "put a", "ball in", "a dragon's"); never across a comma or a full stop; white #FFF, heavy rounded
// grotesque (the reference is Montserrat-ExtraBold-like; the nearest open face we have is Inter Black), ~78 px (Inter Black matches the reference's text width only at that size; it is narrower than Montserrat) at 1080 wide
// (text height ~52 px incl. outline, "bronze" = 248 px wide), thick near-black outline ~4 px + soft shadow, centre y = 0.704
// of the height, horizontally centred, NO pop / scale animation and NO emphasis colour (hard swap).
// `words: 0` (the new default) = that grouping.  `words: n >= 1` keeps the old fixed-size grouping so old films render as before.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { CaptionStyle, Word } from './types';
import { captionAt, CaptionGroup, groupCaptions } from './engine/kit/planner';

/** CaptionStyle plus the new optional fields (add them to types.ts when merging: all are optional) */
export interface CaptionStyleExt extends CaptionStyle {
  /** auto-group (words = 0) tuning */
  maxWords?: number;
  /** seconds a pop-in scale animation lasts (0 = none, the measured look) */
  pop?: number;
  /** words in this list get `emphColor` (the references use none; for films that want one) */
  emphasis?: string[];
  emphColor?: string;
  /** letter-spacing in em */
  tracking?: number;
  /** keep the last caption up this long after its word, seconds */
  tailHold?: number;
}

export const DEFAULT_CAPTIONS: CaptionStyleExt = {
  words: 0, // 0 = the measured auto grouping (1-3 words)
  minHold: 0.2,
  y: 0.704,
  lead: 0,
  font: 'Inter',
  weight: 900,
  size: 78,
  color: '#FFFFFF',
  stroke: 10,
  strokeColor: '#060505',
  shadow: '0px 3px 7px rgba(0,0,0,0.6)',
  pop: 0,
  tracking: 0,
  tailHold: 0.6,
};

/** the pre-round-8 look (Archivo Black, 1 word, 0.13 s ahead) for films that want it back: captions: LEGACY_CAPTIONS */
export const LEGACY_CAPTIONS: Partial<CaptionStyleExt> = {
  words: 1, minHold: 0.65, y: 0.704, lead: 0.13, font: 'CapSans', weight: 900, size: 74, color: '#FCFCFA', stroke: 6, strokeColor: '#080606',
  shadow: '0px 4px 8px rgba(0,0,0,0.55)',
};

interface Group {
  s: number;
  e: number;
  text: string;
  spk?: 'N' | 'C' | 'G';
}

/** old fixed-size grouping (kept as it was): words in groups of `per`, broken at punctuation */
function groups(words: Word[], per: number, minHold: number): Group[] {
  const out: Group[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (!cur.length) return;
    out.push({ s: cur[0].s, e: cur[cur.length - 1].e, spk: cur[0].spk, text: cur.map((w) => w.w + w.p).join(' ').replace(/["“”]/g, '') });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    if (per > 1 && /[.,!?;:]/.test(words[i].p)) {
      flush();
      continue;
    }
    if (cur.length >= per) {
      const nxt = words[i + 1];
      if (per > 1 && nxt && cur.length < per + 1 && nxt.s - cur[0].s < minHold) continue;
      flush();
    }
  }
  flush();
  return out;
}

/** the caption on screen at time t (pure; exported so a film or the QA tool can ask without React) */
export function captionTextAt(words: Word[], t: number, style?: Partial<CaptionStyleExt>): { text: string; spk?: 'N' | 'C' | 'G'; since: number } | null {
  const c = { ...DEFAULT_CAPTIONS, ...style };
  if (c.words === 0) {
    const g = captionAt(groupCaptions(words, { maxWords: c.maxWords, minHold: c.minHold, lead: c.lead, keepLastFor: c.tailHold }), t);
    return g ? { text: g.text, spk: g.spk as 'N' | 'C' | 'G' | undefined, since: t - g.s } : null;
  }
  const gs = groups(words, c.words, c.minHold);
  for (let i = 0; i < gs.length; i++) {
    const on = gs[i].s - c.lead;
    const off = i + 1 < gs.length ? Math.max(gs[i + 1].s - c.lead, gs[i].e) : gs[i].e + 0.6;
    if (t >= on && t < off) return { text: gs[i].text, spk: gs[i].spk, since: t - on };
  }
  return null;
}

export const Captions: React.FC<{ words: Word[]; style?: Partial<CaptionStyleExt> }> = ({ words, style }) => {
  const c = { ...DEFAULT_CAPTIONS, ...style };
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const t = frame / fps;
  // the grouping is a pure function of the words and the style: compute once
  const auto = React.useMemo<CaptionGroup[]>(
    () => (c.words === 0 ? groupCaptions(words, { maxWords: c.maxWords, minHold: c.minHold, lead: c.lead, keepLastFor: c.tailHold }) : []),
    [words, c.words, c.maxWords, c.minHold, c.lead, c.tailHold],
  );
  const gs = React.useMemo(() => (c.words === 0 ? [] : groups(words, c.words, c.minHold)), [words, c.words, c.minHold]);
  let shown: string | null = null;
  let shownSpk: 'N' | 'C' | 'G' | undefined;
  let since = 0;
  if (c.words === 0) {
    const g = captionAt(auto, t);
    if (g) {
      shown = g.text;
      shownSpk = g.spk as 'N' | 'C' | 'G' | undefined;
      since = t - g.s;
    }
  } else {
    for (let i = 0; i < gs.length; i++) {
      const on = gs[i].s - c.lead;
      const off = i + 1 < gs.length ? Math.max(gs[i + 1].s - c.lead, gs[i].e) : gs[i].e + 0.6;
      if (t >= on && t < off) {
        shown = gs[i].text;
        shownSpk = gs[i].spk;
        since = t - on;
      }
    }
  }
  if (!shown) return null;
  // optional pop-in (the measured look has none: pop = 0)
  let scale = 1;
  if (c.pop && c.pop > 0 && since < c.pop) {
    const k = since / c.pop;
    scale = 0.82 + 0.18 * (1 - Math.pow(1 - k, 3)) + 0.06 * Math.sin(k * Math.PI);
  }
  const emph = c.emphasis && c.emphasis.some((e) => shown!.toLowerCase().replace(/[^a-z0-9' ]/g, '').split(' ').includes(e.toLowerCase()));
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute',
          left: 40,
          right: 40,
          top: height * c.y,
          transform: `translateY(-50%) scale(${scale})`,
          textAlign: 'center',
          fontFamily: c.font === 'Inter' ? '"Inter", "CapSans", sans-serif' : c.font,
          fontWeight: c.weight,
          fontSize: c.size,
          lineHeight: c.words === 0 ? 1.1 : undefined,
          letterSpacing: c.tracking ? `${c.tracking}em` : c.font === 'CapSans' ? '-0.015em' : c.words === 0 ? '-0.01em' : '0.005em',
          color: (emph && c.emphColor) || (shownSpk && c.speakerColors?.[shownSpk]) || c.color,
          WebkitTextStroke: c.stroke ? `${c.stroke}px ${c.strokeColor}` : undefined,
          paintOrder: 'stroke fill',
          textShadow: c.shadow,
          whiteSpace: c.words !== 1 ? 'nowrap' : undefined,
        }}
      >
        {shown}
      </div>
    </AbsoluteFill>
  );
};
