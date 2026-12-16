// transitions.ts: the screen-space half of the vfx kit (agent vfx): cuts' companions (dissolve, whip, wipe, push, zoom-through,
// iris, flash, dip, glitch) and one-shot screen punches (shake, zoom punch, chromatic aberration pulse, vignette punch,
// flash frame, glitch, speed lines, hit-stop).
//
// Everything is a pure function of t. Three layers, use what you need:
//   1. FxTimeline      -- CPU: you add events ("shake at 4.2 s"), it evaluates to a plain FxState at any t. Also
//                         warpTime(t) (hit-stop), cameraShake(t) (a 3D camera offset) and zoomFov(t).
//   2. FX_GLSL         -- GLSL chunk (fxWarp / fxTransition / fxPost) + FX_UNIFORM_NAMES + applyFxState(): the contract the
//                         post agent can host INSIDE Core's final pass (call fxWarp(uv) before sampling tAcc, fxPost(c, uv)
//                         after the grade). See HANDOFF.md "Hosting inside core.ts".
//   3. ScreenFx        -- a standalone pass that needs NO change to core.ts: after core.finish() the frame is on the canvas; the pass copies the
//                         canvas into a texture (renderer.copyFramebufferToTexture) and redraws it with the effects. For a
//                         two-shot transition: finish shot A, fx.capture('A'); finish shot B, fx.apply(state). When no effect is
//                         active apply() returns false and costs nothing.
//
//   const tl = new FxTimeline()
//     .transition('whip', 12.4, 0.28, { dir: [1, 0] })
//     .shake(15.0, { amp: 0.012, dur: 0.5 }).zoomPunch(15.0, { amount: 0.07 }).flash(15.0, { dur: 0.1 }).chroma(15.0, { amount: 0.01 });
//   // per frame:
//   const st = tl.eval(t);                       // hit-stop: use tl.warpTime(t) as the film clock for animation first
//   if (st.trans) { renderShot(st.trans.from, t); core.finish(g); fx.capture('A'); }   // outgoing shot
//   renderShot(current, t); core.finish(g); fx.apply(st);                               // incoming / only shot
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { clamp01, easeInOutCubic, easeOutCubic, noise1, smoothstep } from '../util';

// ------------------------------------------------------------------------------------------------ state
export type TransitionKind = 'dissolve' | 'whip' | 'wipe' | 'push' | 'zoom' | 'iris' | 'flash' | 'dip' | 'glitch';
export const TRANSITION_ID: Record<TransitionKind, number> = { dissolve: 1, whip: 2, wipe: 3, push: 4, zoom: 5, iris: 6, flash: 7, dip: 8, glitch: 9 };

export interface TransitionState {
  kind: TransitionKind;
  /** 0 = shot A (outgoing) only, 1 = shot B only */
  k: number;
  dir: [number, number];
  /** soft edge width (wipe) / blur strength multiplier (whip, zoom) */
  soft: number;
  /** iris centre / zoom centre, 0-1 of the frame */
  center: [number, number];
  /** kind specific: iris: 1 = closes onto B (A shrinks to a dot, B revealed behind), 0 = opens (B grows out of a dot) */
  param: number;
  /** the dip colour / flash colour */
  color: [number, number, number];
}

export interface FxState {
  /** screen shake as an offset in frame fractions and a roll in radians */
  shake: { x: number; y: number; roll: number };
  /** >= 1: the zoom punch scale, about zoomCenter */
  zoom: number;
  zoomCenter: [number, number];
  chroma: number;
  vignette: number;
  flash: { color: [number, number, number]; amount: number };
  glitch: number;
  speed: { amount: number; cx: number; cy: number };
  trans: TransitionState | null;
  /** film seconds, for the effects' own hand-drawn flicker clocks (quantised inside the shader) */
  time: number;
}

export const IDLE_STATE: FxState = { shake: { x: 0, y: 0, roll: 0 }, zoom: 1, zoomCenter: [0.5, 0.5], chroma: 0, vignette: 0, flash: { color: [1, 1, 1], amount: 0 }, glitch: 0, speed: { amount: 0, cx: 0.5, cy: 0.5 }, trans: null, time: 0 };

