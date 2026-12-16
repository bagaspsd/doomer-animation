// ---- measured camera constants (docs/motion/CAMERA_CURVES.md; six references, 389 s; speeds in % of the frame WIDTH per 30 fps frame)
export type MoveClass = 'decay' | 'ramp' | 'bell' | 'drift' | 'other';
export const REF_CAMERA = {
  /** the references have no handheld: <= 0.4 px at 0.3-1 Hz, 0.04 px above 3 Hz, roll 0.02 deg. Leave `amount` at 0 (0.1 = a trace). */
  handheld: { amount: 0 },
  /** directional blur length / px per frame: median 0.003, max 0.03 -> no shutter blur at all */
  shutterFraction: 0, blurSubframes: 1,
  /** share of moving shots by velocity-profile class (125 shots, 6 references) */
  classMix: { decay: 0.38, ramp: 0.29, bell: 0.15, drift: 0.10, other: 0.08 } as Record<MoveClass, number>,
  /** v / v_peak at u = 0, .1, ... 1 of the shot (median of the class). decay = starts at peak, ease-out (reaches 0.37 at u = 0.30); ramp = still, then accelerates into the cut */
  speedCurve: {
    decay: [1.0, 0.79, 0.62, 0.37, 0.25, 0.17, 0.12, 0.12, 0.08, 0.07, 0.06],
    ramp:  [0.05, 0.08, 0.09, 0.09, 0.08, 0.10, 0.12, 0.10, 0.33, 0.78, 0.97],
    bell:  [0.12, 0.16, 0.35, 0.42, 0.46, 0.40, 0.18, 0.23, 0.13, 0.07, 0.05],
    drift: [0.76, 0.79, 0.81, 0.81, 0.83, 0.91, 0.94, 0.91, 0.93, 0.78, 0.69],
    other: [0.57, 0.59, 0.65, 0.36, 0.36, 0.23, 0.25, 0.19, 0.11, 0.16, 0.53],
  } as Record<MoveClass, number[]>,
  /** per class: peak image speed %W/frame and shot length s, [p10, median, p90] */
  peakSpeed: { decay: [0.9, 3.5, 7.6], ramp: [1.6, 3.5, 9.5], bell: [0.8, 2.7, 13.8], drift: [0.35, 0.48, 3.1], other: [0.9, 2.6, 5.9] } as Record<MoveClass, number[]>,
  shotLen:   { decay: [0.63, 1.57, 3.5], ramp: [0.77, 1.55, 5.5], bell: [1.6, 2.8, 6.3], drift: [0.54, 1.03, 1.56], other: [1.8, 2.4, 6.9] } as Record<MoveClass, number[]>,
  /** a fast move (whip / zoom whip / link): 12.8 per minute (7.6-23 by video) */
  whip: {
    perMinute: 12.8, peakSpeed: [4.0, 6.7, 15.8],          // %W/frame [p10, median, p90]
    durHalfPeak: [0.2, 0.47, 0.97], durTotal: [0.33, 0.67, 1.17], // seconds; bell-shaped, peak at 0.44 of the event (0.2-0.75)
    zoomShare: 0.54,                                         // 54 % zoom-dominated, 46 % pan/tilt
    netZoomPct: [-78, -4, 400],                              // % (scale change over the event)
    netPanW: [12, 56, 111],                                  // % of frame width
    rollDeg: [0.1, 2.7, 19], rollOver3degShare: 0.47,        // |net roll| of the event
    afterSpeedOverPeak: [0.8, 1.0],                          // the next shot starts at 0.8-1.0 of the peak and decays as `decay`
  },
  roll: { perShotAbsDeg: [0.12, 1.4, 12] },                  // |net roll| per moving shot [p10, median, p90]; smooth, no noise
  stillShare: 0.40,                                          // share of frames with image speed < 0.25 %W/frame (0.14-0.61 by video)
  lag: { tauSec: 0.22 },                                     // critically damped follower: decay shots fall to 0.37 of peak 0.47 s after the peak -> tau = 0.47 / 2.1
  rack: { frames: [4, 9, 22], softSigmaPx: [0.8, 2.0, 3.0], maxSigmaPx: 5.4 },   // focus change duration; extra Gaussian sigma at 1080 wide
  lensVfovDeg: { p25: 52, median: 76, p75: 89 },
  push: { dollyShare: 0.77, lensShare: 0.23 },               // slow pushes: parallax (dolly-like or mixed) 77 %; fast zoom whips: 47 % lens-like
  pulses: { zoomPctMax: 2, widthFrames: 8 },
} as const;

/** position profile 0..1 from a speed table (linear speed between the 11 samples, integrated and normalised): use as the ease of a move */
export function profileFromSpeedTable(tab: readonly number[]): (u: number) => number {
  const n = tab.length - 1, N = 400, cum = new Float64Array(N + 1);
  const sp = (x: number) => { const p = Math.min(Math.max(x, 0), 1) * n, i = Math.min(n - 1, Math.floor(p)); return tab[i] + (tab[i + 1] - tab[i]) * (p - i); };
  for (let k = 1; k <= N; k++) cum[k] = cum[k - 1] + 0.5 * (sp((k - 1) / N) + sp(k / N)) / N;
  const tot = cum[N];
  return (u: number) => { const x = Math.min(Math.max(u, 0), 1) * N, i = Math.min(N - 1, Math.floor(x)); return (cum[i] + (cum[i + 1] - cum[i]) * (x - i)) / tot; };
}
/** draw a class by the measured mix; u uniform [0,1) */
export function pickMoveClass(u: number): MoveClass {
  let a = u; for (const k of Object.keys(REF_CAMERA.classMix) as MoveClass[]) { a -= REF_CAMERA.classMix[k]; if (a <= 0) return k; } return 'other';
}
