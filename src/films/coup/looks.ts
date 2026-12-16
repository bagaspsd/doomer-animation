// The starter's light: one Look per place and time of day (YOURS: a Look for each of your places), the film-wide
// grade trim, and the image-based light. A new place's Look is usually a spread of another: { ...NIGHT, fog: '#...' }.
// DAY is the one this kit doesn't ship elsewhere (films/mill is all night and lamp-lit rooms); NIGHT and ROOM are
// mill's EXT and INT_LIT in these fields.
import * as THREE from 'three';
import { Grade } from '../../engine/core';
import { MOON_DIR, SUN_DIR } from './world';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();

export type Mode = 'day' | 'night';
/** The image-based light: one per kind of light (skyLight below). 'warm' is for lamp-lit rooms. */
export type EnvKind = Mode | 'warm';

/** The sky dome (engine/sky.ts's uniforms). By day: a blue gradient and white clouds, stars, moon and bands at 0. At night:
 *  royal blue, stars, the moon's disc (placed by uMoonDir, set once in the constructor), thin pale bands near it.
 *  `bottom` is below the horizon: match it to the fog so the ground's far edge melts into the sky. sky.ts also has
 *  uRanges (far mountains with the worked example's castle drawn in at one bearing): left at 0 here. */
export interface SkyLook { top: string; horizon: string; bottom: string; clouds: number; cloudCol: string; stars: number; moon: number; bands: number }
export interface Look {
  hemiSky: string; hemiGround: string; hemi: number; // the fill: a hemisphere light, one colour from above, one from below
  envKind: EnvKind; env: number; // the image-based light (skyLight below) and its strength: soft fill and gloss
  key: number; keyColor: string; keyDir: THREE.Vector3; // the sun or the moon: the one light that casts shadows
  fog: string; fogDensity: number; clear: string; // clear: behind everything, where nothing is drawn
  tint: [number, number, number]; // the cast are unlit cartoons: this multiplies them so they sit in the place's light
  ink: number; bloom: number; bloomThreshold: number; // the set's ink lines (0 to 1); bloom on what's over the threshold
  grade: Partial<Grade>; // core.ts: exposure, lift (the black floor), liftTint, gain, sat, warm, contrast, gamma
  shadow: [number, number, number]; // the key's shadow box: centre x, z and half size in metres (keep it tight: sharper)
  sky: SkyLook;
  lamp: number; // the set's practical lights (the pendant, the desk lamp): 0 off, 1 on
  alert?: number; // the red alert lamp, 0 off, 1 full
  panels?: number; // the consoles' lit dials and lamps, 1 = as built
  siren?: number; // the rotating red emergency siren's strength, 0..1 (default 1; the siren's own window is in props2)
}
/** The bunker, as the user pictured it: olive concrete, a pendant lamp and a brass desk lamp pooling warm light, plum-black
 *  shadows, a green scope glow and lit consoles. No daylight. (YOURS pile: the colours are the user's, read from the
 *  character-sheet picture; the keep pile only asks that the light is modelled and the blacks are clean.) */