export function stateIsActive(s: FxState) {
  return !!s.trans || s.zoom > 1.0005 || s.chroma > 0.0003 || s.vignette > 0.003 || s.flash.amount > 0.003 || s.glitch > 0.003 || s.speed.amount > 0.003 || Math.abs(s.shake.x) + Math.abs(s.shake.y) + Math.abs(s.shake.roll) > 1e-5;
}

// ------------------------------------------------------------------------------------------------ envelopes
/** punch envelope: reaches 1 within `attack` seconds, then decays to 0 at `dur` along a power curve (hits feel snappy, tails soft) */
export function punch(age: number, dur: number, attack = 0.03, power = 2): number {
  if (age < 0 || age >= dur) return 0;
  if (age < attack) return easeOutCubic(age / attack);
  return Math.pow(1 - (age - attack) / Math.max(dur - attack, 1e-4), power);
}

const rgbOf = (c: string | [number, number, number]): [number, number, number] => {
  if (Array.isArray(c)) return c;
  const k = new THREE.Color(c);
  return [k.r, k.g, k.b];
};

interface ShakeEv { t: number; amp: number; dur: number; freq: number; roll: number }
interface PunchEv { t: number; amount: number; dur: number; attack: number; power: number; extra?: number; cx?: number; cy?: number; color?: [number, number, number] }
interface TransEv { t: number; dur: number; kind: TransitionKind; dir: [number, number]; soft: number; center: [number, number]; param: number; color: [number, number, number]; ease: (x: number) => number }
interface SpeedEv { t0: number; t1: number; amount: number; cx: number; cy: number }
interface StopEv { t: number; dur: number }

/** Build the timeline once per film (it is data); eval(t) is cheap and pure. */
export class FxTimeline {
  private shakes: ShakeEv[] = [];
  private zooms: PunchEv[] = [];
  private chromas: PunchEv[] = [];
  private vigs: PunchEv[] = [];
  private flashes: PunchEv[] = [];
  private glitches: PunchEv[] = [];
  private speeds: SpeedEv[] = [];
  private trans: TransEv[] = [];
  private stops: StopEv[] = [];

