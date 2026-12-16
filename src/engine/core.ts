// The render core: renderer, ink lines, depth of field, bloom and grade, shared by every shot of a film.
// Per view (a shot at one subframe): normal+depth pass -> colour pass (HDR) -> ink -> fx (the fireball) ->
// bloom -> accumulate with a weight (motion-blur subframes and crossfades both average here).
// Then one pass to the canvas: downsample, ACES, grade, dither.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  AO_BLUR_FRAG, AO_FRAG, BLOOM_DOWN_FRAG, BLOOM_PRE_FRAG, BLOOM_UP_FRAG, COMPOSE_FRAG, DOF_COMP_FRAG, DOF_GATHER_FRAG, DOF_PRE_FRAG, GLOW_FRAG, INK_FRAG,
  POST_OFF, RAYS_FRAG, STREAK_FRAG, mergePost, quadVert as quadVert2,
  type PostOptions, type PostSettings,
} from './kit/post';

const quadVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export interface Grade {
  exposure: number;
  lift: number;
  gain: number;
  sat: number;
  warm: number;
  flash: number;
  contrast: number;
  /** the colour the blacks lift to (multiplies lift); the reference's shadows sit on a soft plum or lavender, never black */
  liftTint?: [number, number, number];
  /** midtone power after contrast: under 1 brightens the mids without moving black or white */
  gamma?: number;
}

export const DEFAULT_GRADE: Grade = { exposure: 1, lift: 0.06, gain: 1, sat: 1, warm: 0, flash: 0, contrast: 1 };

export interface ViewOpts {
  clear: THREE.Color;
  ink: number; // 0..1 strength of the set's ink lines
  inkFar: number;
  bloom: number;
  bloomThreshold: number;
  focus?: number; // depth of field: focus distance, metres
  aperture?: number; // 0 = no depth of field; 1 = a 1/d difference of 1 gives the full blur radius
  /** round 8: per-view overrides of the post settings (this shot's sun, haze, rays, dof...). Ignored unless core.setPost() was called. */
  post?: PostOptions;
}

/** Round 8: what vfx / transitions can drive on the final pass, per frame (all default to "off"). All are pure functions of what you set. */
export interface FinalFx {
  /** chromatic aberration pulse added to the base amount, in uv units (0.004 is a strong pulse) */
  ca: number;
  /** extra vignette (0..1) */
  vig: number;
  /** zoom about the centre (1 = none, 1.08 = punch in) */
  zoom: number;
  /** picture shift in uv (screen shake) */
  shift: [number, number];
  /** directional (whip) blur in uv units along dir; 0 = off */
  whip: number;
  whipDir: [number, number];
  /** extra roll in radians about the centre (whip / dutch pulses) */
  roll: number;
}

/** Numerical guards for three's physical shader (round 13, "ink specks" / dotted light lines).
 *  1. The Smith visibility term is 0.5 / max(gv + gl, 1e-6). Where the surface is seen AND lit at a grazing angle (thin
 *     brass tubes and rims, plank bevels and silhouettes under a close lamp) gv + gl -> 0, so the term reaches 5e5 and a
 *     single pixel carries 1e2..1e5 of specular: bright dotted lines, and (half float overflow -> inf/NaN) black dots
 *     after bloom/DoF. A floor of 0.05 leaves every normal highlight untouched (gv + gl is ~0.5 there).
 *  2. The anisotropic tangent frame (brass, gold) comes from the geometric normal, not the normal-mapped one; the GGX
 *     anisotropic D then divides by ~0 when the half vector is the geometric normal. Re-orthogonalise T/B to the shading normal. */
(function guardPhysicalShader() {
  const C = THREE.ShaderChunk;
  const V0 = 'return 0.5 / max( gv + gl, EPSILON );';
  if (C.lights_physical_pars_fragment.includes(V0)) C.lights_physical_pars_fragment = C.lights_physical_pars_fragment.split(V0).join('return 0.5 / max( gv + gl, 0.05 );');
  const B0 = 'material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;';
  if (C.lights_physical_fragment.includes(B0)) {
    C.lights_physical_fragment = C.lights_physical_fragment.replace(B0, B0 + `
	{
		vec3 aT = material.anisotropyT - normal * dot( normal, material.anisotropyT );
		float aTl = length( aT );
		if ( aTl < 0.05 ) {
			vec3 upA = abs( normal.y ) < 0.99 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
			aT = normalize( cross( upA, normal ) );
			material.anisotropy = 0.0;
		} else aT /= aTl;
		vec3 aB = cross( normal, aT );
		material.anisotropyB = dot( aB, material.anisotropyB ) < 0.0 && material.anisotropy > 0.0 ? - aB : aB;
		material.anisotropyT = aT;
	}`);
  }
})();