export const BUNKER: Look = {
  hemiSky: '#c9dbff', hemiGround: '#8a4ab0', hemi: 0.75, envKind: 'warm', env: 0.65,
  key: 0.95, keyColor: '#ffd1a3', keyDir: V3(0.3, 1, 0.55),
  fog: '#3a3a9a', fogDensity: 0.012, clear: '#24246a', tint: [1.22, 1.2, 1.16],
  ink: 0.9, bloom: 0.18, bloomThreshold: 1.1,
  grade: { exposure: 0.98, lift: 0.03, gain: 1.0, sat: 1.18, contrast: 1.14, warm: 0.0, liftTint: [0.9, 0.9, 1.25] },
  shadow: [0, -1.5, 7],
  sky: { top: '#0a0a0c', horizon: '#0a0a0c', bottom: '#0a0a0c', clouds: 0, cloudCol: '#000000', stars: 0, moon: 0, bands: 0 },
  lamp: 1, alert: 0, panels: 1,
};
/** The red alert, the other timeline: the same room washed magenta-red, the alert lamp on. */
export const ALERT: Look = {
  ...BUNKER,
  hemiSky: '#ff9ab8', hemiGround: '#6a2a9a', hemi: 0.7, env: 0.55,
  keyColor: '#ffb0a0', key: 0.8,
  fog: '#6a1a5a', clear: '#3a0e48', tint: [1.1, 0.9, 0.95],
  grade: { exposure: 0.95, lift: 0.03, gain: 1.0, sat: 1.2, contrast: 1.16, warm: 0.03, liftTint: [1.25, 0.8, 1.1] },
  lamp: 0.8, alert: 1, panels: 1.2,
};
/** Timeline B: the same room with the warm lamps killed and a rotating red emergency siren. Deep plum shadows, hard red light. */
export const SIREN: Look = {
  ...BUNKER,
  hemiSky: '#8a4ab8', hemiGround: '#3a0a40', hemi: 0.42, envKind: 'night', env: 0.28,
  key: 0.22, keyColor: '#ff8a8a', keyDir: V3(0.3, 1, 0.55),
  fog: '#4a0a40', fogDensity: 0.012, clear: '#2a0838', tint: [1.1, 0.82, 0.92],
  ink: 0.95, bloom: 0.28, bloomThreshold: 0.95,
  grade: { exposure: 1.0, lift: 0.025, gain: 1.0, sat: 1.28, contrast: 1.18, warm: 0.0, liftTint: [1.25, 0.7, 1.1] },
  lamp: 0.1, alert: 0, panels: 0.75, siren: 1,
};
export const LOOKS: Record<Mode, Look> = { day: BUNKER, night: BUNKER };

/** The film-wide trim, multiplied onto every shot's grade in frame(): where your measured brightness and blacks get
 *  matched to the reference, on full-size renders only. gamma (after the tone curve) is the brightness lever: under 1
 *  lifts the mids, black and white stay. exposure sits before the ACES curve and barely moves the brights (in the
 *  daylight test, x0.92 took brightness only 0.608 to 0.593). lift is the black floor. */
export const TRIM: Record<Mode, Partial<Grade>> = {
  day: { exposure: 1, gamma: 1, lift: 1, contrast: 1, sat: 1 },
  // round 1: the starter's night trim (x1.52 exposure) was set for mill's dark stone and washed this bunker out; neutral here
  night: { exposure: 1, gamma: 1, lift: 1, contrast: 1, sat: 1 },
};

/** The image-based light (soft fill and gloss on every surface): a gradient sky with a glow where the sun or the moon
 *  is, blurred into an environment map, one per kind of light. Look.envKind picks one, Look.env sets its strength.
 *  'warm' (mill's, for ROOM): an orange dome with lantern glows overhead and to either side. */
export function skyLight(renderer: THREE.WebGLRenderer) {
  const env = (top: string, horizon: string, ground: string, glows: [THREE.Vector3, string, number, number][]) => {
    const s = new THREE.Scene();
    const dome = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTop: { value: new THREE.Color(top) }, uHor: { value: new THREE.Color(horizon) }, uGround: { value: new THREE.Color(ground) } },
      vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `uniform vec3 uTop, uHor, uGround; varying vec3 vDir;
        void main(){ float y = normalize(vDir).y;
          vec3 c = y > 0.0 ? mix(uHor, uTop, pow(y, 0.55)) : mix(uHor, uGround, smoothstep(0.0, 0.12, -y));
          gl_FragColor = vec4(c, 1.0); }`,
    });
    s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), dome));
    for (const [dir, color, size, i] of glows) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i) }));
      m.position.copy(dir).setLength(40);
      s.add(m);
    }
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = pm.fromScene(s, 0.02).texture;
    pm.dispose();
    return tex;
  };
  return {
    day: env('#4a9ad8', '#e2f0f8', '#6a7458', [[SUN_DIR, '#fff2d8', 4, 3.0]]),
    night: env('#16204a', '#3a4880', '#1a1a2a', [[MOON_DIR, '#dfe6ff', 2.5, 3.0], [new THREE.Vector3(1, 0.1, 0.4), '#ffc27a', 2.0, 1.4]]),
    warm: env('#7a8cff', '#ffc08a', '#8a4ab0', [[new THREE.Vector3(0, 0.6, 0), '#ffb066', 6, 3.0], [new THREE.Vector3(1, 0.3, 0.3), '#ffc27a', 4, 2.0], [new THREE.Vector3(-1, 0.3, -0.4), '#ffb066', 4, 2.0]]),
  };
}