  /** screen shake: amp in frame fractions (0.012 = 13 px at 1080), decays over dur; freq Hz of the jitter. ~0.4-0.6 s after a big hit */
  shake(t: number, o: { amp?: number; dur?: number; freq?: number; roll?: number } = {}) {
    this.shakes.push({ t, amp: o.amp ?? 0.012, dur: o.dur ?? 0.5, freq: o.freq ?? 26, roll: o.roll ?? 0.25 });
    return this;
  }
  /** zoom punch: scales in about center within one or two frames, eases back (a "hit" or a beat) */
  zoomPunch(t: number, o: { amount?: number; dur?: number; attack?: number; center?: [number, number] } = {}) {
    this.zooms.push({ t, amount: o.amount ?? 0.07, dur: o.dur ?? 0.3, attack: o.attack ?? 0.04, power: 2, cx: o.center?.[0] ?? 0.5, cy: o.center?.[1] ?? 0.5 });
    return this;
  }
  /** chromatic aberration pulse: R and B split radially by amount (fraction of the frame at the edge) */
  chroma(t: number, o: { amount?: number; dur?: number } = {}) {
    this.chromas.push({ t, amount: o.amount ?? 0.012, dur: o.dur ?? 0.35, attack: 0.02, power: 2 });
    return this;
  }
  /** vignette punch: edges darken by amount 0..1 */
  vignette(t: number, o: { amount?: number; dur?: number; attack?: number } = {}) {
    this.vigs.push({ t, amount: o.amount ?? 0.55, dur: o.dur ?? 0.5, attack: o.attack ?? 0.05, power: 1.5 });
    return this;
  }
  /** flash frame(s): the picture goes to color for `dur` (0.05-0.12 s) and back */
  flash(t: number, o: { amount?: number; dur?: number; color?: string | [number, number, number]; attack?: number } = {}) {
    this.flashes.push({ t, amount: o.amount ?? 0.9, dur: o.dur ?? 0.12, attack: o.attack ?? 0.012, power: 1.6, color: rgbOf(o.color ?? '#ffffff') });
    return this;
  }
  /** glitch burst: row tears, block shifts, RGB split, a few flipped colour lines */
  glitch(t: number, o: { amount?: number; dur?: number } = {}) {
    this.glitches.push({ t, amount: o.amount ?? 1, dur: o.dur ?? 0.3, attack: 0.01, power: 0.8 });
    return this;
  }
  /** radial speed lines from (cx, cy) between t0 and t1, flickering at 15 fps */
  speedLines(t0: number, t1: number, o: { amount?: number; cx?: number; cy?: number } = {}) {
    this.speeds.push({ t0, t1, amount: o.amount ?? 1, cx: o.cx ?? 0.5, cy: o.cy ?? 0.5 });
    return this;
  }
  /** hit-stop: the film clock freezes for dur seconds (0.06-0.12 s) at t. Use warpTime(t) for animations, NOT for audio */
  hitStop(t: number, dur = 0.09) {
    this.stops.push({ t, dur });
    this.stops.sort((a, b) => a.t - b.t);
    return this;
  }
  /** a transition from the outgoing shot (A) into the incoming shot (B) starting at t. Measured in the references: dissolve 0.13-0.3 s
   *  (4-9 frames at 30 fps, slight scale drift), most "transitions" are plain cuts. */
  transition(kind: TransitionKind, t: number, dur?: number, o: { dir?: [number, number]; soft?: number; center?: [number, number]; param?: number; color?: string | [number, number, number]; ease?: (x: number) => number } = {}) {
    const d = dur ?? ({ dissolve: 0.25, whip: 0.28, wipe: 0.35, push: 0.3, zoom: 0.4, iris: 0.5, flash: 0.22, dip: 0.4, glitch: 0.3 } as Record<TransitionKind, number>)[kind];
    this.trans.push({ t, dur: d, kind, dir: o.dir ?? [1, 0], soft: o.soft ?? 1, center: o.center ?? [0.5, 0.5], param: o.param ?? 0, color: rgbOf(o.color ?? (kind === 'dip' ? '#000000' : '#ffffff')), ease: o.ease ?? easeInOutCubic });
    return this;
  }

  /** the film clock after hit-stops: continuous, flat during each stop */
  warpTime(t: number): number {
    let acc = 0;
    for (const s of this.stops) {
      if (t <= s.t) break;
      acc += Math.min(t - s.t, s.dur);
    }
    return t - acc;
  }

  /** a 3D camera offset for the same shakes (metres at distance 1 -> scale by your camera distance), so shake can happen in the world instead of the post pass */
  cameraShake(t: number): { x: number; y: number; roll: number } {
    const s = this.shakeAt(t);
    return { x: s.x, y: s.y, roll: s.roll };
  }
  /** fov multiplier for the zoom punch in the 3D camera: multiply your fov by this (< 1 when punching in) */
  zoomFov(t: number): number {
    return 1 / this.zoomAt(t);
  }

  private shakeAt(t: number) {
    let x = 0, y = 0, roll = 0;
    for (const e of this.shakes) {
      const age = t - e.t;
      const k = punch(age, e.dur, 0.012, 2);
      if (k <= 0) continue;
      const tt = age * e.freq;
      x += noise1(tt, 11 + e.t * 3) * e.amp * k;
      y += noise1(tt, 23 + e.t * 3) * e.amp * k * 0.8;
      roll += noise1(tt, 37 + e.t * 3) * e.amp * e.roll * k;
    }
    return { x, y, roll };
  }
  private zoomAt(t: number) {
    let z = 1;
    for (const e of this.zooms) z += e.amount * punch(t - e.t, e.dur, e.attack, e.power);
    return z;
  }

