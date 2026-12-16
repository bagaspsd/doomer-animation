// The blocky cast (YOURS pile). Drawn to the user's character sheet (front, side and back views of one officer, plus an
// angry and a worried close-up): a Roblox-inspired figure, strictly 2D. Each view is a flat drawing on a canvas, stood in
// the 3D world as a billboard; nothing here is a 3D model. Same interface as engine/cast.ts's Actor, so the film's `put`,
// `alive` and `setLook` work unchanged.
//
// What the sheet fixes (measured off it, in units u = 140 px here):
// - torso 2u wide x 2.1u tall, legs 1.8u, a tall rounded-square head 1.4u wide (0.7 of the torso) and 1.4u tall
// - arms about 0.93u thick, with an elbow: a chamfered joint, a sleeve with two dark cuff lines and a skin-coloured hand
// - the cap: a swept dome with a thin red piping line, a tall red band with a gold badge, a thin black visor
// - the jacket: lapels with red collar tabs, a shirt and black tie, a gold cord on one shoulder, gold epaulettes,
//   a brown belt with a gold buckle; trousers with a seam and black boots (the lower quarter of the leg)
// - faces: small round dot eyes, thick slanted brows (angry), brows lifted and an open mouth (worried)
// - side view: depth about 1.25u, the peak of the cap forward, the arm bent forward to the hip; back view: plain jacket,
//   the cap without a visor
import * as THREE from 'three';
import { clamp01 } from './util';
import { Arms, Face, Hat, Pose } from './cast';
import { BROW_DY, BROW_HALF, EYE_DX, EYE_R, EYE_RX, EYE_RY, HAND_W, HEAD_W as HEAD_WIDTH, MOUTH_DY, MOUTH_HALF, OUTLINE, SHOCK_EYE_MAX, SLEEVE_W, STROKE, clampBend, eyeY, faceTop } from './rigspec';

export interface BlockSpec {
  tunic: string; // jacket and sleeves
  trousers: string;
  skin?: string;
  shirt?: string;
  tie?: string;
  hat: Hat; // 'cap' peaked officer cap, 'flatcap' side cap, 'beanie' fur papakha, 'none' hair
  hatColor: string;
  band?: string; // cap band colour
  hair?: string;
  tabs?: string; // collar tabs and the stripe on the trousers
  epaulette?: string;
  aiguillette?: boolean;
  medals?: boolean;
  belt?: string;
  brow?: string;
  mustache?: boolean;
  glasses?: boolean;
  height?: number; // metres, feet to the top of the head
  seed?: number;
}

const INK = '#17110e';
const U = 140;
const WB = 1024;
const HB = 1024;
const RES = 2;
const CX = WB / 2;
const FEET = 1000;
const LEG_TOP = FEET - Math.round(1.8 * U); // 748
const T_TOP = LEG_TOP - Math.round(2.1 * U); // 454
const T_BOT = LEG_TOP + 8;
const T_HW = U; // torso half width: 2u wide
const HEAD_W = HEAD_WIDTH; // 196
const HEAD_B = T_TOP + 8;
const HEAD_T = HEAD_B - Math.round(1.36 * U); // a tall block
const ARM_W = 128;
const UP = 128;
const LO = 124;
const HAND = 44;
const SH_X = T_HW + SLEEVE_W / 2 + 1.5 * OUTLINE; // arm centre: the sleeve's ink edge just touches the torso's, never inside it
const SH_Y = T_TOP + 46; // the shoulder hinge

/** The figure's key points in canvas px, for acting.ts to aim hands at (x is from the figure's centre line, y absolute). */
export const BODY = { SH_X, SH_Y, UP, LO, HAND, T_TOP, T_BOT, HEAD_T, HEAD_B, HEAD_HW: HEAD_W / 2, FEET, LEG_TOP, T_HW };

/** Two-bone arm solver: the [out, bend] that puts the hand tip at (tx, ty) (canvas px, tx measured from the figure's centre
 *  line towards the figure's side `side`: -1 the left arm on screen, 1 the right). The elbow flares out, the forearm folds in. */
export function ikArm(side: number, tx: number, ty: number, k = 1): [number, number] {
  const dx = side * tx - SH_X; // outward from the shoulder
  const dy = ty - SH_Y; // downward from the shoulder
  const L2 = (LO - 34) * k + 62 - 6;
  const U1 = UP * k;
  let r = Math.hypot(dx, dy);
  r = Math.max(Math.abs(U1 - L2) + 6, Math.min(U1 + L2 - 2, r));
  const al = Math.atan2(dx, dy);
  const cb = Math.max(-1, Math.min(1, (U1 * U1 + r * r - L2 * L2) / (2 * U1 * r)));
  const ci = Math.max(-1, Math.min(1, (U1 * U1 + L2 * L2 - r * r) / (2 * U1 * L2)));
  const out = al + Math.acos(cb);
  const bend = Math.PI - Math.acos(ci);
  return [out, bend];
}

/** Where an arm's joints land (canvas px): shoulder S, elbow E, wrist W, and the two directions. Shared by the drawing and by the
 *  rig gate, so what is measured is what is drawn. */
export function armJoints(side: number, out: number, bend: number, tight = 0, shrug = 0, k = 1) {
  const b = clampBend(bend, tight);
  const sx = CX + side * SH_X;
  const sy = SH_Y - shrug;
  const a1 = side * out;
  const a2 = side * (out - b);
  const ex = sx + Math.sin(a1) * UP * k;
  const ey = sy + Math.cos(a1) * UP * k;
  const fl = (LO - 34) * k;
  return { S: [sx, sy], E: [ex, ey], W: [ex + Math.sin(a2) * fl, ey + Math.cos(a2) * fl], a1, a2, bend: b };
}

/** Face parameters. bo/bi: brow outer/inner end offset in px (+ down); boR/biR the right brow; by brow lift; er eye radius; arc
 *  1 laugh arc, -1 closed arc; gl glint; mo mouth open 0..1; mw mouth half width; mc corner lift (+ smile, - frown); ms smirk skew; mt teeth. */
