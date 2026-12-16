// The blocky rig's numbers, from the user's hard spec. blocky.ts draws with ONLY these constants (plus its own layout px for the
// body blocks); scripts/measure_rig.mjs measures them back off rendered pixels and fails if they drift.
// Units: canvas layout px (the character canvas is 1024 x 1024 layout px, drawn at 2x). head_width is the head block's width.
export const HEAD_W = 196;

// ---- B. face, all fractions of head_width. ROUND 3: calibrated on the user's target image (target_hands_faces.jpg: colonel head 273 px
// wide: eyes are small vertical ovals 18 x 39 px, 0.21 head widths apart; the smile arc is 0.19 head widths half wide; every face line
// is as heavy as the body outline).
export const EYE_RX = 0.034 * HEAD_W; // eye oval half width (target 0.066 head widths wide)
export const EYE_RY = 0.07 * HEAD_W; // eye oval half height (target 0.143 head widths tall)
export const EYE_R = Math.sqrt(EYE_RX * EYE_RY); // equivalent dot radius: 0.048 head widths (dia 0.095, within the old 0.08-0.10)
export const EYE_D = 2 * EYE_R;
export const EYE_SPACING = 0.22 * HEAD_W; // centre to centre (target 0.21)
export const EYE_DX = EYE_SPACING / 2;
export const EYE_FROM_CHIN = 0.45; // eye centre this many head widths above the chin (target 0.42-0.53)
export const SHOCK_EYE_MAX = 1.25; // shock may enlarge the eyes up to this
export const BROW_HALF = 0.085 * HEAD_W; // a brow is one short arc
export const BROW_DY = 0.13 * HEAD_W; // brow centre above the eye centre
export const MOUTH_DY = 0.3 * HEAD_W; // mouth centre below the eye centre
export const MOUTH_HALF = 0.18 * HEAD_W; // the smile / frown arc's half width (target 0.19, neutral line shorter)
export const FACE_SNAP_FRAMES = 2.5; // expression changes ease over 2-3 frames at 30 fps
export const FPS = 30;

/** The hat/hair line, px below the top of the head block (where the visible face starts; used for the brow room only). */
export function faceTop(hat: string): number {
  switch (hat) {
    case 'cap': return 70; // the visor's lower edge
    case 'flatcap': return 14;
    case 'beanie': return 26;
    default: return 34; // hair
  }
}
/** Eye centre y relative to the head block's top: EYE_FROM_CHIN head widths above the chin. */
export function eyeY(_hat: string, headH: number): number {
  return headH - EYE_FROM_CHIN * HEAD_W;
}

// ---- C. outline: ONE weight for body, limbs, details AND face lines (target: about 0.03 head widths; was 0.018)
export const OUTLINE = 0.03 * HEAD_W;
export const STROKE = OUTLINE; // every face line (was 0.7 x eye diameter)

// ---- A. arms
export const SLEEVE_W = 96; // sleeve fill width (the ink stroke is SLEEVE_W + 2 OUTLINE)
export const HAND_W_RATIO = 1.1; // hand silhouette width / cuff silhouette width (target: mittens a little wider than the cuff)
export const HAND_W = (SLEEVE_W + 2 * OUTLINE) * HAND_W_RATIO - OUTLINE; // the hand's path width: silhouette = ratio x the cuff's
export const ELBOW_MIN_DEG = 135; // ordinary gestures: interior angle 135-165 (180 = straight)
export const ELBOW_MAX_DEG = 165;
export const TIGHT_ELBOW_MIN_DEG = 70; // phone to ear, hands to head, point-up, slam wind-up, cross arms
const D2R = Math.PI / 180;
export const BEND_MIN = Math.PI - ELBOW_MAX_DEG * D2R; // bend = pi - interior
export const BEND_MAX = Math.PI - ELBOW_MIN_DEG * D2R;
export const TIGHT_BEND_MAX = Math.PI - TIGHT_ELBOW_MIN_DEG * D2R;
/** Clamp an elbow bend (radians; interior angle = pi - bend). tight 0..1 blends the ordinary range into the per-gesture override. */
export function clampBend(bend: number, tight = 0): number {
  const k = Math.max(0, Math.min(1, tight));
  const hi = BEND_MAX + (TIGHT_BEND_MAX - BEND_MAX) * k;
  const lo = BEND_MIN * (1 - k);
  return Math.max(lo, Math.min(hi, bend));
}
export const interiorDeg = (bend: number) => 180 - (bend * 180) / Math.PI;