  eval(t: number): FxState {
    const s: FxState = { shake: this.shakeAt(t), zoom: this.zoomAt(t), zoomCenter: [0.5, 0.5], chroma: 0, vignette: 0, flash: { color: [1, 1, 1], amount: 0 }, glitch: 0, speed: { amount: 0, cx: 0.5, cy: 0.5 }, trans: null, time: t };
    let zw = 0;
    for (const e of this.zooms) {
      const k = punch(t - e.t, e.dur, e.attack, e.power);
      if (k > zw) { zw = k; s.zoomCenter = [e.cx ?? 0.5, e.cy ?? 0.5]; }
    }
    for (const e of this.chromas) s.chroma += e.amount * punch(t - e.t, e.dur, e.attack, e.power);
    for (const e of this.vigs) s.vignette = Math.max(s.vignette, e.amount * punch(t - e.t, e.dur, e.attack, e.power));
    for (const e of this.flashes) {
      const k = e.amount * punch(t - e.t, e.dur, e.attack, e.power);
      if (k > s.flash.amount) s.flash = { color: e.color ?? [1, 1, 1], amount: k };
    }
    for (const e of this.glitches) s.glitch = Math.max(s.glitch, e.amount * punch(t - e.t, e.dur, e.attack, e.power));
    for (const e of this.speeds) {
      if (t >= e.t0 && t <= e.t1) {
        const k = e.amount * smoothstep(e.t0, e.t0 + 0.08, t) * (1 - smoothstep(e.t1 - 0.12, e.t1, t));
        if (k > s.speed.amount) s.speed = { amount: k, cx: e.cx, cy: e.cy };
      }
    }
    for (const e of this.trans) {
      if (t >= e.t && t <= e.t + e.dur) {
        s.trans = { kind: e.kind, k: e.ease(clamp01((t - e.t) / e.dur)), dir: e.dir, soft: e.soft, center: e.center, param: e.param, color: e.color };
        break;
      }
    }
    return s;
  }

  /** the shot that must still be drawn as the outgoing picture at t, if a transition is running (so the caller knows to render both) */
  transitionAt(t: number): TransitionState | null {
    return this.eval(t).trans;
  }
}

// ------------------------------------------------------------------------------------------------ GLSL
/** Uniform names the chunk reads. Types: uFxShake vec3 (x, y, roll), uFxZoom vec3 (scale, cx, cy), uFxChroma float, uFxVig float,
 *  uFxFlash vec4 (rgb, amount), uFxGlitch float, uFxSpeed vec3 (amount, cx, cy), uFxTrans vec4 (kind, k, dirx, diry),
 *  uFxTrans2 vec4 (soft, cx, cy, param), uFxTransCol vec3, uFxTime float, uFxAspect float (h / w). */
export const FX_UNIFORM_NAMES = ['uFxShake', 'uFxZoom', 'uFxChroma', 'uFxVig', 'uFxFlash', 'uFxGlitch', 'uFxSpeed', 'uFxTrans', 'uFxTrans2', 'uFxTransCol', 'uFxTime', 'uFxAspect'] as const;

export function fxUniforms(aspectHW = 1920 / 1080): Record<string, THREE.IUniform> {
  return {
    uFxShake: { value: new THREE.Vector3() }, uFxZoom: { value: new THREE.Vector3(1, 0.5, 0.5) }, uFxChroma: { value: 0 }, uFxVig: { value: 0 },
    uFxFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uFxGlitch: { value: 0 }, uFxSpeed: { value: new THREE.Vector3() },
    uFxTrans: { value: new THREE.Vector4(0, 0, 1, 0) }, uFxTrans2: { value: new THREE.Vector4(1, 0.5, 0.5, 0) }, uFxTransCol: { value: new THREE.Vector3(1, 1, 1) },
    uFxTime: { value: 0 }, uFxAspect: { value: aspectHW },
  };
}