interface FP { bo: number; bi: number; boR: number; biR: number; by: number; er: number; arc: number; gl: number; mo: number; mw: number; mc: number; ms: number; mt: number; thick: number }
const F = (o: Partial<FP>): FP => ({ bo: 0, bi: 0, boR: 0, biR: 0, by: 0, er: 1, arc: 0, gl: 0, mo: 0, mw: 24, mc: 0, ms: 0, mt: 0, thick: 0, ...o });
const FACES: Record<string, FP> = {
  neutral: F({ mw: 11 }),
  smile: F({ mc: 1, mw: 23 }),
  sad: F({ bo: 9, bi: -10, boR: 9, biR: -10, mo: 0, mw: 18, mc: -1 }),
  angry: F({ thick: 1, bo: -16, bi: 8, boR: -16, biR: 8, mw: 26, mc: -0.7 }),
  determined: F({ thick: 1, bo: -9, bi: 4.5, boR: -9, biR: 4.5, mc: -0.2 }),
  worried: F({ bo: 8, bi: -9, boR: 8, biR: -9, mo: 0, mw: 18, mc: -1 }),
  shock: F({ bo: -8, bi: -14, boR: -8, biR: -14, er: 1.2, mo: 0.55, mw: 11, mc: -0.2 }),
  smirk: F({ bo: 0, bi: 0, boR: -6, biR: -4, mc: 0.7, ms: 0.35, mw: 28 }),
  smug: F({ mc: 0.55, ms: 0.2, mw: 26 }),
  laugh: F({ bo: -8, bi: -8, boR: -8, biR: -8, arc: 1, mo: 0.7, mw: 30, mc: 1, mt: 1 }),
  sleepy: F({ bo: 4, bi: 0, boR: 4, biR: 0, arc: -1, mo: 0.35, mw: 11 }),
  blow: F({ mo: 0.6, mw: 11 }),
  // the cold stare: flat, slightly lowered brows (a straight thick line each) and a flat mouth; nothing moves
  cold: F({ thick: 1, bo: 3, bi: 3, boR: 3, biR: 3, mw: 13, mc: 0 }),
};

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** [out L, bend L, out R, bend R] in radians: out swings the upper arm away from the body (negative: across the chest), bend folds
 *  the forearm back towards the body at the elbow. 'hips' is the sheet's back view: elbows out, hands on the belt. */
const ARMS: Record<string, [number, number, number, number]> = {
  down: [0.08, 0.1, 0.08, 0.1],
  hips: [0.78, 1.42, 0.78, 1.42],
  point: [0.78, 1.42, 1.18, 0.1],
  up: [2.7, 0.35, 2.7, 0.35],
  cross: [0.3, 2.3, 0.3, 2.3],
  raise: [0.08, 0.1, 2.5, 0.4],
  shrug: [0.6, 1.1, 0.6, 1.1],
  flail: [1.6, 0.3, 1.9, 0.3],
  hang: [0.03, 0.02, 0.03, 0.02],
  belly: [0.35, 1.9, 0.35, 1.9],
  grope: [0.9, 0.9, 0.4, 0.4],
  fan: [0.9, 0.9, 0.4, 0.4],
  cough: [0.35, 2.35, 0.08, 0.1],
  knock: [0.08, 0.1, 1.0, 1.7],
  hammer: [0.08, 0.1, 1.9, 0.6],
  blow: [0.08, 0.1, 0.08, 0.1],
  lantern: [0.08, 0.1, 0.62, 1.0],
  match: [0.08, 0.1, 0.62, 1.0],
  coin: [0.08, 0.1, 0.8, 1.4],
};

export class BlockActor {
  readonly mesh: THREE.Mesh;
  readonly blob: THREE.Mesh;
  readonly colorMat: THREE.ShaderMaterial;
  readonly normalMat: THREE.ShaderMaterial;
  readonly height: number;
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private last = '';