export class Core {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly fx = new THREE.Scene(); // drawn after the ink pass: the fireball
  /** Round 102: translucent volumes (the flour clouds) that hide the ink of whatever is behind them. Each must also
   *  be on layer 3. They write a veil into the normal target's alpha; the ink pass fades its lines under it. */
  veils: THREE.Points[] = [];
  readonly W: number;
  readonly H: number;
  readonly nTarget: THREE.WebGLRenderTarget;
  /** @internal (round 8: the post rig reads these) */
  cTarget: THREE.WebGLRenderTarget;
  /** @internal */
  iTarget: THREE.WebGLRenderTarget;
  private accTarget: THREE.WebGLRenderTarget;
  /** round 79: a dissolve's incoming shot accumulates here, is graded on its own and mixed in display space */
  private accTarget2: THREE.WebGLRenderTarget;
  private layer = 0;
  private inkQuad: FullScreenQuad;
  private accQuad: FullScreenQuad;
  private finalQuad: FullScreenQuad;
  private inkMat: THREE.ShaderMaterial;
  private accMat: THREE.ShaderMaterial;
  /** render scale, for line widths */
  readonly scaleF: number;
  readonly finalMat: THREE.ShaderMaterial;
  /** the VHS rewind glitch, applied in the final pass: amount 0..1 (0 = off) and the film clock in seconds (the whole effect is a function of these two) */
  setGlitch(amount: number, t: number) {
    this.finalMat.uniforms.uGl.value = amount;
    this.finalMat.uniforms.uGt.value = t;
    this.time = t;
  }
  /** the film clock in seconds, for animated grain and drifting haze (setGlitch also sets it) */
  setTime(t: number) {
    this.finalMat.uniforms.uGt.value = t;
    this.time = t;
  }
  /** Switch on the round-8 post stack (AO, haze, rim, bokeh DoF, rays, bloom chain, LUT, vignette, grain, CA). Call before the first view. */
  setPost(p: PostOptions | null) {
    if (!p) {
      this.post = null;
      return;
    }
    this.post = mergePost(POST_OFF, p);
    if (!this.rig) this.rig = new PostRig(this);
  }
  /** change the base settings later (merged into the current ones) */
  updatePost(p: PostOptions) {
    if (this.post) this.post = mergePost(this.post, p);
  }
  private bloom: UnrealBloomPass;
  /** Round 8: the rich post stack. null = the old pipeline, untouched. Set with setPost() before the first view. */
  post: PostSettings | null = null;
  /** Round 8: per-frame final-pass effects driven by vfx / transitions (see FinalFx). */
  finalFx: FinalFx = { ca: 0, vig: 0, zoom: 1, shift: [0, 0], whip: 0, whipDir: [1, 0], roll: 0 };
  /** Round 8: set to {} to collect per-stage milliseconds (gl.finish between stages, so it slows the frame). */
  prof: Record<string, number> | null = null;
  private rig: PostRig | null = null;
  private time = 0;
  private normalMat = new THREE.MeshNormalMaterial();
  private swaps: { mesh: THREE.Mesh; normal: THREE.Material }[] = [];

  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(o.width, o.height, false);
    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.scaleF = o.scale;
    this.W = Math.round(o.width * o.scale);
    this.H = Math.round(o.height * o.scale);
    const { W, H } = this;
    this.camera = new THREE.PerspectiveCamera(45, o.width / o.height, 0.05, 600);