export function applyFxState(u: Record<string, THREE.IUniform>, s: FxState) {
  u.uFxShake.value.set(s.shake.x, s.shake.y, s.shake.roll);
  u.uFxZoom.value.set(s.zoom, s.zoomCenter[0], s.zoomCenter[1]);
  u.uFxChroma.value = s.chroma;
  u.uFxVig.value = s.vignette;
  u.uFxFlash.value.set(s.flash.color[0], s.flash.color[1], s.flash.color[2], s.flash.amount);
  u.uFxGlitch.value = s.glitch;
  u.uFxSpeed.value.set(s.speed.amount, s.speed.cx, s.speed.cy);
  u.uFxTime.value = s.time;
  const tr = s.trans;
  if (tr) {
    u.uFxTrans.value.set(TRANSITION_ID[tr.kind], tr.k, tr.dir[0], tr.dir[1]);
    u.uFxTrans2.value.set(tr.soft, tr.center[0], tr.center[1], tr.param);
    u.uFxTransCol.value.set(tr.color[0], tr.color[1], tr.color[2]);
  } else u.uFxTrans.value.set(0, 0, 1, 0);
}

/** The shader chunk. Hosting inside another pass: declare `uniform sampler2D tA, tB;` (tB only if you do transitions) then
 *    vec2 uv = fxWarp(vUv);  vec3 c = fxTransition(tA, tB, vUv);   // does warp + chroma + transitions
 *    c = fxPost(c, vUv);                                            // glitch colour, vignette, flash, speed lines
 *  fxTransition(tA, tB, uv) with uFxTrans.x == 0 is just the warped, chroma-split sample of tA. */
