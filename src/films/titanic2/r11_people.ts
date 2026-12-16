// R11 people: the crew that is thrown across the deck and the survivors sitting in the lifeboat, both drawn by the Gray NPC drawer.
//  - everything is a pure function of the 30 fps time (tq), so each drawing is held for two output frames and nothing snaps between them
//  - the crew moves on ONE continuous path: a launch, a short flight, then a friction slide that decelerates smoothly to rest; the body tilts with a single eased
//    curve (not one ease per hop), the limbs follow the tilt with slow, damped swings, no squash / stretch, no somersaults
//  - the hip is the pivot (the drawer rotates about it), so the sprite is placed from the hip height of the tilted body: a lying body rests ON the deck
//  - survivors sit on a thwart inside the hull: the hull's near wall hides the legs, hips sit at one height, one lane each
import type { Film } from './film_scratch';
import { OFF } from './film_scratch';
import { perform } from '../../engine/kit/chars';
import { clamp01, lerp, outCubic } from '../../engine/kit/motion';
import { D_API } from './parts/partD';
import { F30, q30, rampOut, still, blinkAt } from './r11_motion';
import type { StumbleActor } from '../../engine/stumble';

const sIO = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x));
type CrewT = (typeof D_API.crew)[number];

/** hip-pivot geometry of a drawn figure: hip height above the feet in canvas px, head-top and foot extents (px) */
function figGeom(a: StumbleActor) {
  const fs = (a.spec as unknown as { figScale?: number }).figScale ?? 1;
  const hip = 330 * fs; // HIP_Y of the drawer, scaled by the figure scale
  const mpp = a.height / 900; // metres per canvas px
  return { hip, mpp, hipM: hip * mpp, lf: hip * mpp, lh: (900 - hip + 60) * mpp };
}

/** the crew's hip path: x slides on a quadratic ease-out (speed falls linearly to zero: no velocity jump at any frame), one flight arc, one eased tilt */
export function crewPath(c: CrewT, i: number, t: number, lh: number, lf: number) {
  const L = c.legs, t0 = L[0].t0, T = L[L.length - 1].t1 - t0 + 0.25;
  const tau = Math.max(0, t - t0), u = clamp01(tau / T);
  const xr = L[L.length - 1].x1;
  const x = c.x0 + (xr - c.x0) * (1 - (1 - u) * (1 - u));
  const tA = 0.56, hArc = [1.15, 0.95, 1.25, 1.0][i % 4];
  const v = clamp01(tau / tA);
  const air = hArc * 4 * v * (1 - v);
  const lie = -[1.5, 1.36, 1.46, 1.3][i % 4]; // everyone slides feet first on the back (head trails): bodies never meet head to head; the end angle differs a little per lane
  const rot = lie * sIO(tau / (0.92 * T));
  const co = Math.cos(rot), si = Math.abs(Math.sin(rot));
  const clear = Math.max(lf * co, -lh * co, 0) + 0.44 * si;
  return { x, air, rot, tau, u, T, hipY: clear + air, launched: t >= t0 };
}

/** place + draw the whole crew for time t (already quantised to 30 fps by the caller) */
export function placeCrewR11(f: Film, t: number) {
  const cam = f.core.camera;
  D_API.crew.forEach((c, i) => {
    const a: StumbleActor = c.slot === 'cap' ? f.cast.fabio : f.crowd[c.slot];
    const g = figGeom(a);
    const p = crewPath(c, i, t, g.lh, g.lf);
    const tau = p.tau;
    // sprite centre: shift so that the canvas keeps the body inside (the drawer pivots about the hip); the hip itself stays on the path
    const dxPx = -170 * Math.sin(p.rot); // the tilted body (head side up to 640 px from the hip, foot side 260 px) stays inside the 1024 px drawing: nothing is cut off at the canvas edge
    const hipX = OFF.deck.x + p.x, hipY = D_API.DY + p.hipY;
    a.place(hipX - dxPx * g.mpp, hipY - g.hipM, c.z, cam, false, { air: 0, squash: 0 });
    let pose: Record<string, unknown>;
    if (!p.launched) {
      pose = still(perform(c.costume === 'captain' ? 'fabio' : c.costume, 'idle', 0, t, { autoBlink: false, autoBreath: false, overlap: 0 }) as Record<string, unknown>);
      pose.face = c.face0;
    } else {
      // limbs: flung up at the launch, swinging slowly (<= 1.7 Hz, amplitude 0.35 rad) while in the air and sliding, settling to loose at rest
      const k = outCubic(clamp01(tau / p.T));
      const k0 = outCubic(clamp01(tau / (5 * F30))); // the limbs fly out over 5 frames (outCubic, no overshoot): no one-frame pop from standing
      const rest = clamp01((tau - 0.8 * p.T) / (0.2 * p.T));
      const ph = c.ph, w = 2 * Math.PI * 1.5;
      const amp = 0.35 * (1 - sIO(rest));
      const sw = (o: number) => Math.sin(w * tau + ph + o);
      pose = {
        face: tau < 0.2 ? c.face0 : (p.u > 0.72 ? 'dizzy' : (i % 2 ? 'panic' : 'yell')),
        rot: p.rot, dx: dxPx,
        legSpread: (lerp(0.55, 0.35, sIO(rest)) + 0.45 * (1 - k)) * k0,
        armL: [lerp(0.18, lerp(2.3, 1.1, k) + amp * sw(0), k0), lerp(0.05, lerp(0.3, 0.5, k), k0)],
        armR: [lerp(0.18, lerp(2.5, 1.4, k) + amp * sw(2.1), k0), lerp(0.05, lerp(0.3, 0.45, k), k0)],
        armsLimp: sIO(clamp01(tau / (0.5 * p.T))),
      };
      pose.legL = [6 * sw(1.0) * k0, 0]; pose.legR = [-6 * sw(1.0 + 1.3) * k0, 0];
    }
    if (c.hat && t >= c.hatT) pose.hatOff = true;
    if (c.hat && c.id === 'captain' && t < c.hatT) pose.hatOff = false;
    a.colorMat.uniforms.uOutPx.value = 2.5;
    a.draw(pose as never);
  });
}