    const rt = (opts: THREE.RenderTargetOptions = {}) =>
      new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...opts });
    this.nTarget = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthTexture: new THREE.DepthTexture(W, H, THREE.FloatType),
    });
    this.cTarget = rt({ samples: 4 });
    this.iTarget = rt({ depthBuffer: false });
    this.accTarget = rt({ depthBuffer: false });
    this.accTarget2 = rt({ depthBuffer: false });

    this.inkMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.cTarget.texture },
        tNormal: { value: this.nTarget.texture },
        tDepth: { value: this.nTarget.depthTexture },
        uTexel: { value: new THREE.Vector2(1 / W, 1 / H) },
        uNear: { value: 0.05 },
        uFar: { value: 600 },
        uW: { value: 2.0 * o.scale },
        uInk: { value: new THREE.Color('#1a1220') },
        uInkFar: { value: 60 },
        uStrength: { value: 0.5 },
        uFocus: { value: 3 },
        uAperture: { value: 0 },
        uMaxR: { value: 10 * o.scale },
      },
      vertexShader: quadVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor; uniform sampler2D tNormal; uniform sampler2D tDepth;
        uniform vec2 uTexel; uniform float uNear; uniform float uFar; uniform float uW;
        uniform vec3 uInk; uniform float uInkFar; uniform float uStrength;
        uniform float uFocus; uniform float uAperture; uniform float uMaxR;
        varying vec2 vUv;
        float lin(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
        float D(vec2 o) { return lin(texture2D(tDepth, vUv + o).x); }
        vec3 N(vec2 o) { return normalize(texture2D(tNormal, vUv + o).xyz * 2.0 - 1.0 + vec3(1e-5)); }
        float cocAt(float d) { return clamp(abs(1.0 / max(d, 0.05) - 1.0 / uFocus) * uAperture, 0.0, 1.0); }
        void main() {
          vec4 col = texture2D(tColor, vUv);
          float d0 = D(vec2(0.0));
          float c0 = 0.0;
          // depth of field: a gather over a golden-angle disc; nearer samples spread over sharper ones,
          // farther ones never bleed onto something nearer and sharper
          if (uAperture > 0.0) {
            c0 = cocAt(d0);
            vec3 acc = col.rgb;
            float ws = 1.0;
            for (int i = 1; i < 28; i++) {
              float fi = float(i);
              float r = sqrt(fi / 28.0);
              float a = fi * 2.39996;
              vec2 off = vec2(cos(a), sin(a)) * r * uMaxR * uTexel;
              float di = lin(texture2D(tDepth, vUv + off).x);
              float ci = cocAt(di);
              float eff = di < d0 ? ci : min(ci, c0);
              float w = smoothstep(r - 0.12, r, eff);
              acc += texture2D(tColor, vUv + off).rgb * w;
              ws += w;
            }
            col.rgb = acc / ws;
          }
          if (uStrength <= 0.001) { gl_FragColor = col; return; }
          vec2 dx = vec2(uTexel.x * uW, 0.0);
          vec2 dy = vec2(0.0, uTexel.y * uW);
          float lap = abs(D(-dx) + D(dx) - 2.0 * d0) + abs(D(-dy) + D(dy) - 2.0 * d0);
          float depthEdge = smoothstep(0.02, 0.06, lap / max(d0, 1e-3));
          vec3 n0 = N(vec2(0.0));
          float ne = max(max(1.0 - dot(n0, N(dx)), 1.0 - dot(n0, N(-dx))), max(1.0 - dot(n0, N(dy)), 1.0 - dot(n0, N(-dy))));
          float normalEdge = smoothstep(0.3, 0.55, ne);
          float e = max(depthEdge, normalEdge);
          e *= 1.0 - smoothstep(uInkFar * 0.3, uInkFar, d0) * 0.85;
          e *= 1.0 - smoothstep(0.12, 0.45, c0);
          e *= 1.0 - smoothstep(0.03, 0.35, 1.0 - texture2D(tNormal, vUv).a); // round 102: no ink through the flour clouds
          col.rgb = mix(col.rgb, uInk * min(col.rgb * 0.6 + 0.4, vec3(1.0)), clamp(e * uStrength, 0.0, 1.0));
          gl_FragColor = col;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.inkQuad = new FullScreenQuad(this.inkMat);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.35, 0.35, 1.0);

    this.accMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: this.iTarget.texture }, uWeight: { value: 1 } },
      vertexShader: quadVert,
      fragmentShader: `uniform sampler2D tSrc; uniform float uWeight; varying vec2 vUv;
        void main(){ gl_FragColor = vec4(texture2D(tSrc, vUv).rgb * uWeight, 1.0); }`,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquation: THREE.AddEquation,
      depthTest: false,
      depthWrite: false,
    });
    this.accQuad = new FullScreenQuad(this.accMat);

    this.finalMat = new THREE.ShaderMaterial({
      uniforms: {
        tAcc: { value: this.accTarget.texture },
        uOut: { value: new THREE.Vector2(1 / o.width, 1 / o.height) },
        uExposure: { value: 1 },
        uLift: { value: 0.06 },
        uGain: { value: 1 },
        uSat: { value: 1 },
        uWarm: { value: 0 },
        uFlash: { value: 0 },
        uContrast: { value: 1 },
        uGamma: { value: 1 },
        uLiftTint: { value: new THREE.Vector3(1, 1, 1) },
        uMix: { value: 1 },
        uGl: { value: 0 },
        uGt: { value: 0 },
        // round 8 (all neutral by default: old films render exactly as before)
        uLut: { value: null },
        uLutOn: { value: 0 },
        uLutAmt: { value: 1 },
        uLutN: { value: 32 },
        uVig: { value: 0 },
        uVigPow: { value: 2 },
        uVigRound: { value: 0.5 },
        uVigTint: { value: new THREE.Vector3(0, 0, 0) },
        uGrain: { value: 0 },
        uGrainSize: { value: 1.2 },
        uCA: { value: 0 },
        uToneHue: { value: 0 },
        uSatHold: { value: 0.5 },
        uShoulder: { value: 0.8 },
        uAsp: { value: o.width / o.height },
        uZoom: { value: 1 },
        uShift: { value: new THREE.Vector2(0, 0) },
        uWhip: { value: 0 },
        uWhipDir: { value: new THREE.Vector2(1, 0) },
        uRoll: { value: 0 },
      },
      vertexShader: quadVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tAcc; uniform vec2 uOut; uniform float uGl; uniform float uGt;
        uniform float uExposure; uniform float uLift; uniform float uGain; uniform float uSat; uniform float uWarm; uniform float uFlash; uniform float uContrast; uniform vec3 uLiftTint; uniform float uGamma; uniform float uMix;
        uniform sampler3D uLut; uniform float uLutOn; uniform float uLutAmt; uniform float uLutN;
        uniform float uVig; uniform float uVigPow; uniform float uVigRound; uniform vec3 uVigTint; uniform float uGrain; uniform float uGrainSize; uniform float uCA;
        uniform float uToneHue; uniform float uSatHold; uniform float uShoulder; uniform float uAsp; uniform float uZoom; uniform vec2 uShift; uniform float uWhip; uniform vec2 uWhipDir; uniform float uRoll;
        varying vec2 vUv;
        vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        // hue-preserving filmic: tone map the brightest channel, keep the channel ratios (saturated, painterly), bleed to white only in the very top
        vec3 tonemap(vec3 x) {
          vec3 a = aces(x);
          if (uToneHue <= 0.0) return a;
          float mx = max(max(x.r, x.g), x.b);
          float tm = aces(vec3(mx)).x;
          vec3 h = x * (tm / max(mx, 1e-4));
          h = mix(h, vec3(tm), smoothstep(uShoulder, 1.0, tm) * (1.0 - uSatHold));
          return mix(a, h, uToneHue);
        }
        vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0001)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 samp(vec2 uv) {
          vec2 o = uOut * 0.25;
          return 0.25 * (texture2D(tAcc, uv + vec2(-o.x, -o.y)).rgb + texture2D(tAcc, uv + vec2(o.x, -o.y)).rgb
                       + texture2D(tAcc, uv + vec2(-o.x, o.y)).rgb + texture2D(tAcc, uv + vec2(o.x, o.y)).rgb);
        }
        void main() {
          vec3 c;
          float gl = 0.0; float bar = 0.0; float snow = 0.0;
          if (uGl > 0.001) {
            // VHS rewind: a pure function of uGt (seconds) and uGl (0..1). Vertical roll, torn rows, tracking bars, RGB split, scanlines, snow.
            gl = uGl;
            vec2 uv = vUv;
            float ft = floor(uGt * 30.0);
            float roll = fract(uGt * 1.7 + 0.35 * sin(uGt * 3.1));
            float jump = step(0.82, hash(vec2(ft, 3.0))) * (hash(vec2(ft, 5.0)) - 0.5) * 0.5; // a few frames of vertical slip
            uv.y = fract(uv.y + jump * gl + (roll < 0.06 ? roll * 6.0 * 0.12 * gl : 0.0));
            float row = floor(vUv.y * 120.0);
            float rh = hash(vec2(row, ft));
            float tear = (rh > 0.9 ? (rh - 0.9) * 10.0 : 0.0) * (hash(vec2(row, ft + 7.0)) - 0.5) * 0.28;
            // the tracking bar: a band that crawls up the picture, dragging the rows sideways
            float by = fract(0.9 - uGt * 0.55);
            float bd = (vUv.y - by);
            bar = smoothstep(0.075, 0.0, abs(bd)) * gl;
            float bandTear = bar * (sin(vUv.y * 340.0 + uGt * 40.0) * 0.03 + (hash(vec2(row, ft + 1.0)) - 0.5) * 0.05);
            float by2 = fract(0.35 - uGt * 0.9);
            float bar2 = smoothstep(0.03, 0.0, abs(vUv.y - by2)) * gl;
            bandTear += bar2 * (hash(vec2(row, ft + 2.0)) - 0.5) * 0.08;
            uv.x += (tear * gl + bandTear) ;
            float split = (0.006 + 0.016 * gl) * (0.6 + 0.4 * hash(vec2(ft, 9.0))) + bar * 0.012;
            c = vec3(samp(uv + vec2(split, 0.0)).r, samp(uv).g, samp(uv - vec2(split, 0.0)).b);
            // chroma smear: bleed the red channel along the row
            c.r = mix(c.r, samp(uv + vec2(split * 3.0, 0.0)).r, 0.35);
            snow = bar * (hash(vUv * 937.0 + ft) - 0.4) * 0.9 + (hash(vUv * 611.0 + ft * 1.3) - 0.5) * 0.12 * gl;
            c = c * (1.0 + 0.0);
            c += vec3(snow);
            c *= 1.0 - 0.18 * gl * (0.5 + 0.5 * sin(vUv.y * 1080.0 * 0.5 * 6.2832 / 2.0)); // scanlines
            c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(0.85, 0.95, 1.15), 0.25 * gl); // faded tape tint
          } else {
            vec2 uv = vUv;
            if (uZoom != 1.0 || uRoll != 0.0 || uShift.x != 0.0 || uShift.y != 0.0) {
              vec2 q = (uv - 0.5) * vec2(uAsp, 1.0);
              float cr = cos(uRoll), sr = sin(uRoll);
              q = vec2(cr * q.x - sr * q.y, sr * q.x + cr * q.y) / uZoom;
              uv = q / vec2(uAsp, 1.0) + 0.5 - uShift;
            }
            if (uCA > 0.0 || uWhip > 0.0) {
              vec2 dir = (uv - 0.5) * uCA * 2.0;
              if (uWhip > 0.0) {
                vec3 acc = vec3(0.0);
                for (int i = 0; i < 9; i++) {
                  float k = (float(i) / 8.0 - 0.5) * uWhip;
                  vec2 w = uWhipDir * k;
                  acc += vec3(samp(uv + w + dir).r, samp(uv + w).g, samp(uv + w - dir).b);
                }
                c = acc / 9.0;
              } else c = vec3(samp(uv + dir).r, samp(uv).g, samp(uv - dir).b);
            } else c = samp(uv);
          }
          c = tonemap(max(c, vec3(0.0)) * uExposure);
          c = toSRGB(c);
          c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);
          c = pow(c, vec3(uGamma)); // midtones up or down; black and white stay
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, uSat);
          c += vec3(uWarm, uWarm * 0.25, -uWarm * 0.6);
          vec3 lf = uLift * uLiftTint;
          c = lf + c * (uGain - lf);
          // a flash of fire light: the fill burns hot and warm, the ink lines stay dark (a flat white veil
          // turned the characters to ghosts, round 29); only a little of it is a veil
          c = min(c * (1.0 + uFlash * 1.5 * vec3(1.0, 0.82, 0.55)), vec3(1.0));
          c = mix(c, vec3(1.0, 0.94, 0.84), uFlash * 0.32);
          if (uLutOn > 0.5) {
            vec3 lc = texture(uLut, clamp(c, 0.0, 1.0) * ((uLutN - 1.0) / uLutN) + 0.5 / uLutN).rgb;
            c = mix(c, lc, uLutAmt);
          }
          if (uVig > 0.0) {
            vec2 q = (vUv - 0.5) * vec2(mix(1.0, uAsp, uVigRound), 1.0);
            float r = length(q) / length(vec2(0.5 * mix(1.0, uAsp, uVigRound), 0.5));
            float vg = pow(smoothstep(0.32, 1.0, r), uVigPow) * uVig;
            c = c * (1.0 - clamp(vg, 0.0, 1.0) * 0.85) + uVigTint * clamp(vg, 0.0, 1.0);
          }
          if (uGrain > 0.0) {
            vec2 gp = floor(gl_FragCoord.xy / uGrainSize) + vec2(floor(uGt * 24.0) * 37.17, floor(uGt * 24.0) * 11.31);
            float gn = hash(gp) + hash(gp + 17.3) - 1.0;
            float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
            c += gn * uGrain * (0.45 + 1.8 * l2 * (1.0 - l2));
          }
          c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(c * uMix, uMix);
        }`,
      // added onto a black screen: one pass at uMix 1, or a dissolve's two graded pictures at 1-k and k
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquation: THREE.AddEquation,
      depthTest: false,
      depthWrite: false,
    });
    this.finalQuad = new FullScreenQuad(this.finalMat);
  }

  /** Every opaque mesh on layer 0 gets a normal material for the ink pass. Call once the world is built. */
  collect(scene: THREE.Object3D) {
    this.swaps = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.layers.isEnabled(0)) return;
      this.swaps.push({ mesh: m, normal: (m.userData.normalMaterial as THREE.Material) ?? this.normalMat });
    });
  }

  begin() {
    const r = this.renderer;
    r.setClearColor(0x000000, 1);
    for (const tg of [this.accTarget, this.accTarget2]) {
      r.setRenderTarget(tg);
      r.clear();
    }
    this.layer = 0;
  }

  /** which accumulator the next views add into (0, or 1 for a dissolve's incoming shot) */
  setLayer(i: number) {
    this.layer = i;
  }

  /** normals + depth (layer 0 only: no sky, rain, glows), and the cloud veils */
  private renderNormals(scene: THREE.Scene) {
    const r = this.renderer;
    const cam = this.camera;

      for (const s of this.swaps) {
        s.mesh.userData.colorMaterial = s.mesh.material;
        s.mesh.material = s.normal;
      }
      cam.layers.set(0);
      r.setRenderTarget(this.nTarget);
      r.setClearColor(new THREE.Color(0.5, 0.5, 1.0), 1);
      r.clear();
      const fog = scene.fog;
      const bg = scene.background;
      scene.fog = null;
      scene.background = null;
      r.render(scene, cam);
      for (const s of this.swaps) s.mesh.material = s.mesh.userData.colorMaterial as THREE.Material;
      const veils = this.veils.filter((v) => v.visible);
      if (veils.length) {
        // keep rgb (the normals), multiply alpha by (1 - the cloud's alpha), depth-tested against the scene
        const saved = veils.map((v) => {
          const m = v.material as THREE.Material;
          const k = { m, blending: m.blending, bs: m.blendSrc, bd: m.blendDst, bsa: m.blendSrcAlpha, bda: m.blendDstAlpha };
          m.blending = THREE.CustomBlending;
          m.blendSrc = THREE.ZeroFactor;
          m.blendDst = THREE.OneFactor;
          m.blendSrcAlpha = THREE.ZeroFactor;
          m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
          return k;
        });
        cam.layers.set(3);
        r.render(scene, cam);
        for (const k of saved) {
          k.m.blending = k.blending;
          k.m.blendSrc = k.bs;
          k.m.blendDst = k.bd;
          k.m.blendSrcAlpha = k.bsa;
          k.m.blendDstAlpha = k.bda;
        }
      }
      scene.fog = fog;
      scene.background = bg;
      }

  /** Render the scene from this.camera and add it into the accumulator with this weight. */
  view(scene: THREE.Scene, weight: number, o: ViewOpts) {
    if (this.post && this.rig) return this.viewRich(scene, weight, o);
    const r = this.renderer;
    const cam = this.camera;
    // 1. normals + depth
    if (o.ink > 0.001 || (o.aperture ?? 0) > 0 || this.fx.children.some((c) => c.visible)) this.renderNormals(scene);
    // 2. colour
    cam.layers.enableAll();
    r.shadowMap.needsUpdate = true;
    r.setRenderTarget(this.cTarget);
    r.setClearColor(o.clear, 1);
    r.clear();
    r.render(scene, cam);
    // 3. ink
    const u = this.inkMat.uniforms;
    u.uStrength.value = o.ink;
    u.uInkFar.value = o.inkFar;
    u.uFocus.value = Math.max(0.2, o.focus ?? 3);
    u.uAperture.value = o.aperture ?? 0;
    r.setRenderTarget(this.iTarget);
    this.inkQuad.render(r);
    // 3b. fx over the inked picture, clipped by the scene's depth
    if (this.fx.children.some((c) => c.visible)) r.render(this.fx, cam);
    // 4. bloom
    this.bloom.strength = o.bloom;
    this.bloom.threshold = o.bloomThreshold;
    this.bloom.render(r, this.iTarget, this.iTarget, 0, false);
    // 5. accumulate
    r.setRenderTarget(this.layer ? this.accTarget2 : this.accTarget);
    this.accMat.uniforms.uWeight.value = weight;
    this.accQuad.render(r);
  }

  /** the round-8 view: normals -> colour -> (AO, rim, haze) -> bokeh DoF -> ink -> fx -> glow (bloom, streak, rays) -> accumulate */
  private viewRich(scene: THREE.Scene, weight: number, o: ViewOpts) {
    const r = this.renderer;
    const cam = this.camera;
    const rig = this.rig!;
    const S = mergePost(this.post!, o.post);
    const P = this.prof;
    const mark = (n: string) => {
      if (!P) return;
      r.getContext().finish();
      const t = performance.now();
      P[n] = (P[n] ?? 0) + (t - (P._last ?? t));
      P._last = t;
    };
    if (P) {
      r.getContext().finish();
      P._last = performance.now();
    }
    // 1. normals + depth
    this.renderNormals(scene);
    mark('normals');
    // 2. colour
    cam.layers.enableAll();
    r.shadowMap.needsUpdate = true;
    if (S.env) {
      scene.environment = S.env;
      (scene as any).environmentIntensity = S.envIntensity;
    }
    r.setRenderTarget(this.cTarget);
    r.setClearColor(o.clear, 1);
    r.clear();
    r.render(scene, cam);
    mark('colour');
    rig.frameUniforms(cam);
    let cur: THREE.Texture = this.cTarget.texture;
    // 3. AO + rim + haze
    const useAO = S.ao.on && S.ao.strength > 0;
    const useRim = S.rim.on && S.rim.strength > 0;
    const useHaze = S.haze.on && (S.haze.density > 0 || S.haze.horizon > 0);
    if (useAO) {
      rig.ao(S);
      mark('ao');
    }
    if (useAO || useRim || useHaze) {
      cur = rig.compose(cur, S, useAO, useRim, useHaze, this.time);
      mark('compose');
    }
    // 4. depth of field
    const ap = o.aperture ?? 0;
    if (S.dof.on && ap > 0) {
      cur = rig.dof(cur, S, Math.max(0.2, o.focus ?? 3), ap);
      mark('dof');
    }
    // 5. ink
    rig.ink(cur, S, o, Math.max(0.2, o.focus ?? 3), ap);
    mark('ink');
    if (this.fx.children.some((c) => c.visible)) r.render(this.fx, cam);
    // 6. glow
    rig.glow(S, o, this.time);
    mark('glow');
    // 7. accumulate
    r.setRenderTarget(this.layer ? this.accTarget2 : this.accTarget);
    this.accMat.uniforms.uWeight.value = weight;
    this.accQuad.render(r);
    mark('acc');
  }

  /** Grade and show the frame. With g2 and k > 0 (a dissolve), layer 1 is graded with g2 and the two pictures
   *  are mixed on screen at 1-k and k: an editor's crossfade, linear in what you see (round 79: mixing the linear
   *  light before the tone map held the brighter shot and dropped to the darker one in the last two frames). */
  finish(g: Grade, g2?: Grade, k = 0) {
    const r = this.renderer;
    const fm = this.finalMat.uniforms;
    r.setRenderTarget(null);
    r.setClearColor(0x000000, 1);
    r.clear();
    this.applyFinalPost();
    const pass = (tex: THREE.Texture, gg: Grade, w: number) => {
      fm.tAcc.value = tex;
      fm.uMix.value = w;
      fm.uExposure.value = gg.exposure;
      fm.uLift.value = gg.lift;
      fm.uGain.value = gg.gain;
      fm.uSat.value = gg.sat;
      fm.uWarm.value = gg.warm;
      fm.uFlash.value = gg.flash;
      fm.uContrast.value = gg.contrast;
      fm.uGamma.value = gg.gamma ?? 1;
      const lt = gg.liftTint ?? [1, 1, 1];
      fm.uLiftTint.value.set(lt[0], lt[1], lt[2]);
      this.finalQuad.render(r);
    };
    if (g2 && k > 0) {
      if (k < 1) pass(this.accTarget.texture, g, 1 - k);
      pass(this.accTarget2.texture, g2, k);
    } else pass(this.accTarget.texture, g, 1);
  }

  /** push the post settings and FinalFx into the final pass */
  private applyFinalPost() {
    const fm = this.finalMat.uniforms;
    const S = this.post;
    const F = this.finalFx;
    if (S) {
      fm.uLut.value = S.lut;
      fm.uLutOn.value = S.lut ? 1 : 0;
      fm.uLutAmt.value = S.lutAmount;
      fm.uLutN.value = S.lut ? (S.lut.image as { width: number }).width : 32;
      fm.uVig.value = Math.min(1, S.vignette.strength + F.vig);
      fm.uVigPow.value = S.vignette.power;
      fm.uVigRound.value = S.vignette.round;
      fm.uVigTint.value.set(...S.vignette.tint);
      fm.uGrain.value = S.grain.strength;
      fm.uGrainSize.value = Math.max(1, S.grain.size * (this.W / 1080));
      fm.uCA.value = S.ca.strength + F.ca;
      fm.uToneHue.value = S.tone.hue;
      fm.uSatHold.value = S.tone.satHold;
      fm.uShoulder.value = S.tone.shoulder;
    } else {
      fm.uLutOn.value = 0;
      fm.uVig.value = F.vig;
      fm.uGrain.value = 0;
      fm.uCA.value = F.ca;
      fm.uToneHue.value = 0;
    }
    fm.uZoom.value = F.zoom;
    fm.uShift.value.set(F.shift[0], F.shift[1]);
    fm.uWhip.value = F.whip;
    fm.uWhipDir.value.set(F.whipDir[0], F.whipDir[1]);
    fm.uRoll.value = F.roll;
  }

  dispose() {
    this.renderer.dispose();
  }
}

// ================================================================================================ round 8: the post rig
/** Owns the extra render targets and materials of the rich stack. Built lazily by Core.setPost(); nothing here exists for old films. */
class PostRig {
  private q = new FullScreenQuad();
  private W: number;
  private H: number;
  private hw: number;
  private hh: number;
  private shared = { uNear: { value: 0.05 }, uFar: { value: 600 }, uTan: { value: new THREE.Vector2(1, 1) } };
  private c2: THREE.WebGLRenderTarget;
  private c3: THREE.WebGLRenderTarget;
  private aoA: THREE.WebGLRenderTarget;
  private aoB: THREE.WebGLRenderTarget;
  private dofH: THREE.WebGLRenderTarget;
  private dofG: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private streakA: THREE.WebGLRenderTarget;
  private streakB: THREE.WebGLRenderTarget;
  private raysT: THREE.WebGLRenderTarget;
  private mAO: THREE.ShaderMaterial;
  private mAOBlur: THREE.ShaderMaterial;
  private mCompose: THREE.ShaderMaterial;
  private mDofPre: THREE.ShaderMaterial;
  private mDofGather: THREE.ShaderMaterial;
  private mDofComp: THREE.ShaderMaterial;
  private mInk: THREE.ShaderMaterial;
  private mBPre: THREE.ShaderMaterial;
  private mBDown: THREE.ShaderMaterial;
  private mBUp: THREE.ShaderMaterial;
  private mStreak: THREE.ShaderMaterial;
  private mRays: THREE.ShaderMaterial;
  private mGlow: THREE.ShaderMaterial;
  private camPos = new THREE.Vector3();
  private camRot = new THREE.Matrix3();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(private core: Core) {
    this.W = core.W;
    this.H = core.H;
    this.hw = Math.max(2, this.W >> 1);
    this.hh = Math.max(2, this.H >> 1);
    const hf = (w: number, h: number) =>
      new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.c2 = hf(this.W, this.H);
    this.c3 = hf(this.W, this.H);
    this.aoA = hf(this.hw, this.hh);
    this.aoB = hf(this.hw, this.hh);
    this.dofH = hf(this.hw, this.hh);
    this.dofG = hf(this.hw, this.hh);
    for (let i = 0; i < 6; i++) this.mips.push(hf(Math.max(2, this.W >> (i + 1)), Math.max(2, this.H >> (i + 1))));
    this.streakA = hf(this.mips[1].width, this.mips[1].height);
    this.streakB = hf(this.mips[1].width, this.mips[1].height);
    this.raysT = hf(Math.max(2, this.W >> 2), Math.max(2, this.H >> 2));

    const tN = core.nTarget.texture;
    const tD = core.nTarget.depthTexture!;
    const sh = this.shared;
    const mk = (frag: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string | number> = {}, additive = false) =>
      new THREE.ShaderMaterial({
        uniforms,
        defines,
        vertexShader: quadVert2,
        fragmentShader: frag,
        depthTest: false,
        depthWrite: false,
        blending: additive ? THREE.CustomBlending : THREE.NoBlending,
        ...(additive ? { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation } : {}),
      });
    const v2 = (x = 1, y = 1) => new THREE.Vector2(x, y);
    const v3 = () => new THREE.Vector3();
    this.mAO = mk(AO_FRAG, { tNormal: { value: tN }, tDepth: { value: tD }, uR: { value: 0.8 }, uBias: { value: 0.05 }, uStr: { value: 1 }, ...sh }, { AO_N: 14 });
    this.mAOBlur = mk(AO_BLUR_FRAG, { tAO: { value: null }, tDepth: { value: tD }, uDir: { value: v2() }, ...sh });
    this.mCompose = mk(COMPOSE_FRAG, {
      tColor: { value: null }, tNormal: { value: tN }, tDepth: { value: tD }, tAO: { value: this.aoA.texture },
      uAO: { value: 0 }, uAOTint: { value: v3() },
      uRim: { value: 0 }, uRimPow: { value: 2 }, uRimCol: { value: v3() }, uSunV: { value: v3() }, uSunW: { value: v3() }, uSunCol: { value: v3() },
      uHazeD: { value: 0 }, uHazeH: { value: 0 }, uHazeK: { value: 0.1 }, uHazeN: { value: 0 }, uHazeNS: { value: 0.05 }, uHazeSun: { value: 0 }, uHazeHor: { value: 0 }, uHazeDrift: { value: 0 }, uHazeCol: { value: v3() }, uHazeOn: { value: 0 },
      uCamPos: { value: v3() }, uCamRot: { value: new THREE.Matrix3() }, uT: { value: 0 }, ...sh,
    });
    this.mDofPre = mk(DOF_PRE_FRAG, { tColor: { value: null }, tDepth: { value: tD }, uTexel: { value: v2(1 / this.W, 1 / this.H) }, ...sh });
    this.mDofGather = mk(DOF_GATHER_FRAG, { tHalf: { value: this.dofH.texture }, uTexelH: { value: v2(1 / this.hw, 1 / this.hh) }, uFocus: { value: 3 }, uAperture: { value: 1 }, uMaxR: { value: 10 }, uHL: { value: 1 }, uRing: { value: 0.5 }, ...sh }, { DOF_N: 40 });
    this.mDofComp = mk(DOF_COMP_FRAG, { tSharp: { value: null }, tBlur: { value: this.dofG.texture }, tDepth: { value: tD }, uFocus: { value: 3 }, uAperture: { value: 1 }, uMaxR: { value: 10 }, ...sh });
    this.mInk = mk(INK_FRAG, {
      tColor: { value: null }, tNormal: { value: tN }, tDepth: { value: tD }, uTexel: { value: v2(1 / this.W, 1 / this.H) }, uW: { value: 2 * core.scaleF },
      uInk: { value: new THREE.Color('#1a1220') }, uInkFar: { value: 60 }, uStrength: { value: 0.5 }, uFocus: { value: 3 }, uAperture: { value: 0 }, uMaxR: { value: 10 },
      uSil: { value: 1.8 }, uInt: { value: 0.9 }, uRef: { value: 8 }, uPow: { value: 0.4 }, uMinW: { value: 0.55 }, uMaxW: { value: 1.7 }, ...sh,
    });
    this.mBPre = mk(BLOOM_PRE_FRAG, { tSrc: { value: core.iTarget.texture }, uTexel: { value: v2(1 / this.W, 1 / this.H) }, uTh: { value: 1 }, uKnee: { value: 0.5 } });
    this.mBDown = mk(BLOOM_DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: v2() } });
    this.mBUp = mk(BLOOM_UP_FRAG, { tSrc: { value: null }, uTexel: { value: v2() }, uW: { value: 0.7 } }, {}, true);
    this.mStreak = mk(STREAK_FRAG, { tSrc: { value: null }, uStep: { value: v2() } });
    this.mRays = mk(RAYS_FRAG, {
      tSrc: { value: core.iTarget.texture }, tDepth: { value: tD }, uLight: { value: v2(0.5, 0.5) }, uDensity: { value: 0.9 }, uDecay: { value: 0.96 }, uTh: { value: 0.8 },
      uStripes: { value: 0 }, uFreq: { value: 22 }, uBurst: { value: 0 }, uSolid: { value: 0.3 }, uAsp: { value: this.W / this.H }, uT: { value: 0 }, ...sh,
    }, { RAY_N: 36 });
    this.mGlow = mk(GLOW_FRAG, {
      tBloom: { value: this.mips[0].texture }, tStreak: { value: this.streakB.texture }, tRays: { value: this.raysT.texture },
      uBloom: { value: 0 }, uBloomTint: { value: v3() }, uStreak: { value: 0 }, uStreakTint: { value: v3() }, uRays: { value: 0 }, uRaysCol: { value: v3() }, uUseStreak: { value: 0 }, uUseRays: { value: 0 },
    }, {}, true);
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    const r = this.core.renderer;
    r.setRenderTarget(target);
    this.q.material = mat;
    this.q.render(r);
  }

  frameUniforms(cam: THREE.PerspectiveCamera) {
    const e = cam.projectionMatrix.elements;
    this.shared.uNear.value = cam.near;
    this.shared.uFar.value = cam.far;
    this.shared.uTan.value.set(1 / e[0], 1 / e[5]);
    cam.updateMatrixWorld();
    this.camPos.setFromMatrixPosition(cam.matrixWorld);
    this.camRot.setFromMatrix4(cam.matrixWorld);
  }

  ao(S: PostSettings) {
    const m = this.mAO;
    if (m.defines.AO_N !== S.ao.samples) {
      m.defines.AO_N = S.ao.samples;
      m.needsUpdate = true;
    }
    m.uniforms.uR.value = S.ao.radius;
    m.uniforms.uBias.value = S.ao.bias;
    m.uniforms.uStr.value = 1;
    this.pass(m, this.aoA);
    const b = this.mAOBlur;
    b.uniforms.tAO.value = this.aoA.texture;
    b.uniforms.uDir.value.set(1 / this.hw, 0);
    this.pass(b, this.aoB);
    b.uniforms.tAO.value = this.aoB.texture;
    b.uniforms.uDir.value.set(0, 1 / this.hh);
    this.pass(b, this.aoA);
  }

  compose(src: THREE.Texture, S: PostSettings, useAO: boolean, useRim: boolean, useHaze: boolean, t: number): THREE.Texture {
    const u = this.mCompose.uniforms;
    const cam = this.core.camera;
    u.tColor.value = src;
    u.uAO.value = useAO ? S.ao.strength : 0;
    u.uAOTint.value.set(...S.ao.tint);
    u.uRim.value = useRim ? S.rim.strength : 0;
    u.uRimPow.value = S.rim.power;
    u.uRimCol.value.set(...S.rim.color);
    const sd = this.tmp.copy(S.sunDir).normalize();
    u.uSunW.value.copy(sd);
    u.uSunV.value.copy(this.tmp2.copy(sd).transformDirection(cam.matrixWorldInverse));
    u.uSunCol.value.set(...S.sunColor);
    u.uHazeOn.value = useHaze ? 1 : 0;
    u.uHazeD.value = S.haze.density;
    u.uHazeH.value = S.haze.height;
    u.uHazeK.value = Math.max(1e-3, S.haze.heightFalloff);
    u.uHazeN.value = S.haze.noise;
    u.uHazeNS.value = S.haze.noiseScale;
    u.uHazeSun.value = S.haze.sun;
    u.uHazeHor.value = S.haze.horizon;
    u.uHazeDrift.value = S.haze.drift;
    u.uHazeCol.value.set(...S.haze.color);
    u.uCamPos.value.copy(this.camPos);
    u.uCamRot.value.copy(this.camRot);
    u.uT.value = t;
    this.pass(this.mCompose, this.c2);
    return this.c2.texture;
  }

  dof(src: THREE.Texture, S: PostSettings, focus: number, ap: number): THREE.Texture {
    const px = this.core.W / 1080;
    const maxR = Math.max(1, (S.dof.maxBokeh * px) / 2); // half-res pixels
    this.mDofPre.uniforms.tColor.value = src;
    this.pass(this.mDofPre, this.dofH);
    const g = this.mDofGather;
    if (g.defines.DOF_N !== S.dof.samples) {
      g.defines.DOF_N = S.dof.samples;
      g.needsUpdate = true;
    }
    g.uniforms.uFocus.value = focus;
    g.uniforms.uAperture.value = ap;
    g.uniforms.uMaxR.value = maxR;
    g.uniforms.uHL.value = S.dof.highlight;
    g.uniforms.uRing.value = S.dof.ring;
    this.pass(g, this.dofG);
    const c = this.mDofComp;
    c.uniforms.tSharp.value = src;
    c.uniforms.uFocus.value = focus;
    c.uniforms.uAperture.value = ap;
    c.uniforms.uMaxR.value = maxR;
    this.pass(c, this.c3);
    return this.c3.texture;
  }

  ink(src: THREE.Texture, S: PostSettings, o: ViewOpts, focus: number, ap: number) {
    const u = this.mInk.uniforms;
    u.tColor.value = src;
    u.uStrength.value = o.ink;
    u.uInkFar.value = o.inkFar;
    u.uFocus.value = focus;
    u.uAperture.value = S.dof.on ? ap : 0;
    u.uSil.value = S.ink.silhouette;
    u.uInt.value = S.ink.interior;
    u.uRef.value = S.ink.depthRef;
    u.uPow.value = S.ink.depthPow;
    u.uMinW.value = S.ink.minW;
    u.uMaxW.value = S.ink.maxW;
    this.pass(this.mInk, this.core.iTarget);
  }

  /** bloom chain + streak + rays, added onto iTarget */
  glow(S: PostSettings, o: ViewOpts, t: number) {
    const core = this.core;
    const gu = this.mGlow.uniforms;
    const useBloom = S.bloom.on && o.bloom > 0.001;
    const cam = core.camera;
    // rays: light screen position
    let rayK = 0;
    const useRays = S.rays.on && S.rays.strength > 0;
    if (useRays) {
      const sd = this.tmp.copy(S.sunDir).normalize();
      const fw = this.tmp2.set(0, 0, -1).transformDirection(cam.matrixWorld);
      const facing = fw.dot(sd);
      const p = this.tmp.copy(this.camPos).addScaledVector(sd, 1000).project(cam);
      const off = Math.max(Math.abs(p.x), Math.abs(p.y));
      rayK = S.rays.strength * THREE.MathUtils.smoothstep(facing, -0.05, 0.25) * (1 - THREE.MathUtils.smoothstep(off, 1.4, 2.6));
      if (rayK > 0.002) {
        const m = this.mRays;
        if (m.defines.RAY_N !== S.rays.samples) {
          m.defines.RAY_N = S.rays.samples;
          m.needsUpdate = true;
        }
        const ru = m.uniforms;
        ru.tSrc.value = core.iTarget.texture;
        ru.uLight.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
        ru.uDensity.value = S.rays.density;
        ru.uDecay.value = S.rays.decay;
        ru.uTh.value = S.rays.threshold;
        ru.uStripes.value = S.rays.stripes;
        ru.uFreq.value = S.rays.stripeFreq;
        ru.uBurst.value = S.rays.burst;
        ru.uSolid.value = S.rays.solid;
        ru.uT.value = t;
        this.pass(m, this.raysT);
      } else rayK = 0;
    }
    if (useBloom) {
      const L = Math.max(2, Math.min(6, S.bloom.levels));
      const pre = this.mBPre.uniforms;
      pre.tSrc.value = core.iTarget.texture;
      pre.uTh.value = o.bloomThreshold;
      pre.uKnee.value = Math.max(0.05, S.bloom.knee * Math.max(o.bloomThreshold, 0.3));
      this.pass(this.mBPre, this.mips[0]);
      const d = this.mBDown.uniforms;
      for (let i = 1; i < L; i++) {
        d.tSrc.value = this.mips[i - 1].texture;
        d.uTexel.value.set(1 / this.mips[i - 1].width, 1 / this.mips[i - 1].height);
        this.pass(this.mBDown, this.mips[i]);
      }
      if (S.bloom.streak > 0) {
        const st = this.mStreak.uniforms;
        st.tSrc.value = this.mips[1].texture;
        st.uStep.value.set(3 / this.mips[1].width, 0);
        this.pass(this.mStreak, this.streakA);
        st.tSrc.value = this.streakA.texture;
        st.uStep.value.set(9 / this.mips[1].width, 0);
        this.pass(this.mStreak, this.streakB);
      }
      const up = this.mBUp.uniforms;
      up.uW.value = S.bloom.scatter;
      for (let i = L - 2; i >= 0; i--) {
        up.tSrc.value = this.mips[i + 1].texture;
        up.uTexel.value.set(1 / this.mips[i + 1].width, 1 / this.mips[i + 1].height);
        this.pass(this.mBUp, this.mips[i]);
      }
    }
    gu.uBloom.value = useBloom ? o.bloom : 0;
    gu.uBloomTint.value.set(...S.bloom.tint);
    gu.uStreak.value = useBloom ? S.bloom.streak : 0;
    gu.uStreakTint.value.set(...S.bloom.streakTint);
    gu.uUseStreak.value = useBloom && S.bloom.streak > 0 ? 1 : 0;
    gu.uRays.value = rayK;
    gu.uRaysCol.value.set(...S.rays.color);
    gu.uUseRays.value = rayK > 0 ? 1 : 0;
    if (useBloom || rayK > 0) this.pass(this.mGlow, core.iTarget);
  }
}