export const FX_GLSL = /* glsl */ `
uniform vec3 uFxShake; uniform vec3 uFxZoom; uniform float uFxChroma; uniform float uFxVig; uniform vec4 uFxFlash; uniform float uFxGlitch;
uniform vec3 uFxSpeed; uniform vec4 uFxTrans; uniform vec4 uFxTrans2; uniform vec3 uFxTransCol; uniform float uFxTime; uniform float uFxAspect;
float fxH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fxH1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
vec2 fxRot(vec2 uv, float a) { vec2 d = uv - 0.5; d.x /= uFxAspect; float c = cos(a), s = sin(a); d = vec2(c * d.x - s * d.y, s * d.x + c * d.y); d.x *= uFxAspect; return d + 0.5; }
// shake + roll + zoom punch + glitch row tearing: the uv a picture is read at
vec2 fxWarp(vec2 uv) {
  vec2 p = uv;
  float shk = abs(uFxShake.x) + abs(uFxShake.y) + abs(uFxShake.z);
  if (shk > 0.0) {
    p = (p - 0.5) * (1.0 - 2.0 * (abs(uFxShake.x) + abs(uFxShake.y)) - abs(uFxShake.z) * 0.8) + 0.5; // hide the borders the shake would reveal
    p += uFxShake.xy; p = fxRot(p, uFxShake.z);
  }
  if (uFxZoom.x > 1.0001) p = (p - uFxZoom.yz) / uFxZoom.x + uFxZoom.yz;
  if (uFxGlitch > 0.002) {
    float ft = floor(uFxTime * 30.0);
    float band = floor(uv.y * 38.0 + fxH1(ft) * 7.0);
    float hb = fxH(vec2(band, ft));
    float on = step(0.78 - 0.3 * uFxGlitch, hb);
    p.x += on * (fxH(vec2(band, ft + 3.0)) - 0.5) * 0.18 * uFxGlitch;
    float blk = step(0.93, fxH(vec2(floor(uv.y * 9.0), floor(uv.x * 4.0) + ft))) * uFxGlitch;
    p.x += blk * (fxH(vec2(ft, 5.0)) - 0.5) * 0.12;
  }
  return p;
}
vec3 fxChromaTap(sampler2D t, vec2 uv, float extra) {
  float ca = uFxChroma + extra + uFxGlitch * 0.012;
  if (ca < 0.0002) return texture2D(t, uv).rgb;
  vec2 d = (uv - 0.5) * ca * 2.0;
  return vec3(texture2D(t, uv + d).r, texture2D(t, uv).g, texture2D(t, uv - d).b);
}
vec3 fxDir(sampler2D t, vec2 uv, vec2 dir, float w, float extra) { // directional blur (whip)
  vec3 s = vec3(0.0); float tw = 0.0;
  for (int i = 0; i < 14; i++) { float f = float(i) / 13.0 - 0.5; float wt = 1.0 - abs(f) * 1.2; s += fxChromaTap(t, uv + dir * f * w, extra) * wt; tw += wt; }
  return s / tw;
}
vec3 fxRadial(sampler2D t, vec2 uv, vec2 c, float w, float extra) { // zoom blur
  vec3 s = vec3(0.0);
  for (int i = 0; i < 12; i++) { float f = float(i) / 11.0; s += fxChromaTap(t, c + (uv - c) * (1.0 - w * f), extra); }
  return s / 12.0;
}
vec3 fxTransition(sampler2D tA, sampler2D tB, vec2 uv0) {
  vec2 uv = fxWarp(uv0);
  int kind = int(uFxTrans.x + 0.5);
  float k = uFxTrans.y; vec2 dir = uFxTrans.zw; float soft = uFxTrans2.x; vec2 ctr = uFxTrans2.yz; float prm = uFxTrans2.w;
  if (kind == 0) return fxChromaTap(tA, uv, 0.0);
  vec3 a, b;
  if (kind == 1) { // dissolve with the slight scale drift seen in the references (A pushes in a touch, B settles from 1.03)
    vec2 ua = (uv - 0.5) / (1.0 + 0.03 * k) + 0.5, ub = (uv - 0.5) / (1.03 - 0.03 * k) + 0.5;
    a = fxChromaTap(tA, ua, 0.0); b = fxChromaTap(tB, ub, 0.0);
    return mix(a, b, smoothstep(0.0, 1.0, k));
  }
  if (kind == 2) { // whip pan: both shots slide along dir with heavy directional blur, cut hidden at the peak
    float bl = sin(3.14159 * k) * 0.22 * soft;
    vec2 off = dir * k * 1.1;
    a = fxDir(tA, uv + off, dir, bl, 0.0); b = fxDir(tB, uv - dir * (1.0 - k) * 1.1, dir, bl, 0.0);
    float m = smoothstep(0.42, 0.58, k);
    vec3 c = mix(a, b, m);
    return c * (1.0 + 0.12 * sin(3.14159 * k)); // a little motion-blur brightness lift
  }
  if (kind == 3) { // wipe with a soft edge and a thin dark edge line, direction dir
    vec2 d = normalize(dir + 1e-5); float pos = dot(uv - 0.5, d) / (abs(d.x) * 1.0 + abs(d.y) * uFxAspect * 1.0 + 1e-4) + 0.5;
    float e = mix(-0.1, 1.1, k); float w = 0.04 * soft;
    float m = smoothstep(e - w, e + w, pos); // 1 ahead of the edge -> still A
    a = fxChromaTap(tA, uv, 0.0); b = fxChromaTap(tB, uv, 0.0);
    vec3 c = mix(b, a, m);
    c *= 1.0 - 0.55 * smoothstep(w * 0.9, 0.0, abs(pos - e));
    return c;
  }
  if (kind == 4) { // push: A slides out, B in, straight edge
    vec2 d = dir; vec2 pa = uv + d * k, pb = uv - d * (1.0 - k);
    bool inA = pa.x >= 0.0 && pa.x <= 1.0 && pa.y >= 0.0 && pa.y <= 1.0;
    return inA ? fxChromaTap(tA, pa, 0.0) : fxChromaTap(tB, pb, 0.0);
  }
  if (kind == 5) { // zoom through: A rushes in with a radial blur, B settles from big
    float w = sin(3.14159 * min(k * 1.0, 1.0)) * 0.35 * soft;
    float za = 1.0 + k * 1.4, zb = 1.0 + (1.0 - k) * 1.2;
    vec2 ua = (uv - ctr) / za + ctr, ub = (uv - ctr) / zb + ctr;
    a = fxRadial(tA, ua, ctr, w, 0.004 * sin(3.14159 * k)); b = fxRadial(tB, ub, ctr, w, 0.004 * sin(3.14159 * k));
    return mix(a, b, smoothstep(0.4, 0.6, k)) * (1.0 + 0.25 * sin(3.14159 * k));
  }
  if (kind == 6) { // iris: prm 0: B opens from a dot over A; prm 1: A closes to a dot onto B
    vec2 p = uv - ctr; p.y *= uFxAspect; float r = length(p);
    float rmax = length(vec2(max(ctr.x, 1.0 - ctr.x), max(ctr.y, 1.0 - ctr.y) * uFxAspect)) * 1.02;
    float R = (prm > 0.5 ? (1.0 - k) : k) * rmax;
    float inside = smoothstep(R, R - 0.003, r);
    float ring = smoothstep(0.012, 0.0, abs(r - R)) * step(0.001, R) * step(R, rmax * 0.99);
    a = fxChromaTap(tA, uv, 0.0); b = fxChromaTap(tB, uv, 0.0);
    vec3 c = prm > 0.5 ? mix(b, a, inside) : mix(a, b, inside);
    return mix(c, vec3(0.04, 0.03, 0.05), ring);
  }
  if (kind == 7) { // flash cut: A -> colour -> B (the hot frame hides the cut)
    a = fxChromaTap(tA, uv, 0.0); b = fxChromaTap(tB, uv, 0.0);
    float f = sin(3.14159 * k); f = f * f;
    return mix(k < 0.5 ? a : b, uFxTransCol, clamp(f * 1.15, 0.0, 1.0));
  }
  if (kind == 8) { // dip to colour
    a = fxChromaTap(tA, uv, 0.0); b = fxChromaTap(tB, uv, 0.0);
    float f = sin(3.14159 * k);
    return mix(k < 0.5 ? a : b, uFxTransCol, clamp(f * 1.2, 0.0, 1.0));
  }
  // 9 glitch: rows swap A -> B in a stuttering pattern with tearing and an RGB split
  float ft = floor(uFxTime * 30.0);
  float band = floor(uv0.y * 46.0);
  float hb = fxH(vec2(band, ft * 0.37));
  float sw = step(hb, k * 1.15 - 0.05);
  float tear = (fxH(vec2(band, ft)) - 0.5) * 0.22 * sin(3.14159 * k) * soft;
  vec2 q = vec2(uv.x + tear, uv.y);
  float sp = 0.02 * sin(3.14159 * k) * soft;
  vec3 ca = vec3(texture2D(tA, q + vec2(sp, 0.0)).r, texture2D(tA, q).g, texture2D(tA, q - vec2(sp, 0.0)).b);
  vec3 cb = vec3(texture2D(tB, q + vec2(sp, 0.0)).r, texture2D(tB, q).g, texture2D(tB, q - vec2(sp, 0.0)).b);
  return mix(ca, cb, sw);
}
vec3 fxPost(vec3 c, vec2 uv) {
  if (uFxGlitch > 0.002) { // a few colour-flipped scanlines and noise
    float ft = floor(uFxTime * 30.0);
    float row = floor(uv.y * 270.0);
    float h = fxH(vec2(row, ft + 9.0));
    if (h > 0.985 - 0.02 * uFxGlitch) c = mix(c, vec3(1.0) - c.gbr, 0.8);
    c += (fxH(uv * 800.0 + ft) - 0.5) * 0.08 * uFxGlitch;
  }
  if (uFxVig > 0.003) {
    vec2 d = (uv - 0.5) * vec2(1.0, uFxAspect * 0.62);
    float v = smoothstep(0.18, 0.62, length(d));
    c *= 1.0 - uFxVig * v;
  }
  if (uFxSpeed.x > 0.003) {
    vec2 d = (uv - uFxSpeed.yz); d.y *= uFxAspect;
    float r = length(d), ang = atan(d.y, d.x);
    float fr = floor(uFxTime * 15.0);
    float N = 90.0;
    float u = ang / 6.2831853 * N + 0.5 * N;
    float id = floor(u), f = fract(u) - 0.5;
    float h = fxH(vec2(id, fr));
    float on = step(0.42, h);
    float r0 = mix(0.30, 0.62, fxH(vec2(id * 1.7, fr + 3.0)));
    float w = mix(0.46, 0.05, smoothstep(r0, r0 + 0.55, r)) * (0.5 + 0.5 * fxH(vec2(id, fr + 8.0)));
    float line = on * smoothstep(w, w * 0.7, abs(f)) * smoothstep(r0, r0 + 0.12, r);
    c = mix(c, vec3(1.0), clamp(line * uFxSpeed.x * 0.85, 0.0, 1.0));
  }
  if (uFxFlash.a > 0.003) {
    c = mix(c, uFxFlash.rgb, clamp(uFxFlash.a, 0.0, 1.0));
  }
  return c;
}
`;

