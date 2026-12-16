// Motion foundations (round 13): everything here is a pure function of t.
//  - eases (cubic / quint / out-back) and a damped spring (closed form)
//  - `track`: keyframes through Catmull-Rom (C1: the camera never stops at a key, it glides through) or with per-segment eases
//  - `lag`: a critically-damped follower integrated from a fixed history window (so it stays pure): the camera trails its subject and settles
//  - `runTo`: a distance profile with a smooth start, cruise and brake -> position, speed, acceleration, walk phase (foot-locked)
import * as THREE from 'three';

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
export const smoother = (x: number) => { const k = clamp01(x); return k * k * k * (k * (k * 6 - 15) + 10); };
export const inCubic = (x: number) => { const k = clamp01(x); return k * k * k; };
export const outCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
export const inOutCubic = (x: number) => { const k = clamp01(x); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
export const outBack = (x: number, s = 1.70158) => { const k = clamp01(x) - 1; return 1 + (s + 1) * k * k * k + s * k * k; };
/** damped spring step response (f Hz, damping ratio z): 0 -> 1, overshoot when z < 1 */
export function spring(x: number, f = 3, z = 0.55): number {
  if (x <= 0) return 0;
  const w = 2 * Math.PI * f;
  if (z >= 1) return 1 - Math.exp(-w * x) * (1 + w * x);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + ((z * w) / wd) * Math.sin(wd * x));
}
/** a value that moves A -> B starting at t0 by a spring: use for arm swings, head turns, squash */
export const springTo = (t: number, t0: number, a: number, b: number, f = 3, z = 0.55) => a + (b - a) * spring(t - t0, f, z);
/** chain of springs through keys [time, value]: each key kicks the value toward its target (follow-through for free) */
export function springKeys(t: number, keys: ReadonlyArray<readonly [number, number]>, f = 3, z = 0.55): number {
  let v = keys[0][1];
  for (let i = 1; i < keys.length; i++) { if (t <= keys[i][0]) break; v += (keys[i][1] - keys[i - 1][1]) * spring(t - keys[i][0], f, z); }
  return v;
}
/** smooth keys, no overshoot (cubic ease between keys, with its own ease per segment as the 3rd tuple item) */
export function easeKeys(t: number, keys: ReadonlyArray<readonly [number, number, ((x: number) => number)?]>): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) { const k = (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0] || 1); return lerp(keys[i - 1][1], keys[i][1], (keys[i][2] ?? smooth)(k)); }
  }
  return keys[keys.length - 1][1];
}

/** Catmull-Rom through numeric keys [time, v0, v1, ...]: C1 velocity continuity, so a camera never "stops" at a key. Returns an array of the values. */
export function track(t: number, keys: number[][]): number[] {
  const n = keys.length, d = keys[0].length - 1;
  if (t <= keys[0][0]) return keys[0].slice(1);
  if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
  const h = k2[0] - k1[0], u = (t - k1[0]) / h;
  const out: number[] = [];
  for (let j = 1; j <= d; j++) {
    // non-uniform tangents (finite difference over the actual key spacing), scaled to this segment
    const m1 = (k2[j] - k0[j]) / (k2[0] - k0[0] || 1) * h;
    const m2 = (k3[j] - k1[j]) / (k3[0] - k1[0] || 1) * h;
    const u2 = u * u, u3 = u2 * u;
    out.push((2 * u3 - 3 * u2 + 1) * k1[j] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * k2[j] + (u3 - u2) * m2);
  }
  return out;
}

/** critically-damped follower of f(t) with time constant `tau` (s): the camera trails its subject and settles. Pure: integrates from `win` seconds back. */
export function lag(f: (t: number) => number[], t: number, tau: number, win = 3.5, dt = 1 / 90): number[] {
  const t0 = t - Math.max(win, tau * 6);
  let x = f(t0), v = x.map(() => 0);
  const w = 1 / tau;
  const n = Math.ceil((t - t0) / dt), h = (t - t0) / n;
  for (let s = 0; s < n; s++) {
    const g = f(t0 + (s + 1) * h);
    x = x.map((xi, j) => {
      const a = w * w * (g[j] - xi) - 2 * w * v[j]; // critically damped spring: x'' = w^2 (g - x) - 2w x'
      v[j] += a * h;
      return xi + v[j] * h;
    });
  }
  return x;
}

/** A run (or walk) along a line: starts at `t0`, covers `dist` m, accelerating over `acc` s, cruising at `v` m/s and braking over `dec` s.
 *  s(t) is C1 (smooth start and stop). Returns distance, speed and acceleration (acceleration drives the body lean). */
export function runProfile(t: number, t0: number, dist: number, v: number, acc: number, dec: number) {
  // speed ramps are smoothstep (so the lean eases in and out too): each ramp covers v*dur/2
  const sa = (v * acc) / 2, sd = (v * dec) / 2, cruise = Math.max(0, dist - sa - sd);
  const tc = cruise / v;
  const at = (u: number) => {
    if (u <= 0) return { s: 0, sp: 0 };
    if (u < acc) { const k = u / acc; return { s: v * acc * (k * k * k - (k * k * k * k) / 2), sp: v * smooth(k) }; }
    if (u < acc + tc) return { s: sa + v * (u - acc), sp: v };
    if (u < acc + tc + dec) { const k = (u - acc - tc) / dec; return { s: sa + cruise + v * dec * (k - (k * k * k - (k * k * k * k) / 2)), sp: v * (1 - smooth(k)) }; }
    return { s: dist, sp: 0 };
  };
  const a0 = at(t - t0), a1 = at(t - t0 + 0.02), a2 = at(t - t0 - 0.02);
  return { s: Math.min(dist, a0.s), speed: a0.sp, acc: (a1.sp - a2.sp) / 0.04, end: t0 + acc + tc + dec };
}

export const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