  constructor(readonly spec: BlockSpec) {
    const cv = document.createElement('canvas');
    cv.width = WB * RES;
    cv.height = HB * RES;
    this.ctx = cv.getContext('2d')!;
    this.ctx.setTransform(RES, 0, 0, RES, 0, 0);
    this.tex = new THREE.CanvasTexture(cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.height = (spec.height ?? 1.6) * (HB / (FEET - HEAD_T));
    const width = this.height * (WB / HB);
    const geo = new THREE.PlaneGeometry(width, this.height);
    geo.translate(0, this.height / 2 - this.height * ((HB - FEET) / HB), 0);
    this.colorMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex }, uTint: { value: new THREE.Color(1, 1, 1) }, uRim: { value: new THREE.Color(0, 0, 0) }, uRimSide: { value: 1 } },
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform vec3 uTint; uniform vec3 uRim; uniform float uRimSide;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(map, vUv);
          if (c.a < 0.5) discard;
          float side = uRimSide > 0.0 ? vUv.x : 1.0 - vUv.x;
          float rim = smoothstep(0.5, 0.9, side) * 0.7 + 0.2;
          float f = uRim.r * 2.0 * rim;
          vec3 warm = vec3(1.0 + 0.3 * f, 1.0 - 0.08 * f, 1.0 - 0.45 * f);
          gl_FragColor = vec4(c.rgb * uTint * warm, 1.0);
        }`,
      side: THREE.DoubleSide,
    });
    this.normalMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex } },
      vertexShader: vert,
      fragmentShader: /* glsl */ `uniform sampler2D map; varying vec2 vUv;
        void main() { if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); }`,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.colorMat);
    this.mesh.userData.normalMaterial = this.normalMat;
    this.mesh.castShadow = true;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    const bc = document.createElement('canvas');
    bc.width = bc.height = 128;
    const b = bc.getContext('2d')!;
    const gr = b.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(10,8,14,0.5)');
    gr.addColorStop(1, 'rgba(10,8,14,0)');
    b.fillStyle = gr;
    b.fillRect(0, 0, 128, 128);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.3, width * 0.15), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.layers.set(1);
  }

  place(x: number, y: number, z: number, camera: THREE.Camera, flip = false) {
    this.mesh.position.set(x, y, z);
    this.blob.position.set(x, y + 0.02, z + 0.03);
    const c = camera.position;
    this.mesh.rotation.set(0, Math.atan2(c.x - x, c.z - z), 0);
    this.mesh.scale.x = flip ? -1 : 1;
    this.mesh.visible = true;
    this.blob.visible = true;
  }

  hide() {
    this.mesh.visible = false;
    this.blob.visible = false;
    this.mesh.position.set(0, -500, 0);
  }

  // ------------------------------------------------------------ helpers
  private outline(path: () => void, _w?: number) {
    const c = this.ctx;
    path();
    c.strokeStyle = INK;
    c.lineWidth = OUTLINE;
    c.stroke();
  }
  private rr(x: number, y: number, w: number, h: number, r: number) {
    return () => {
      this.ctx.beginPath();
      this.ctx.roundRect(x, y, w, h, r);
    };
  }
  private poly(pts: number[][]) {
    return () => {
      const c = this.ctx;
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
    };
  }
  /** A flat-shaded block as on the sheet: the fill, hard-edged cel steps (a light top edge, a dark right edge and foot: no
   *  gradients), a clean heavy outline. */
  private block(path: () => void, color: string, x0: number, y0: number, x1: number, y1: number, _w?: number) {
    const c = this.ctx;
    path();
    c.fillStyle = color;
    c.fill();
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (bw > 36 && bh > 36) {
      c.save();
      path();
      c.clip();
      c.fillStyle = 'rgba(255,255,255,0.09)';
      c.fillRect(x0, y0, bw, Math.max(6, bh * 0.07));
      c.fillStyle = 'rgba(0,0,0,0.17)';
      c.fillRect(x1 - bw * 0.16, y0, bw * 0.16, bh);
      c.fillStyle = 'rgba(0,0,0,0.10)';
      c.fillRect(x0, y1 - bh * 0.1, bw, bh * 0.1);
      c.restore();
    }
    this.outline(path);
  }
  private seam(x0: number, y0: number, x1: number, y1: number, _w?: number) {
    const c = this.ctx;
    c.strokeStyle = 'rgba(15,12,8,0.62)';
    c.lineWidth = OUTLINE;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  }

  // ------------------------------------------------------------ parts
  /** One limb as a single continuous path: a sleeve of constant width from the shoulder S through a Bezier-rounded elbow to the
   *  wrist, one outline all the way round (the ink stroke is the same path, wider, so no gap or overlap can show at a joint), a
   *  thin cuff band, and a plain mitten hand as wide as the cuff with at most one thumb notch. a1/a2 are the upper arm and
   *  forearm directions in radians from straight down, positive towards screen right. thumb: -1/1, the side of the thumb notch. */
  private limb(sx: number, sy: number, a1: number, a2: number, s: BlockSpec, skin: string, thumb: number, w = SLEEVE_W, k = 1) {
    const c = this.ctx;
    const ex = sx + Math.sin(a1) * UP * k;
    const ey = sy + Math.cos(a1) * UP * k;
    const fl = (LO - 34) * k;
    const wx = ex + Math.sin(a2) * fl;
    const wy = ey + Math.cos(a2) * fl;
    const rk = 0.3;
    const path = () => {
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(ex + (sx - ex) * rk, ey + (sy - ey) * rk);
      c.quadraticCurveTo(ex, ey, ex + (wx - ex) * rk, ey + (wy - ey) * rk);
      c.lineTo(wx, wy);
    };
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    path();
    c.strokeStyle = INK;
    c.lineWidth = w + 2 * OUTLINE;
    c.stroke();
    path();
    c.strokeStyle = s.tunic;
    c.lineWidth = w;
    c.stroke();
    // the cuff: a thin band across the sleeve end
    const cx = wx - Math.sin(a2) * 14;
    const cy = wy - Math.cos(a2) * 14;
    c.save();
    c.translate(cx, cy);
    c.rotate(-a2);
    c.strokeStyle = 'rgba(15,12,8,0.7)';
    c.lineWidth = OUTLINE;
    c.beginPath();
    c.moveTo(-w / 2 + OUTLINE, 0);
    c.lineTo(w / 2 - OUTLINE, 0);
    c.stroke();
    c.restore();
    // the hand: one rounded mitten, as wide as the cuff
    c.save();
    c.translate(wx, wy);
    c.rotate(-a2);
    const hl = 62;
    const hw = HAND_W / 2;
    const lobe = () => {
      // a rounded mitten whose end is four soft, short lobes
      c.beginPath();
      c.moveTo(-hw, -8);
      c.lineTo(-hw, hl - 14);
      const n = 4;
      const lw = HAND_W / n;
      for (let i = 0; i < n; i++) {
        const x0 = -hw + i * lw;
        const bot = hl - (i === 0 || i === n - 1 ? 4 : 0);
        c.quadraticCurveTo(x0 + 1, bot + 2, x0 + lw / 2, bot + 2);
        c.quadraticCurveTo(x0 + lw - 1, bot + 2, x0 + lw, bot - 8);
      }
      c.lineTo(hw, -8);
      c.closePath();
    };
    this.block(lobe, skin, -hw, -8, hw, hl + 2);
    c.restore();
    c.restore();
  }

  /** a front or back arm from the table's [out, bend] angles; the elbow stays in its natural range unless the gesture is tight */
  private arm(side: number, out: number, bend: number, s: BlockSpec, skin: string, shrug = 0, tight = 0, k = 1) {
    const j = armJoints(side, out, bend, tight, shrug, k);
    this.limb(j.S[0], j.S[1], j.a1, j.a2, s, skin, -side, SLEEVE_W, k);
  }

  /** the single visible arm of the side view: the swing forward and the elbow bend, from the pose's arm angles */
  sideArmAngles(p: Pose): { fwd: number; nb: number } {
    const [oL, bL, oR, bR] = this.armAngles(p);
    const swing = Math.max(oL, oR);
    const near = oR >= oL ? bR : bL;
    return { fwd: Math.max(0.06, Math.min(2.8, swing * 0.85)), nb: clampBend(near * 0.9, p.tight ?? 0) };
  }

  /** gate helpers: draw one arm alone on a cleared canvas (front/back arm `side`, or the side view's arm) */
  debugArm(p: Pose, side: number | 'side') {
    const c = this.ctx;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, WB, HB);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const skin = this.spec.skin ?? '#f2cd8c';
    if (side === 'side') {
      const { fwd, nb } = this.sideArmAngles(p);
      this.limb(CX + 4, T_TOP + 50, fwd, fwd + nb, this.spec, skin, 1, SLEEVE_W * 0.9);
    } else {
      const [oL, bL, oR, bR] = this.armAngles(p);
      this.arm(side, side < 0 ? oL : oR, side < 0 ? bL : bR, this.spec, skin, 0, p.tight ?? 0, p.reach ?? 1);
    }
  }
  debugLimb(a1: number, a2: number) {
    const c = this.ctx;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, WB, HB);
    this.limb(CX, SH_Y, a1, a2, this.spec, this.spec.skin ?? '#f2cd8c', 1);
  }

  private legs(swingL: number, swingR: number, s: BlockSpec, sway = 0) {
    const c = this.ctx;
    const L = FEET - LEG_TOP;
    // weight shift: the hips slide by `sway` px, the feet stay planted, so each leg skews about its hip
    const skew = Math.asin(Math.max(-0.5, Math.min(0.5, sway / L)));
    for (const [side, sw] of [[-1, swingL], [1, swingR]] as [number, number][]) {
      c.save();
      c.translate(CX + side * (U / 2) + sway, LEG_TOP - 4);
      c.rotate(sw + skew);
      const x0 = -U / 2;
      this.block(this.rr(x0, 0, U, L + 4, 8), s.trousers, x0, 0, -x0, L + 4);
      this.block(this.rr(x0, L - 62, U, 66, 8), '#2a2622', x0, L - 62, -x0, L + 4);
      if (s.tabs) {
        c.fillStyle = s.tabs;
        c.fillRect(side > 0 ? x0 + U - 20 : x0 + 8, 6, 12, L - 76);
      }
      c.restore();
    }
  }

  /** the face as continuous parameters: named faces are points in this space, `faceTo`/`faceK` blend two of them (k may
   *  overshoot so brows pop), and acting.ts layers brow/browSlant/blinkK/mouth/smile on top. */
  private fparams(p: Pose): FP {
    const a = FACES[p.face] ?? FACES.neutral;
    let o: FP = a;
    if (p.faceTo && p.faceK !== undefined && p.faceK !== 0) {
      const b = FACES[p.faceTo] ?? FACES.neutral;
      const k = p.faceK;
      const kc = clamp01(k);
      o = {} as FP;
      for (const key of Object.keys(a) as (keyof FP)[]) o[key] = a[key] + (b[key] - a[key]) * (key === 'arc' || key === 'gl' ? kc : k);
    }
    const q = { ...o };
    q.er = Math.max(0.5, q.er);
    q.mw = Math.max(6, q.mw);
    q.mo = Math.max(0, q.mo);
    const lift = -(p.brow ?? 0) * 15;
    const sl = p.browSlant ?? 0;
    q.by = q.by + lift;
    q.bo += -sl * 14;
    q.bi += sl * 8;
    q.mc += p.smile ?? 0;
    // lip sync overrides the mouth's own opening and width, keeps the face's corners (half as strongly)
    let m: number | undefined = p.mouth;
    let w: number | undefined = p.mouthW;
    if (m === undefined && p.talk) {
      const t = p.talk;
      m = t === 1 ? 0 : t === 2 ? 0.35 : t === 3 ? 0.55 : 0.8;
      w = t === 1 ? 0.8 : t === 2 ? 0.5 : t === 3 ? 1 : 0;
    }
    if (m !== undefined) {
      const ww = w ?? 0.5;
      q.mo = m;
      q.mw = 19 + 15 * ww + (q.mw > 30 ? 4 : 0);
      q.mt = m > 0.3 && ww > 0.6 ? 1 : q.mt * (m > 0.3 ? 1 : 0);
      q.mc *= 0.55;
      q.ms *= 0.5;
    }
    return q;
  }

  /** the mouth at (cx, my): ONE arc (a quadratic: smile, flat, frown, smirk by corner lift and skew) or, when open, a single filled
   *  O. STROKE wide with round caps. */
  private mouthAt(f: FP, cx: number, my: number, scale = 1) {
    const c = this.ctx;
    const w = MOUTH_HALF * (f.mw / 24) * scale;
    c.strokeStyle = INK;
    c.fillStyle = INK;
    c.lineWidth = STROKE;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (f.mo > 0.12) {
      const rx = Math.min(w * 0.5, 6 + f.mo * 6) * (scale < 1 ? 0.8 : 1);
      const ry = 5 + f.mo * 9;
      c.beginPath();
      c.ellipse(cx, my + ry * 0.4, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
      return;
    }
    const lx = cx - w;
    const rx = cx + w + f.ms * 4;
    const ly = my - f.mc * 9;
    const ry = ly - f.ms * 10;
    const cy = my + f.mc * 23 + f.ms * 2;
    c.beginPath();
    c.moveTo(lx, ly);
    c.quadraticCurveTo(cx + f.ms * 6, cy, rx, ry);
    c.stroke();
  }

  /** blink envelope: the film's boolean blink, or a smooth blinkK */
  private shut(p: Pose) {
    return clamp01(p.blinkK ?? (p.blink ? 1 : 0));
  }

  /** a brow: one short quadratic arc whose outer/inner ends sit o and i px off the brow line */
  private brow(cx: number, by: number, sx: number, o: number, i: number, f: FP, alpha = 1) {
    const c = this.ctx;
    const vis = clamp01((Math.abs(o) + Math.abs(i) + Math.abs(f.by)) / 9) * alpha;
    if (vis < 0.05) return;
    c.save();
    c.globalAlpha = vis;
    c.lineWidth = f.thick ? STROKE : STROKE * 0.4;
    c.beginPath();
    c.moveTo(cx + sx * BROW_HALF, by + o * 0.5);
    c.quadraticCurveTo(cx, by + (o + i) * 0.25 - 4, cx - sx * BROW_HALF, by + i * 0.5);
    c.stroke();
    c.restore();
  }

  /** an eye: a solid dot (no glints), a thin ellipse when blinking, a closed arc for laugh / sleep / a full blink */
  private eye(x: number, ey: number, f: FP, bk: number, dy = 0) {
    const c = this.ctx;
    const open = clamp01(1 - bk) * (1 - Math.abs(f.arc));
    c.fillStyle = INK;
    c.strokeStyle = INK;
    if (f.arc > 0.5 || f.arc < -0.5 || (open < 0.22 && f.arc <= 0.5)) {
      const up = f.arc > 0.5;
      c.lineWidth = STROKE;
      c.beginPath();
      c.moveTo(x - EYE_R * 1.3, ey + (up ? 4 : 0));
      c.quadraticCurveTo(x, ey + (up ? -14 : 8), x + EYE_R * 1.3, ey + (up ? 4 : 0));
      c.stroke();
      return;
    }
    const k = Math.min(SHOCK_EYE_MAX, f.er);
    c.beginPath();
    c.ellipse(x, ey + dy, EYE_RX * k, Math.max(2, EYE_RY * k * Math.max(0.25, open)), 0, 0, Math.PI * 2);
    c.fill();
  }

  /** the face, front view: dot eyes at the spec's spacing and height, one short arc per brow, one arc (or O) for the mouth */
  private face(p: Pose, s: BlockSpec) {
    const c = this.ctx;
    const sh = (p.turn ?? 0) * 16;
    const lk = (p.look ?? 0) * 6;
    const f = this.fparams(p);
    const ey = HEAD_T + eyeY(s.hat, HEAD_B - HEAD_T) + (p.nod ?? 0) * 12;
    const bk = this.shut(p);
    c.save();
    c.translate(CX + sh, 0);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const dx = lk + (p.look ?? 0) * 3;
    const dy = (p.lookY ?? 0) * 6;
    this.eye(-EYE_DX + dx, ey, f, bk, dy);
    this.eye(EYE_DX + dx, ey, f, bk, dy);
    c.strokeStyle = s.brow ?? '#241912';
    const by = ey - BROW_DY + f.by * 0.6 + (bk > 0.5 ? 2 : 0);
    this.brow(-EYE_DX + lk, by, -1, f.bo, f.bi, f);
    this.brow(EYE_DX + lk, by, 1, f.boR, f.biR, f);
    const my = ey + MOUTH_DY;
    this.mouthAt(f, lk * 0.4, my);
    if ((p.sweat ?? 0) > 0.01) this.sweatDrops(p.sweat ?? 0, p.sweatT ?? 0, s, -sh);
    c.restore();
  }

  /** nerves: three teardrops slide down each temple on staggered clocks (a pure function of the clock) */
  private sweatDrops(amount: number, clock: number, s: BlockSpec, undo: number) {
    const c = this.ctx;
    const top = HEAD_T + faceTop(s.hat) + 8;
    for (const [sx, ph, sc] of [[1, 0.0, 1], [1, 0.52, 0.8], [-1, 0.27, 0.85], [-1, 0.8, 0.7]] as [number, number, number][]) {
      const u = (clock * 0.62 + ph) % 1;
      const a = Math.sin(Math.PI * Math.min(1, u * 1.15)) * Math.min(1, amount * 1.6);
      if (a < 0.05) continue;
      const r = 8 * sc * (0.75 + 0.5 * u);
      const x = sx * (HEAD_W / 2 - 17) + undo * 0;
      const y = top + u * 78;
      c.save();
      c.globalAlpha = Math.min(1, a * 1.4);
      c.beginPath();
      c.moveTo(x, y - r * 2.1);
      c.quadraticCurveTo(x + r * 1.25, y - r * 0.1, x, y + r);
      c.quadraticCurveTo(x - r * 1.25, y - r * 0.1, x, y - r * 2.1);
      c.closePath();
      c.fillStyle = '#a8e4ff';
      c.fill();
      c.lineWidth = OUTLINE * 0.7;
      c.strokeStyle = INK;
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.beginPath();
      c.arc(x - r * 0.35, y - r * 0.2, r * 0.28, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  /** the cap, front and back: a swept dome with a red piping line, a tall band, a gold badge, a thin black visor (front only) */
  private cap(s: BlockSpec, view: 'front' | 'back') {
    const c = this.ctx;
    const hc = s.hatColor;
    const band = s.band ?? '#b3282b';
    const hw = HEAD_W / 2;
    c.save();
    c.translate(CX, HEAD_T);
    if (s.hat === 'cap') {
      const dome = () => { c.beginPath(); c.moveTo(-hw - 6, 10); c.lineTo(-hw - 24, -34); c.quadraticCurveTo(-hw - 6, -80, 0, -80); c.quadraticCurveTo(hw + 6, -80, hw + 24, -34); c.lineTo(hw + 6, 10); c.closePath(); };
      this.block(dome, hc, -hw - 24, -80, hw + 24, 10);
      c.strokeStyle = band;
      c.lineWidth = OUTLINE;
      c.beginPath();
      c.moveTo(-hw - 16, -30);
      c.quadraticCurveTo(0, -48, hw + 16, -30);
      c.stroke();
      this.block(this.rr(-hw - 4, 2, HEAD_W + 8, 62, 6), band, -hw - 4, 2, hw + 4, 64);
      if (view === 'front') {
        this.block(this.rr(-hw + 2, 58, HEAD_W - 4, 12, 6), '#211c18', -hw + 2, 58, hw - 2, 70);
        c.fillStyle = '#dcae3e';
        c.beginPath();
        c.arc(0, 34, 17, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = band;
        c.beginPath();
        c.arc(0, 34, 8, 0, Math.PI * 2);
        c.fill();
        this.outline(() => { c.beginPath(); c.arc(0, 34, 17, 0, Math.PI * 2); }, 5);
      }
    } else if (s.hat === 'flatcap') {
      this.block(this.rr(-hw - 4, -58, HEAD_W + 8, 72, 22), hc, -hw - 4, -58, hw + 4, 14);
      if (view === 'front') {
        c.fillStyle = '#c4232a';
        c.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 8 : 18;
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          c.lineTo(Math.cos(a) * r, -20 + Math.sin(a) * r);
        }
        c.closePath();
        c.fill();
      }
    } else if (s.hat === 'beanie') {
      this.block(this.rr(-hw - 18, -86, HEAD_W + 36, 112, 34), hc, -hw - 18, -86, hw + 18, 26);
      if (view === 'front') {
        c.fillStyle = band;
        c.fillRect(-26, -70, 52, 26);
        this.outline(() => { c.beginPath(); c.rect(-26, -70, 52, 26); }, 5);
      }
    } else {
      this.block(this.rr(-hw - 4, -30, HEAD_W + 8, 64, 18), s.hair ?? '#4a3226', -hw - 4, -30, hw + 4, 34);
    }
    c.restore();
  }

  // ------------------------------------------------------------ the three views
  private armAngles(p: Pose): [number, number, number, number] {
    if (p.ang) return [...p.ang] as [number, number, number, number];
    const a0 = ARMS[p.arms ?? 'down'] ?? ARMS.down;
    let [oL, bL, oR, bR] = a0;
    if (p.armsFrom && p.armsK !== undefined) {
      const f0 = ARMS[p.armsFrom] ?? ARMS.down;
      const k = clamp01(p.armsK);
      [oL, bL, oR, bR] = [0, 1, 2, 3].map((i) => f0[i] + (a0[i] - f0[i]) * k) as [number, number, number, number];
    }
    if (p.arms === 'flail') {
      oL += Math.sin((p.phase ?? 0) * 20) * 0.5;
      oR += Math.sin((p.phase ?? 0) * 20 + 2) * 0.5;
    }
    if (p.walk !== undefined && (p.arms ?? 'down') === 'down') {
      oL += Math.sin(p.walk * Math.PI * 2) * 0.45;
      oR -= Math.sin(p.walk * Math.PI * 2) * 0.45;
    }
    return [oL, bL, oR, bR];
  }

  /** front and back: the jacket as a 2u x 2.1u block, arms with elbows, the head */
  private drawFB(p: Pose, back: boolean) {
    const c = this.ctx;
    const s = this.spec;
    const skin = s.skin ?? '#f2cd8c';
    const wk = p.walk;
    const sway = p.sway ?? 0;
    this.legs(wk === undefined ? 0 : Math.sin(wk * Math.PI * 2) * 0.36, wk === undefined ? 0 : -Math.sin(wk * Math.PI * 2) * 0.36, s, sway);
    const [oL, bL, oR, bR] = this.armAngles(p);
    const inFront = p.armsFront ?? (oL > 1.6 || oR > 1.6 || bL > 1.8 || bR > 1.8);
    const sg = p.shrug ?? 0;
    const arms = () => {
      if (p.noArms) return;
      this.arm(-1, oL, bL, s, skin, sg, p.tight ?? 0, p.reach ?? 1);
      this.arm(1, oR, bR, s, skin, sg, p.tight ?? 0, p.reach ?? 1);
    };
    // the upper body rides the hips: slid by `sway`, leaned about the waist by `twist`, breathing
    c.save();
    c.translate(CX + sway, LEG_TOP);
    c.rotate(p.twist ?? 0);
    c.scale(1 - 0.004 * (p.breathe ?? 0), 1 + 0.01 * (p.breathe ?? 0));
    c.translate(-CX, -LEG_TOP);
    if (!inFront) arms();
    // a neck block behind head and torso so a tilted or ducked head never shows daylight
    c.fillStyle = '#c9a56c';
    c.fillRect(CX - 42, T_TOP - 22, 84, 40);
    this.outline(() => { c.beginPath(); c.rect(CX - 42, T_TOP - 22, 84, 40); }, 6);
    const torso = this.rr(CX - T_HW, T_TOP, T_HW * 2, T_BOT - T_TOP, 8);
    this.block(torso, s.tunic, CX - T_HW, T_TOP, CX + T_HW, T_BOT);
    if (s.epaulette) {
      // small flat shoulder boards on the torso's top corners
      for (const sx of [-1, 1]) {
        const ep = this.poly([[CX + sx * (T_HW - 62), T_TOP - 2], [CX + sx * (T_HW - 2), T_TOP - 2], [CX + sx * (T_HW - 2), T_TOP + 22], [CX + sx * (T_HW - 56), T_TOP + 22]]);
        this.block(ep, s.epaulette, CX - T_HW, T_TOP, CX + T_HW, T_TOP + 22, 5);
      }
    }
    if (!back) {
      // lapels: two slanted panels either side of a shirt V, a red tab on each, a black tie
      c.fillStyle = s.shirt ?? '#d9d1b6';
      c.beginPath();
      c.moveTo(CX - 46, T_TOP + 2);
      c.lineTo(CX + 46, T_TOP + 2);
      c.lineTo(CX, T_TOP + 118);
      c.closePath();
      c.fill();
      for (const sx of [-1, 1]) {
        const lap = this.poly([[CX + sx * 46, T_TOP + 2], [CX + sx * 108, T_TOP + 2], [CX + sx * 70, T_TOP + 132], [CX + sx * 4, T_TOP + 120]]);
        this.block(lap, s.tunic, CX - 110, T_TOP, CX + 110, T_TOP + 132, 7);
        if (s.tabs) {
          const tab = this.poly([[CX + sx * 58, T_TOP + 26], [CX + sx * 94, T_TOP + 26], [CX + sx * 84, T_TOP + 62], [CX + sx * 64, T_TOP + 62]]);
          this.block(tab, s.tabs, CX - 100, T_TOP + 20, CX + 100, T_TOP + 66, 5);
        }
      }
      if (s.tie) {
        c.fillStyle = s.tie;
        c.beginPath();
        c.moveTo(CX - 14, T_TOP + 8);
        c.lineTo(CX + 14, T_TOP + 8);
        c.lineTo(CX + 20, T_TOP + 112);
        c.lineTo(CX, T_TOP + 136);
        c.lineTo(CX - 20, T_TOP + 112);
        c.closePath();
        c.fill();
        this.outline(() => { c.beginPath(); c.moveTo(CX - 14, T_TOP + 8); c.lineTo(CX - 20, T_TOP + 112); c.lineTo(CX, T_TOP + 136); c.lineTo(CX + 20, T_TOP + 112); c.lineTo(CX + 14, T_TOP + 8); }, 5);
      }
      if (s.aiguillette) {
        // a gold cord looped from the shoulder, as on the sheet
        c.strokeStyle = '#d9a93c';
        c.lineWidth = STROKE * 0.7;
        c.beginPath();
        c.moveTo(CX - 118, T_TOP + 14);
        c.bezierCurveTo(CX - 128, T_TOP + 90, CX - 84, T_TOP + 150, CX - 72, T_TOP + 214);
        c.stroke();
        c.beginPath();
        c.moveTo(CX - 118, T_TOP + 14);
        c.bezierCurveTo(CX - 72, T_TOP + 70, CX - 56, T_TOP + 130, CX - 70, T_TOP + 184);
        c.stroke();
      }
      if (s.medals) {
        const cols = ['#d9a93c', '#b3282b', '#e6e0c9', '#2a6a8a'];
        for (let i = 0; i < 4; i++) {
          const mx = CX + 62 + (i % 2) * 26;
          const my2 = T_TOP + 150 + Math.floor(i / 2) * 20;
          c.fillStyle = cols[i];
          c.fillRect(mx, my2, 22, 14);
          this.outline(() => { c.beginPath(); c.rect(mx, my2, 22, 14); }, 3);
        }
      }
    } else {
      // back: a plain jacket, a centre seam and a collar line
      this.seam(CX, T_TOP + 20, CX, T_BOT - 50, 4);
      c.strokeStyle = 'rgba(15,12,8,0.5)';
      c.lineWidth = OUTLINE;
      c.beginPath();
      c.moveTo(CX - 54, T_TOP + 6);
      c.quadraticCurveTo(CX, T_TOP + 30, CX + 54, T_TOP + 6);
      c.stroke();
    }
    this.block(this.rr(CX - T_HW, T_BOT - 56, T_HW * 2, 40, 4), s.belt ?? '#5e3b22', CX - T_HW, T_BOT - 56, CX + T_HW, T_BOT - 16);
    if (!back) {
      c.fillStyle = '#dcb44a';
      c.fillRect(CX - 24, T_BOT - 60, 48, 48);
      this.outline(() => { c.beginPath(); c.rect(CX - 24, T_BOT - 60, 48, 48); }, 4);
    }
    if (inFront) arms();
    this.headOn(p, () => {
      const hx = CX - HEAD_W / 2;
      this.block(this.rr(hx, HEAD_T, HEAD_W, HEAD_B - HEAD_T, 26), skin, hx, HEAD_T, hx + HEAD_W, HEAD_B);
      if (!back) this.face(p, s);
      if (back) {
        // the back of the head: hair down to the nape under the cap
        this.block(this.rr(hx + 2, HEAD_T + 20, HEAD_W - 4, 110, 22), s.hair ?? '#3a2a20', hx, HEAD_T, hx + HEAD_W, HEAD_T + 130, 8);
      } else if (s.hat === 'none' || s.hat === 'flatcap') {
        c.fillStyle = s.hair ?? '#4a3226';
        for (const sx of [-1, 1]) {
          c.beginPath();
          c.roundRect(CX + sx * (HEAD_W / 2 - 10) - 10, HEAD_T + 10, 20, 46, 6);
          c.fill();
        }
      }
      this.cap(s, back ? 'back' : 'front');
    });
    c.restore();
  }

  /** the head layer: slid, ducked (nod) and tilted about the neck, so it can lag and overshoot the body */
  private headOn(p: Pose, draw: () => void) {
    const c = this.ctx;
    const piv = HEAD_B - 6;
    c.save();
    c.translate(CX + (p.headX ?? 0), piv + (p.headY ?? 0) + (p.nod ?? 0) * 9);
    c.rotate(p.tilt ?? 0);
    c.translate(-CX, -piv);
    draw();
    c.restore();
  }

  /** side view, facing right (the film mirrors it for left): depth about 1.25u, the arm bent forward, the cap's peak forward */
  private drawSide(p: Pose) {
    const c = this.ctx;
    const s = this.spec;
    const skin = s.skin ?? '#f2cd8c';
    const D = Math.round(1.25 * U);
    const wk = p.walk;
    const sw = wk === undefined ? 0 : Math.sin(wk * Math.PI * 2) * 0.4;
    const sway = p.sway ?? 0;
    const skew = Math.asin(Math.max(-0.5, Math.min(0.5, sway / (FEET - LEG_TOP))));
    for (const [sgn, shade] of [[-1, 0.8], [1, 1]] as [number, number][]) {
      c.save();
      c.translate(CX + sway, LEG_TOP - 4);
      c.rotate(sw * sgn + skew);
      const L = FEET - LEG_TOP;
      this.block(this.rr(-U / 2, 0, U, L + 4, 8), s.trousers, -U / 2, 0, U / 2, L + 4);
      const boot = this.poly([[-U / 2, L - 62], [U / 2, L - 62], [U / 2 + 4, L - 20], [U / 2 + 44, L - 6], [U / 2 + 44, L + 4], [-U / 2, L + 4]]);
      this.block(boot, '#2a2622', -U / 2, L - 62, U / 2 + 44, L + 4);
      if (shade < 1) {
        c.fillStyle = 'rgba(0,0,0,0.28)';
        this.rr(-U / 2, 0, U, L + 4, 8)();
        c.fill();
      }
      c.restore();
    }
    const { fwd, nb: sideNb } = this.sideArmAngles(p);
    c.save();
    c.translate(CX + sway, LEG_TOP);
    c.rotate(p.twist ?? 0);
    c.scale(1 - 0.004 * (p.breathe ?? 0), 1 + 0.01 * (p.breathe ?? 0));
    c.translate(-CX, -LEG_TOP);
    const sideArm = () => {
      this.limb(CX + 4, T_TOP + 50 - (p.shrug ?? 0), fwd, fwd + sideNb, s, skin, 1, SLEEVE_W * 0.9);
    };
    this.block(this.rr(CX - D / 2, T_TOP, D, T_BOT - T_TOP, 8), s.tunic, CX - D / 2, T_TOP, CX + D / 2, T_BOT);
    c.fillStyle = '#d9b64f';
    for (let i = 0; i < 4; i++) {
      const by = T_TOP + 66 + i * 46;
      c.beginPath();
      c.arc(CX + D / 2 - 26, by, 9, 0, Math.PI * 2);
      c.fill();
      this.outline(() => { c.beginPath(); c.arc(CX + D / 2 - 26, by, 9, 0, Math.PI * 2); }, 3);
    }
    if (s.tabs) {
      c.fillStyle = s.tabs;
      c.fillRect(CX + D / 2 - 50, T_TOP + 8, 30, 38);
      this.outline(() => { c.beginPath(); c.rect(CX + D / 2 - 50, T_TOP + 8, 30, 38); }, 4);
    }
    this.block(this.rr(CX - D / 2, T_BOT - 56, D, 40, 4), s.belt ?? '#5e3b22', CX - D / 2, T_BOT - 56, CX + D / 2, T_BOT - 16);
    c.fillStyle = '#dcb44a';
    c.fillRect(CX + D / 2 - 36, T_BOT - 60, 34, 48);
    this.outline(() => { c.beginPath(); c.rect(CX + D / 2 - 36, T_BOT - 60, 34, 48); }, 4);
    sideArm();
    // head in profile: a square block, the dot eye and brow at the front, a short mouth
    const hw = HEAD_W / 2;
    this.headOn(p, () => {
      this.block(this.rr(CX - hw, HEAD_T, HEAD_W, HEAD_B - HEAD_T, 26), skin, CX - hw, HEAD_T, CX + hw, HEAD_B);
      const fp = this.fparams(p);
      const ey = HEAD_T + eyeY(s.hat, HEAD_B - HEAD_T) + (p.nod ?? 0) * 12;
      const bk = this.shut(p);
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const ex = CX + 0.23 * HEAD_W + (p.look ?? 0) * 4;
      this.eye(ex, ey, fp, bk, (p.lookY ?? 0) * 5);
      c.strokeStyle = s.brow ?? '#241912';
      this.brow(ex + 4, ey - BROW_DY + fp.by * 0.6, 1, fp.bo, fp.bi, fp);
      this.mouthAt(fp, ex + 4, ey + MOUTH_DY, 0.62);
      c.restore();
      c.save();
      c.translate(CX, HEAD_T);
      if (s.hat === 'cap') {
        const dome = this.poly([[-hw - 8, 10], [-hw - 18, -30], [-40, -76], [60, -70], [hw + 8, -22], [hw + 4, 10]]);
        this.block(dome, s.hatColor, -hw - 18, -76, hw + 8, 10);
        c.strokeStyle = s.band ?? '#b3282b';
        c.lineWidth = OUTLINE;
        c.beginPath();
        c.moveTo(-hw - 8, -26);
        c.lineTo(hw, -18);
        c.stroke();
        this.block(this.rr(-hw - 4, 2, HEAD_W + 8, 62, 6), s.band ?? '#b3282b', -hw - 4, 2, hw + 4, 64);
        this.block(this.poly([[hw + 2, 52], [hw + 96, 68], [hw + 90, 80], [hw + 2, 74]]), '#211c18', hw, 52, hw + 96, 80);
        c.fillStyle = '#dcae3e';
        c.fillRect(hw - 34, 28, 40, 12);
        this.outline(() => { c.beginPath(); c.rect(hw - 34, 28, 40, 12); }, 4);
      } else if (s.hat === 'beanie') {
        this.block(this.rr(-hw - 12, -84, HEAD_W + 24, 112, 34), s.hatColor, -hw - 12, -84, hw + 12, 28);
      } else if (s.hat === 'flatcap') {
        this.block(this.poly([[-hw, 12], [-hw + 6, -50], [hw - 20, -60], [hw, 12]]), s.hatColor, -hw, -60, hw, 12);
        c.fillStyle = '#c4232a';
        c.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 6 : 13;
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          c.lineTo(hw - 40 + Math.cos(a) * r, -26 + Math.sin(a) * r);
        }
        c.closePath();
        c.fill();
      } else {
        this.block(this.rr(-hw - 4, -30, HEAD_W + 8, 64, 18), s.hair ?? '#4a3226', -hw, -30, hw, 34);
      }
      c.restore();
    });
    c.restore();
  }

  draw(p: Pose) {
    const key = JSON.stringify(p);
    if (key === this.last) return;
    this.last = key;
    const c = this.ctx;
    c.setTransform(RES, 0, 0, RES, 0, 0);
    c.clearRect(0, 0, WB, HB);
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const squash = p.squash ?? 1;
    c.translate(p.shake ?? 0, p.bob ?? 0);
    c.translate(CX, FEET);
    c.rotate(p.lean ?? 0);
    c.scale(1 / Math.sqrt(squash), squash);
    c.translate(-CX, -FEET);
    let view = p.view ?? 'front';
    const vk = p.viewK ?? 1;
    if (p.viewFrom && p.viewFrom !== view && vk > 0 && vk < 1) {
      // a turn between views: a quick squash-flip. The old view narrows to a sliver, the new one opens out, with a small hop
      const nar = Math.abs(Math.cos(Math.PI * vk));
      if (vk < 0.5) view = p.viewFrom;
      c.translate(CX, FEET);
      c.scale(0.16 + 0.84 * nar, 1 + 0.035 * Math.sin(Math.PI * vk));
      c.translate(-CX, -FEET);
    }
    if (view === 'side') this.drawSide(p);
    else this.drawFB(p, view === 'back');
    const soot = clamp01(p.soot ?? 0);
    if (soot > 0) {
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = `rgba(14,10,10,${0.7 * soot})`;
      c.fillRect(0, 0, WB, HB);
    }
    c.restore();
    if (p.cut !== undefined) {
      // standing behind the table with legs hidden: everything under this canvas y is cleared
      c.setTransform(RES, 0, 0, RES, 0, 0);
      c.clearRect(0, p.cut, WB, HB);
    }
    this.tex.needsUpdate = true;
  }
}

export type { Arms };