// ------------------------------------------------------------------------------------------------ standalone pass
const fsVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const fsFrag = /* glsl */ `
uniform sampler2D tA; uniform sampler2D tB; varying vec2 vUv;
${FX_GLSL}
void main() {
  vec3 c = fxTransition(tA, tB, vUv);
  c = fxPost(c, vUv);
  gl_FragColor = vec4(c, 1.0);
}`;

/** Standalone pass: needs no change to core.ts. Call capture('A') after core.finish() of an outgoing shot, then render the incoming
 *  shot with core.finish() and call apply(state). The result is written to the canvas. Display-space (8-bit) operations, like the
 *  crossfade of Core.finish(g, g2, k). Costs one framebuffer copy per captured picture + one full-screen pass, only while active. */
export class ScreenFx {
  private texA: THREE.FramebufferTexture;
  private texB: THREE.FramebufferTexture;
  private mat: THREE.ShaderMaterial;
  private quad: FullScreenQuad;
  private capturedA = false;
  constructor(readonly renderer: THREE.WebGLRenderer, readonly width: number, readonly height: number) {
    this.texA = new THREE.FramebufferTexture(width, height);
    this.texB = new THREE.FramebufferTexture(width, height);
    for (const t of [this.texA, this.texB]) { t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; }
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tA: { value: this.texA }, tB: { value: this.texB }, ...fxUniforms(height / width) },
      vertexShader: fsVert,
      fragmentShader: fsFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  /** copy what is on the canvas now into slot A (the outgoing shot) or B */
  capture(slot: 'A' | 'B' = 'A') {
    const r = this.renderer;
    r.setRenderTarget(null);
    r.copyFramebufferToTexture(slot === 'A' ? this.texA : this.texB);
    if (slot === 'A') this.capturedA = true;
  }
  /** apply the state on top of the picture on the canvas (the incoming / only shot). Returns false (and does nothing) when idle. */
  apply(s: FxState): boolean {
    const wantsB = !!s.trans;
    if (!stateIsActive(s)) { this.capturedA = false; return false; }
    const r = this.renderer;
    r.setRenderTarget(null);
    // the canvas holds the incoming shot: it is "A" when there is no transition, "B" when there is
    if (wantsB) {
      if (!this.capturedA) return false; // no outgoing picture captured: leave the canvas alone rather than flash garbage
      r.copyFramebufferToTexture(this.texB);
    } else r.copyFramebufferToTexture(this.texA);
    applyFxState(this.mat.uniforms, s);
    r.setClearColor(0x000000, 1);
    r.clear();
    this.quad.render(r);
    this.capturedA = false;
    return true;
  }
  dispose() {
    this.texA.dispose(); this.texB.dispose(); this.mat.dispose();
    this.quad.dispose();
  }
}

/** Convenience: the cheapest plausible reference grammar for a cut. kind 'cut' returns null (no effect). Weights follow the measured
 *  references: of all shot changes ~85% are hard cuts, ~10% short dissolves (0.13-0.3 s), the rest flashes / whips. */
export function pickTransition(rand: number, energy = 0.5): { kind: TransitionKind; dur: number } | null {
  if (rand < 0.85) return null;
  if (rand < 0.95) return { kind: 'dissolve', dur: 0.2 + 0.1 * (1 - energy) };
  if (rand < 0.98) return { kind: 'whip', dur: 0.26 };
  return { kind: 'flash', dur: 0.2 };
}