// ------------------------------------------------------------------------------------------------ lifeboat survivors
export interface Seat { dz: number; dx: number; who: StumbleActor; hand: 'both' | 'right' | 'left'; ph: number }

/** seat the survivors: hips on the thwart plank (one height, following the boat's pitch and roll), legs hidden by the near wall, arms resting, then the cheer on the "1500" beat */
export function seatSurvivors(f: Film, t: number, by: number, boatX: number, boatZ: number, seats: Seat[], t1500: number, seatY: number, lift: (dx: number, dz: number) => number) {
  const cam = f.core.camera, tq = q30(t);
  seats.forEach((s, i) => {
    const a = s.who, g = figGeom(a);
    const hipY = by + seatY + lift(s.dx, s.dz); // hips rest on the thwart plank: the torso rises out of the hull, the legs are behind the near gunwale
    a.colorMat.uniforms.uOutPx.value = 2.5;
    a.place(boatX + s.dx, hipY - g.hipM, boatZ + s.dz, cam, false, { yaw: 0 });
    const isCap = a === f.cast.fabio;
    const pose = still(perform(isCap ? 'fabio' : 'lookout', 'idle', 0, tq, { autoBlink: false, autoBreath: false, overlap: 0 }) as Record<string, unknown>);
    pose.lid = blinkAt(t, 10 + i * 3);
    const t0 = t1500 + 0.12 + i * 3 * F30; // each person reacts 3 frames after the neighbour
    const on = t > t0;
    pose.face = on ? (i % 2 ? 'laugh' : 'happy') : 'relieved';
    // resting: hands low in the lap (hidden by the hull); cheer: the arm(s) raised in 4 frames, outCubic, then a slow wave
    const up = rampOut(t, t0, 0.35, 2.85, 4);
    const wave = on ? 0.18 * Math.sin(2 * Math.PI * 1.2 * Math.max(0, tq - t0 - 4 * F30) + s.ph) * clamp01((tq - t0 - 4 * F30) / 0.2) : 0;
    const rest: [number, number] = [0.32, 0.3];
    pose.armL = s.hand === 'right' ? rest : [up + wave, 0.3];
    pose.armR = s.hand === 'left' ? rest : [up - wave, 0.3];
    if (on && s.hand !== 'right') pose.gestL = 'open';
    if (on && s.hand !== 'left') pose.gestR = 'open';
    a.draw(pose as never);
  });
}

/** one lane each along the boat (z), staggered across it (x): captain amidships and a little nearer the lens, four survivors on the thwarts either side */
export function seatsR11(f: Film): Seat[] {
  return [
    { dz: -2.5, dx: 0.1, who: f.crowd[0], hand: 'both', ph: 0.0 },
    { dz: -1.25, dx: 0.2, who: f.crowd[2], hand: 'right', ph: 1.1 },
    { dz: 0.0, dx: -0.35, who: f.cast.fabio, hand: 'both', ph: 2.0 },
    { dz: 1.25, dx: 0.2, who: f.crowd[5], hand: 'right', ph: 3.1 },
    { dz: 2.5, dx: 0.1, who: f.crowd[4], hand: 'both', ph: 4.2 },
  ];
}
