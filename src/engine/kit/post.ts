// Post kit (round 8, agent "post"): settings, shaders and helpers for the rich look. core.ts hosts the passes;
// this file holds everything that is data or GLSL, so a film can also use the helpers on their own.
//
//   core.setPost(POST_PRESETS.rich)                 once, before the first view (builds the passes it needs)
//   core.view(scene, w, { ..., post: { rays: {...} } })   per view overrides (a shot's sun, haze, rays, dof)
//   installToonLighting() / installSoftShadows()    patch three's shader chunks BEFORE the first render
//   makeLUT(spec) / parseCube(text)                 colour grade lookup tables (display space)
//   makeSkyEnv(renderer, look)                      PMREM environment so gold/metal reflect the sky
//
// Every effect is a pure function of its uniforms and the film clock (uT), nothing is carried between frames.
import * as THREE from 'three';

type V3 = [number, number, number];

// ------------------------------------------------------------------------------------------------ settings
export interface PostSettings {
  /** screen-space ambient occlusion on the normal+depth buffers (own Alchemy-style AO, half resolution, bilateral blur) */
  ao: { on: boolean; strength: number; radius: number; bias: number; tint: V3; samples: number };
  /** screen-space rim light: edge glow on surfaces that face the (back) light. sunDir is world space, pointing TO the light */
  rim: { on: boolean; strength: number; power: number; color: V3 };
  /** height fog + distance haze + drifting fog banks + sun scatter, applied in the HDR colour before depth of field */
  haze: { on: boolean; color: V3; density: number; height: number; heightFalloff: number; noise: number; noiseScale: number; sun: number; horizon: number; drift: number };
  /** real bokeh depth of field: scatter-as-gather over a disc, near + far blur, bright highlights become discs */
  dof: { on: boolean; maxBokeh: number; highlight: number; samples: number; ring: number };
  /** ink line pass: thick silhouettes, thinner interior creases, width follows depth */
  ink: { silhouette: number; interior: number; depthRef: number; depthPow: number; minW: number; maxW: number };
  /** bloom: soft-knee threshold, 13-tap dual filter chain, anamorphic streak */
  bloom: { on: boolean; knee: number; scatter: number; tint: V3; streak: number; streakTint: V3; levels: number };
  /** screen-space god rays from the sun (or a window): radial blur of the bright mask, with painted angular stripes */
  rays: { on: boolean; strength: number; density: number; decay: number; threshold: number; color: V3; stripes: number; stripeFreq: number; burst: number; solid: number; samples: number };
  /** final pass */
  vignette: { strength: number; power: number; tint: V3; round: number };
  grain: { strength: number; size: number };
  ca: { strength: number };
  /** hue-preserving soft shoulder mixed with ACES: 0 = pure ACES (the old look), 1 = saturation-preserving filmic */
  tone: { hue: number; shoulder: number; satHold: number };
  /** colour lookup table in display space (null = none) */
  lut: THREE.Data3DTexture | null;
  lutAmount: number;
  /** the light everything leans on, in world space (direction TO the light) */
  sunDir: THREE.Vector3;
  sunColor: V3;
  /** environment reflections (PMREM texture from makeSkyEnv). null = leave scene.environment alone */
  env: THREE.Texture | null;
  envIntensity: number;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends THREE.Object3D | THREE.Texture | THREE.Vector3 | null ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type PostOptions = DeepPartial<PostSettings>;

export const POST_OFF: PostSettings = {
  ao: { on: false, strength: 0, radius: 0.6, bias: 0.04, tint: [0.45, 0.4, 0.62], samples: 14 },
  rim: { on: false, strength: 0, power: 2.4, color: [1.0, 0.8, 0.55] },
  haze: { on: false, color: [0.7, 0.6, 0.75], density: 0, height: 0, heightFalloff: 0.08, noise: 0, noiseScale: 0.05, sun: 0.5, horizon: 0.0, drift: 0.02 },
  dof: { on: false, maxBokeh: 26, highlight: 1.0, samples: 40, ring: 0.5 },
  ink: { silhouette: 2.4, interior: 1.3, depthRef: 8, depthPow: 0.4, minW: 0.55, maxW: 1.7 },
  bloom: { on: false, knee: 0.5, scatter: 0.7, tint: [1, 1, 1], streak: 0, streakTint: [0.8, 0.9, 1.0], levels: 5 },
  rays: { on: false, strength: 0, density: 0.9, decay: 0.965, threshold: 0.8, color: [1.0, 0.85, 0.6], stripes: 0, stripeFreq: 22, burst: 0, solid: 0.3, samples: 36 },
  vignette: { strength: 0, power: 2.2, tint: [0.05, 0.02, 0.1], round: 0.5 },
  grain: { strength: 0, size: 1.2 },
  ca: { strength: 0 },
  tone: { hue: 0, shoulder: 0.8, satHold: 0.5 },
  lut: null,
  lutAmount: 1,
  sunDir: new THREE.Vector3(0.4, 0.5, 0.75).normalize(),
  sunColor: [1.0, 0.82, 0.6],
  env: null,
  envIntensity: 1,
};

/** the look measured from the references (see HANDOFF.md): saturated, plum shadows, warm highlights, wide soft bokeh, rim + haze */
export const POST_RICH: PostOptions = {
  ao: { on: true, strength: 0.85, radius: 0.9, bias: 0.05, tint: [0.42, 0.34, 0.62], samples: 14 },
  rim: { on: true, strength: 0.55, power: 2.2, color: [1.0, 0.78, 0.55] },
  haze: { on: true, color: [0.62, 0.52, 0.78], density: 0.004, height: 0, heightFalloff: 0.05, noise: 0.5, noiseScale: 0.06, sun: 0.6, horizon: 0.2, drift: 0.015 },
  dof: { on: true, maxBokeh: 26, highlight: 1.2, samples: 40, ring: 0.5 },
  bloom: { on: true, knee: 0.6, scatter: 0.72, tint: [1.0, 0.92, 0.85], streak: 0.12, streakTint: [0.75, 0.85, 1.0], levels: 5 },
  rays: { on: true, strength: 0.22, density: 0.92, decay: 0.965, threshold: 1.3, color: [1.0, 0.82, 0.58], stripes: 0.5, stripeFreq: 24, burst: 0.0, solid: 0.25, samples: 36 },
  vignette: { strength: 0.42, power: 2.0, tint: [0.06, 0.02, 0.12], round: 0.6 },
  grain: { strength: 0.012, size: 1.3 },
  ca: { strength: 0.0016 },
  tone: { hue: 0.65, shoulder: 0.8, satHold: 0.55 },
};

/** cheaper: no haze noise, no streaks, fewer taps (for previews and the typical-cost budget) */
export const POST_LITE: PostOptions = {
  ...POST_RICH,
  ao: { ...(POST_RICH.ao as object), samples: 10 },
  dof: { on: true, maxBokeh: 22, highlight: 1.0, samples: 28, ring: 0.4 },
  rays: { on: true, strength: 0.4, samples: 24, stripes: 0.4 },
  bloom: { on: true, levels: 4, streak: 0 },
};

export const POST_PRESETS = { off: {} as PostOptions, lite: POST_LITE, rich: POST_RICH };

export function mergePost(base: PostSettings, over?: PostOptions | null): PostSettings {
  if (!over) return base;
  const out: any = { ...base };
  for (const k of Object.keys(over) as (keyof PostSettings)[]) {
    const v: any = (over as any)[k];
    if (v === undefined) continue;
    const bv: any = (base as any)[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof THREE.Object3D) && !(v as any).isTexture && !(v as any).isVector3 && bv && typeof bv === 'object' && !Array.isArray(bv) && !bv.isTexture && !bv.isVector3) {
      out[k] = { ...bv, ...v };
    } else out[k] = v;
  }
  return out as PostSettings;
}

// ------------------------------------------------------------------------------------------------ GLSL
export const quadVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const GLSL_COMMON = /* glsl */ `
uniform float uNear; uniform float uFar; uniform vec2 uTan;
float linZ(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
vec3 viewPos(vec2 uv, float z) { vec2 n = uv * 2.0 - 1.0; return vec3(n.x * uTan.x * z, n.y * uTan.y * z, -z); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 7.1) + 0.2 * vnoise(p * 4.1 + 3.3); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

// Alchemy-style SSAO (McGuire et al. 2011, "The Alchemy Screen-Space Ambient Obscurance Algorithm"), rewritten
export const AO_FRAG = /* glsl */ `
uniform sampler2D tNormal; uniform sampler2D tDepth;
uniform float uR; uniform float uBias; uniform float uStr;
varying vec2 vUv;
${GLSL_COMMON}
void main() {
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  float z = linZ(d);
  vec3 P = viewPos(vUv, z);
  vec3 n = normalize(texture2D(tNormal, vUv).xyz * 2.0 - 1.0 + vec3(1e-5));
  float ang = ign(gl_FragCoord.xy) * 6.2831853;
  vec2 rUv = vec2(uR / (2.0 * z * uTan.x), uR / (2.0 * z * uTan.y));
  rUv = min(rUv, vec2(0.12, 0.12));
  float occ = 0.0;
  for (int i = 0; i < AO_N; i++) {
    float fi = (float(i) + 0.5) / float(AO_N);
    float r = sqrt(fi);
    float a = ang + fi * 6.2831853 * 2.4;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * r * rUv;
    float zs = linZ(texture2D(tDepth, uv).x);
    vec3 Ps = viewPos(uv, zs);
    vec3 v = Ps - P;
    float vv = dot(v, v);
    float vn = dot(v, n) - uBias * z;
    float range = 1.0 - smoothstep(uR * 1.2, uR * 3.0, abs(zs - z));
    occ += max(vn, 0.0) / (vv + 0.02 * uR * uR) * range;
  }
  occ = occ * uR * 2.2 / float(AO_N);
  gl_FragColor = vec4(clamp(1.0 - occ * uStr, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

export const AO_BLUR_FRAG = /* glsl */ `
uniform sampler2D tAO; uniform sampler2D tDepth; uniform vec2 uDir;
varying vec2 vUv;
${GLSL_COMMON}
void main() {
  float z0 = linZ(texture2D(tDepth, vUv).x);
  float s = 0.0; float ws = 0.0;
  for (int k = -3; k <= 3; k++) {
    vec2 uv = vUv + uDir * float(k);
    float a = texture2D(tAO, uv).r;
    float z = linZ(texture2D(tDepth, uv).x);
    float w = exp(-float(k * k) * 0.16) * exp(-abs(z - z0) / (z0 * 0.04 + 0.03));
    s += a * w; ws += w;
  }
  gl_FragColor = vec4(s / max(ws, 1e-4), 0.0, 0.0, 1.0);
}`;

/** HDR colour -> AO multiply (tinted), screen-space rim, height fog + haze + sun scatter */
export const COMPOSE_FRAG = /* glsl */ `
uniform sampler2D tColor; uniform sampler2D tNormal; uniform sampler2D tDepth; uniform sampler2D tAO;
uniform float uAO; uniform vec3 uAOTint;
uniform float uRim; uniform float uRimPow; uniform vec3 uRimCol; uniform vec3 uSunV; uniform vec3 uSunW; uniform vec3 uSunCol;
uniform float uHazeD; uniform float uHazeH; uniform float uHazeK; uniform float uHazeN; uniform float uHazeNS; uniform float uHazeSun; uniform float uHazeHor; uniform float uHazeDrift; uniform vec3 uHazeCol; uniform float uHazeOn;
uniform vec3 uCamPos; uniform mat3 uCamRot; uniform float uT;
varying vec2 vUv;
${GLSL_COMMON}
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  float d = texture2D(tDepth, vUv).x;
  bool sky = d >= 0.99999;
  vec3 n = normalize(texture2D(tNormal, vUv).xyz * 2.0 - 1.0 + vec3(1e-5));
  float z = sky ? uFar : linZ(d);
  vec3 P = viewPos(vUv, z);
  float dist = length(P);
  vec3 dirV = P / max(dist, 1e-4);
  vec3 dirW = uCamRot * dirV;
  if (!sky) {
    float ao = texture2D(tAO, vUv).r;
    c *= mix(vec3(1.0), mix(uAOTint, vec3(1.0), ao), uAO);
    if (uRim > 0.0) {
      float fr = pow(1.0 - clamp(n.z, 0.0, 1.0), uRimPow);
      float side = smoothstep(-0.1, 0.55, dot(n, uSunV));
      float lum = clamp(luma(c) * 1.5, 0.0, 1.0);
      c += uRimCol * fr * side * uRim * (0.35 + 0.65 * lum);
    }
  }
  if (uHazeOn > 0.5) {
    float tau = 0.0;
    vec3 wp = uCamPos + dirW * min(dist, 140.0);
    float nz = mix(1.0, fbm(wp.xz * uHazeNS + vec2(uT * uHazeDrift, uT * uHazeDrift * 0.6) + wp.y * uHazeNS * 0.5) * 2.0, uHazeN);
    if (sky) {
      tau = uHazeHor * (1.0 - smoothstep(0.0, 0.4, dirW.y)) * 2.0;
    } else {
      float h0 = uCamPos.y - uHazeH; float h1 = h0 + dirW.y * dist;
      float k = uHazeK; float dh = k * (h1 - h0);
      float ex = abs(dh) > 1e-3 ? (exp(-k * h0) - exp(-k * h1)) / dh : exp(-k * h0);
      tau = uHazeD * dist * ex * nz;
    }
    float op = 1.0 - exp(-tau);
    float sunAmt = pow(max(dot(dirW, uSunW), 0.0), 5.0) * uHazeSun;
    vec3 hc = uHazeCol + uSunCol * sunAmt;
    c = mix(c, hc, clamp(op, 0.0, 0.92));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

export const DOF_PRE_FRAG = /* glsl */ `
uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uTexel;
varying vec2 vUv;
${GLSL_COMMON}
void main() {
  vec2 o = uTexel * 0.5;
  vec3 a = vec3(0.0); float zs = 0.0; float ws = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 q = vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0) * o;
    vec3 c = texture2D(tColor, vUv + q).rgb;
    float z = linZ(texture2D(tDepth, vUv + q).x);
    float w = 1.0 / (1.0 + luma(c));
    a += c * w; ws += w; zs += z;
  }
  gl_FragColor = vec4(a / ws, zs * 0.25);
}`;

export const DOF_GATHER_FRAG = /* glsl */ `
uniform sampler2D tHalf; uniform vec2 uTexelH; uniform float uFocus; uniform float uAperture; uniform float uMaxR; uniform float uHL; uniform float uRing;
varying vec2 vUv;
${GLSL_COMMON}
float cocH(float z) { return clamp(abs(1.0 / max(z, 0.05) - 1.0 / uFocus) * uAperture, 0.0, 1.0) * uMaxR; }
void main() {
  vec4 h0 = texture2D(tHalf, vUv);
  float z0 = h0.a; float c0 = cocH(z0);
  float R = uMaxR;
  float wc = 1.0 / max(c0 * c0, 0.7);
  vec3 aF = h0.rgb * wc; float wF = wc;
  vec3 aN = vec3(0.0); float wN = 0.0; float rN = 0.0;
  float rot = ign(gl_FragCoord.xy) * 6.2831853;
  for (int i = 0; i < DOF_N; i++) {
    float fi = (float(i) + 0.5) / float(DOF_N);
    float r = sqrt(fi) * R;
    float a = rot + float(i) * 2.399963;
    vec4 s = texture2D(tHalf, vUv + vec2(cos(a), sin(a)) * r * uTexelH);
    float ci = cocH(s.a);
    bool nearer = s.a < z0 * 0.985;
    float eff = nearer ? ci : min(ci, c0);
    float inc = clamp(eff - r + 1.0, 0.0, 1.0);
    if (inc <= 0.0) continue;
    float w = inc * (R * R / float(DOF_N)) / max(ci * ci, 0.7);
    float lm = luma(s.rgb);
    w *= 1.0 + uHL * clamp(lm - 1.0, 0.0, 6.0);
    w *= mix(1.0, 0.7 + 0.6 * clamp(r / max(ci, 1.0), 0.0, 1.0), uRing * step(2.0, ci));
    if (nearer && ci > c0 + 0.5) { aN += s.rgb * w; wN += w; rN += ci * w; }
    else { aF += s.rgb * w; wF += w; }
  }
  vec3 F = aF / max(wF, 1e-4);
  vec3 N = aN / max(wN, 1e-4);
  float cov = clamp(wN * 1.3, 0.0, 1.0);
  vec3 col = mix(F, N, cov);
  float nearR = wN > 1e-4 ? rN / wN : 0.0;
  gl_FragColor = vec4(col, cov * nearR);
}`;

export const DOF_COMP_FRAG = /* glsl */ `
uniform sampler2D tSharp; uniform sampler2D tBlur; uniform sampler2D tDepth; uniform float uFocus; uniform float uAperture; uniform float uMaxR;
varying vec2 vUv;
${GLSL_COMMON}
void main() {
  vec3 s = texture2D(tSharp, vUv).rgb;
  vec4 b = texture2D(tBlur, vUv);
  float z = linZ(texture2D(tDepth, vUv).x);
  float coc = clamp(abs(1.0 / max(z, 0.05) - 1.0 / uFocus) * uAperture, 0.0, 1.0) * uMaxR;
  // the blur layer is half resolution: below ~1.5 half-res px of blur it is only a 2x2-block copy of the sharp image (it stair-steps thin
  // bright edges and makes a comb along them), so fade it in only once the blur is wide enough to hide the blocks
  float amt = max(smoothstep(1.5, 4.0, coc), smoothstep(1.5, 4.0, b.a));
  gl_FragColor = vec4(mix(s, b.rgb, amt), 1.0);
}`;

/** Ink: silhouettes on depth jumps (wide), creases on normal jumps (narrow), width follows distance, fades with blur and fog */
export const INK_FRAG = /* glsl */ `
uniform sampler2D tColor; uniform sampler2D tNormal; uniform sampler2D tDepth;
uniform vec2 uTexel; uniform float uW; uniform vec3 uInk; uniform float uInkFar; uniform float uStrength;
uniform float uFocus; uniform float uAperture; uniform float uMaxR;
uniform float uSil; uniform float uInt; uniform float uRef; uniform float uPow; uniform float uMinW; uniform float uMaxW;
varying vec2 vUv;
${GLSL_COMMON}
float D(vec2 o) { return linZ(texture2D(tDepth, vUv + o).x); }
vec3 N(vec2 o) { return normalize(texture2D(tNormal, vUv + o).xyz * 2.0 - 1.0 + vec3(1e-5)); }
void main() {
  vec4 col = texture2D(tColor, vUv);
  if (uStrength <= 0.001) { gl_FragColor = col; return; }
  float d0 = D(vec2(0.0));
  float dd = texture2D(tDepth, vUv).x >= 0.99999 ? uFar : d0;
  float wk = clamp(pow(uRef / max(dd, 0.3), uPow), uMinW, uMaxW);
  // silhouettes: depth relative to the nearer neighbour, 8 taps at a wide radius so the line is bold
  float ws = uW * wk * uSil;
  float wi = uW * wk * uInt;
  float sil = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    vec2 o = vec2(cos(a), sin(a)) * uTexel * ws;
    float di = D(o);
    // the pixel is on the line if a neighbour is much nearer than it (so the line lives on the far side, not through the hero)
    float step_ = (d0 - di) / max(min(d0, di), 0.05);
    sil = max(sil, step_);
  }
  float depthEdge = smoothstep(0.035, 0.09, sil);
  vec3 n0 = N(vec2(0.0));
  vec2 dx = vec2(uTexel.x * wi, 0.0); vec2 dy = vec2(0.0, uTexel.y * wi);
  float ne = max(max(1.0 - dot(n0, N(dx)), 1.0 - dot(n0, N(-dx))), max(1.0 - dot(n0, N(dy)), 1.0 - dot(n0, N(-dy))));
  float normalEdge = smoothstep(0.32, 0.6, ne) * (1.0 - depthEdge * 0.0);
  float e = max(depthEdge, normalEdge * 0.9);
  e *= 1.0 - smoothstep(uInkFar * 0.3, uInkFar, d0) * 0.85;
  float coc = clamp(abs(1.0 / max(d0, 0.05) - 1.0 / uFocus) * uAperture, 0.0, 1.0);
  e *= 1.0 - smoothstep(0.12, 0.45, coc);
  e *= 1.0 - smoothstep(0.03, 0.35, 1.0 - texture2D(tNormal, vUv).a);
  col.rgb = mix(col.rgb, uInk * min(col.rgb * 0.6 + 0.4, vec3(1.0)), clamp(e * uStrength, 0.0, 1.0));
  gl_FragColor = col;
}`;

// ---- bloom (dual filter, after Jimenez 2014 "Next Generation Post Processing in Call of Duty: Advanced Warfare", soft knee after Unity/Kino)
export const BLOOM_PRE_FRAG = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uTh; uniform float uKnee;
varying vec2 vUv;
vec3 pre(vec3 c) {
  float br = max(max(c.r, c.g), c.b);
  float rq = clamp(br - uTh + uKnee, 0.0, 2.0 * uKnee);
  rq = rq * rq / (4.0 * uKnee + 1e-4);
  float w = max(rq, br - uTh) / max(br, 1e-4);
  return c * w;
}
void main() {
  vec2 o = uTexel * 0.5;
  vec3 a = pre(texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb) + pre(texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb)
         + pre(texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb) + pre(texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb);
  a *= 0.25;
  a = min(a, vec3(24.0)); // fireflies
  gl_FragColor = vec4(a, 1.0);
}`;
export const BLOOM_DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 a = texture2D(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb, b = texture2D(tSrc, vUv + t * vec2(0.0, -2.0)).rgb, c = texture2D(tSrc, vUv + t * vec2(2.0, -2.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + t * vec2(-2.0, 0.0)).rgb, e = texture2D(tSrc, vUv).rgb, f = texture2D(tSrc, vUv + t * vec2(2.0, 0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + t * vec2(-2.0, 2.0)).rgb, h = texture2D(tSrc, vUv + t * vec2(0.0, 2.0)).rgb, i = texture2D(tSrc, vUv + t * vec2(2.0, 2.0)).rgb;
  vec3 j = texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb, k = texture2D(tSrc, vUv + t * vec2(1.0, -1.0)).rgb;
  vec3 l = texture2D(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb, m = texture2D(tSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  vec3 r = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(r, 1.0);
}`;
export const BLOOM_UP_FRAG = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uW; varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 r = texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + t * vec2(1.0, -1.0)).rgb
         + texture2D(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  r += 2.0 * (texture2D(tSrc, vUv + t * vec2(0.0, -1.0)).rgb + texture2D(tSrc, vUv + t * vec2(-1.0, 0.0)).rgb + texture2D(tSrc, vUv + t * vec2(1.0, 0.0)).rgb + texture2D(tSrc, vUv + t * vec2(0.0, 1.0)).rgb);
  r += 4.0 * texture2D(tSrc, vUv).rgb;
  gl_FragColor = vec4(r * (1.0 / 16.0) * uW, 1.0);
}`;
export const STREAK_FRAG = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uStep; varying vec2 vUv;
void main() {
  vec3 a = vec3(0.0); float ws = 0.0;
  for (int k = -7; k <= 7; k++) {
    float w = exp(-float(k * k) * 0.045);
    a += texture2D(tSrc, vUv + uStep * float(k)).rgb * w; ws += w;
  }
  gl_FragColor = vec4(a / ws, 1.0);
}`;

/** God rays: radial march toward the light's screen position over the bright mask (GPU Gems 3 ch.13, Mitchell 2007), plus painted fan stripes */
export const RAYS_FRAG = /* glsl */ `
uniform sampler2D tSrc; uniform sampler2D tDepth; uniform vec2 uLight; uniform float uDensity; uniform float uDecay; uniform float uTh;
uniform float uStripes; uniform float uFreq; uniform float uBurst; uniform float uSolid; uniform float uAsp; uniform float uT;
varying vec2 vUv;
${GLSL_COMMON}
float mask(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec3 c = texture2D(tSrc, uv).rgb;
  float b = smoothstep(uTh, uTh + 0.9, max(max(c.r, c.g), c.b));
  return b * (d >= 0.99999 ? 1.0 : uSolid);
}
void main() {
  vec2 delta = (uLight - vUv) * uDensity / float(RAY_N);
  vec2 uv = vUv + delta * ign(gl_FragCoord.xy);
  float acc = 0.0; float w = 1.0;
  vec3 col = vec3(0.0);
  for (int i = 0; i < RAY_N; i++) {
    uv += delta;
    float m = mask(uv);
    col += texture2D(tSrc, uv).rgb * m * w;
    acc += m * w;
    w *= uDecay;
  }
  col /= float(RAY_N);
  vec2 q = (vUv - uLight) * vec2(uAsp, 1.0);
  float ang = atan(q.y, q.x);
  float st = vnoise(vec2(ang * uFreq / 6.2831853 * 3.0, floor(uT * 6.0) * 0.0 + 3.0));
  st = st * 0.6 + 0.4 * vnoise(vec2(ang * uFreq / 6.2831853 * 7.3 + 11.0, 5.0));
  col *= mix(1.0, 0.25 + 1.6 * st, uStripes);
  // painted burst: wedge rays out of the light over the sky itself, brightest near the light
  float r = length(q);
  float bw = pow(clamp(st * 1.5 - 0.25, 0.0, 1.0), 1.6) * exp(-r * 1.8);
  float sky = texture2D(tDepth, vUv).x >= 0.99999 ? 1.0 : 0.3;
  col += vec3(bw * uBurst * sky);
  gl_FragColor = vec4(col, 1.0);
}`;

export const GLOW_FRAG = /* glsl */ `
uniform sampler2D tBloom; uniform sampler2D tStreak; uniform sampler2D tRays;
uniform float uBloom; uniform vec3 uBloomTint; uniform float uStreak; uniform vec3 uStreakTint; uniform float uRays; uniform vec3 uRaysCol; uniform float uUseStreak; uniform float uUseRays;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tBloom, vUv).rgb * uBloom * uBloomTint;
  if (uUseStreak > 0.5) c += texture2D(tStreak, vUv).rgb * uStreak * uStreakTint;
  if (uUseRays > 0.5) c += texture2D(tRays, vUv).rgb * uRays * uRaysCol;
  gl_FragColor = vec4(c, 1.0);
}`;

// ------------------------------------------------------------------------------------------------ LUT
export interface LutSpec {
  size?: number;
  /** S-curve contrast around pivot (1 = none) */
  contrast?: number;
  pivot?: number;
  /** lift / gamma / gain per channel, display space */
  lift?: V3;
  gamma?: number;
  gain?: V3;
  /** split toning: colours that shadows / highlights lean to, and how much */
  shadow?: V3;
  highlight?: V3;
  shadowAmt?: number;
  highlightAmt?: number;
  /** saturation 1 = none; vibrance boosts the least saturated colours more; midSat adds saturation in the mid-tones only */
  sat?: number;
  vibrance?: number;
  midSat?: number;
  /** blend of black toward this colour (a plum floor) */
  blackFloor?: V3;
  floorAmt?: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Generate a 3D LUT (RGB cube, display-referred) from a grading description. */
export function makeLUT(spec: LutSpec = {}): THREE.Data3DTexture {
  const N = spec.size ?? 32;
  const s: Required<LutSpec> = {
    size: N,
    contrast: 1,
    pivot: 0.5,
    lift: [0, 0, 0],
    gamma: 1,
    gain: [1, 1, 1],
    shadow: [0.5, 0.45, 0.8],
    highlight: [1.0, 0.9, 0.7],
    shadowAmt: 0,
    highlightAmt: 0,
    sat: 1,
    vibrance: 0,
    midSat: 0,
    blackFloor: [0.1, 0.05, 0.16],
    floorAmt: 0,
    ...spec,
  } as Required<LutSpec>;
  const data = new Uint8Array(N * N * N * 4);
  const lum3 = (c: V3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const lumS = lum3(s.shadow);
  const lumH = lum3(s.highlight);
  const curve = (x: number) => {
    // smooth S curve about the pivot (keeps 0 and 1)
    const p = s.pivot;
    if (s.contrast === 1) return x;
    const k = s.contrast;
    const t = x < p ? x / p : (x - p) / (1 - p);
    const f = x < p ? p * Math.pow(t, k) : 1 - (1 - p) * Math.pow(1 - t, k);
    return f;
  };
  for (let b = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++) {
        let c: V3 = [r / (N - 1), g / (N - 1), b / (N - 1)];
        c = c.map((v, i) => Math.pow(clamp01(clamp01(v) * s.gain[i] + s.lift[i] * (1 - v)), 1 / s.gamma)) as V3;
        c = c.map(curve) as V3;
        let l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        // split toning
        const sh = (1 - sstep(0.0, 0.55, l)) * s.shadowAmt;
        const hi = sstep(0.45, 1.0, l) * s.highlightAmt;
        c = c.map((v, i) => {
          // soft-light style lean (multiplicative-ish, keeps luminance roughly)
          // tints are normalised to equal luminance, so split toning shifts hue without changing brightness
          const toS = s.shadow[i] / lumS;
          const toH = s.highlight[i] / lumH;
          return v * (1 + (toS - 1) * sh) * (1 + (toH - 1) * hi);
        }) as V3;
        // black floor: shadows never hit pure black, they sit on the floor colour
        if (s.floorAmt > 0) {
          const f = (1 - sstep(0, 0.22, l)) * s.floorAmt;
          c = c.map((v, i) => v + (s.blackFloor[i] - v) * f * 0.5 * (1 - v)) as V3;
        }
        l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        const mx = Math.max(c[0], c[1], c[2]);
        const mn = Math.min(c[0], c[1], c[2]);
        const cs = mx > 1e-5 ? (mx - mn) / mx : 0;
        let sat = s.sat + s.vibrance * (1 - cs) + s.midSat * Math.exp(-Math.pow((l - 0.5) / 0.28, 2));
        c = c.map((v) => l + (v - l) * sat) as V3;
        const o = ((b * N + g) * N + r) * 4;
        data[o] = Math.round(clamp01(c[0]) * 255);
        data[o + 1] = Math.round(clamp01(c[1]) * 255);
        data[o + 2] = Math.round(clamp01(c[2]) * 255);
        data[o + 3] = 255;
      }
  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/** Warm/cool presets measured against the references (see HANDOFF.md) */
export const LUT_PRESETS: Record<string, LutSpec> = {
  /** golden hour: plum shadows, honey highlights */
  warm: { contrast: 1.18, shadow: [0.62, 0.45, 0.85], highlight: [1.0, 0.88, 0.64], shadowAmt: 0.55, highlightAmt: 0.5, sat: 1.12, vibrance: 0.25, midSat: 0.1, floorAmt: 0.7, blackFloor: [0.12, 0.05, 0.17] },
  /** moonlit / interiors at night: deep blue shadows, cyan-ish highlights */
  cool: { contrast: 1.15, shadow: [0.5, 0.55, 0.95], highlight: [0.82, 0.95, 1.0], shadowAmt: 0.6, highlightAmt: 0.35, sat: 1.1, vibrance: 0.2, midSat: 0.1, floorAmt: 0.7, blackFloor: [0.04, 0.06, 0.2] },
  /** split: warm light, cool shadow (the channel's default) */
  split: { contrast: 1.25, gamma: 0.82, shadow: [0.55, 0.5, 0.95], highlight: [1.0, 0.92, 0.78], shadowAmt: 0.6, highlightAmt: 0.3, sat: 1.12, vibrance: 0.3, midSat: 0.12, floorAmt: 0.35, blackFloor: [0.08, 0.04, 0.14] },
  neutral: { contrast: 1.1, sat: 1.05, vibrance: 0.15 },
};

/** Parse an Adobe/Resolve .cube 3D LUT (any size) into a texture, so a colourist's LUT can drop in. */
export function parseCube(text: string): THREE.Data3DTexture {
  let N = 0;
  const vals: number[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t[0] === '#') continue;
    if (t.startsWith('LUT_3D_SIZE')) N = parseInt(t.split(/\s+/)[1], 10);
    else if (/^[-\d.]/.test(t)) vals.push(...t.split(/\s+/).map(Number));
  }
  if (!N || vals.length !== N * N * N * 3) throw new Error('parseCube: bad LUT');
  const data = new Uint8Array(N * N * N * 4);
  for (let i = 0; i < N * N * N; i++) {
    data[i * 4] = Math.round(clamp01(vals[i * 3]) * 255);
    data[i * 4 + 1] = Math.round(clamp01(vals[i * 3 + 1]) * 255);
    data[i * 4 + 2] = Math.round(clamp01(vals[i * 3 + 2]) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------------------------------------ lighting patches
let toonInstalled = false;
export interface ToonOpts {
  /** 0 = plain Lambert, 1 = fully banded. 0.55 keeps painted gradients inside the bands */
  amount?: number;
  /** soft terminator width (N.L units) */
  soft?: number;
  /** where the second (lit) band starts */
  band2?: number;
  /** how much light wraps past the terminator (half-Lambert-ish), warms the shadow edge */
  wrap?: number;
}

/** Patch three's Lambert/Phong/Standard direct-light term with a soft two-band ramp (a hand-painted terminator).
 *  Must run before the first material compiles (call it in your Film constructor, before the first render). Idempotent. */
export function installToonLighting(o: ToonOpts = {}) {
  if (toonInstalled) return;
  toonInstalled = true;
  const amount = (o.amount ?? 0.55).toFixed(3);
  const soft = (o.soft ?? 0.16).toFixed(3);
  const band2 = (o.band2 ?? 0.42).toFixed(3);
  const wrap = (o.wrap ?? 0.12).toFixed(3);
  const fn = /* glsl */ `
float toonRamp( float x ) {
	float lam = clamp( x, 0.0, 1.0 );
	float xw = ( x + ${wrap} ) / ( 1.0 + ${wrap} );
	float b1 = smoothstep( -${soft}, ${soft}, xw - 0.02 );
	float b2 = smoothstep( ${band2} - ${soft}, ${band2} + ${soft}, xw );
	float stepped = 0.55 * b1 + 0.45 * b2;
	return mix( lam, stepped, ${amount} );
}
`;
  const chunks = ['lights_physical_pars_fragment', 'lights_lambert_pars_fragment', 'lights_phong_pars_fragment'] as const;
  for (const name of chunks) {
    const src = (THREE.ShaderChunk as Record<string, string>)[name];
    if (!src) continue;
    const re = /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);/;
    if (!re.test(src)) continue;
    (THREE.ShaderChunk as Record<string, string>)[name] = fn + src.replace(re, 'float dotNL = toonRamp( dot( geometryNormal, directLight.direction ) );');
  }
}

let softInstalled = 0;
/** Replace the 5-tap PCF kernel by n taps (Vogel disc, per-pixel rotated) and use light.shadow.radius (texels) for real soft shadows.
 *  Must run before the first material compiles. */
export function installSoftShadows(taps = 12) {
  if (softInstalled) return;
  softInstalled = taps;
  const name = 'shadowmap_pars_fragment';
  const src = (THREE.ShaderChunk as Record<string, string>)[name];
  const re = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/;
  if (!re.test(src)) {
    console.warn('installSoftShadows: kernel not found, shadows unchanged');
    return;
  }
  (THREE.ShaderChunk as Record<string, string>)[name] = src.replace(
    re,
    `shadow = 0.0;
				for ( int si = 0; si < ${taps}; si ++ ) {
					shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( si, ${taps}, phi ) * radius, shadowCoord.z ) );
				}
				shadow /= float( ${taps} );`,
  );
}

/** Soft shadows for one light: radius in shadow-map texels (2 = crisp-soft, 6 = painterly) */
export function softShadow(light: THREE.DirectionalLight | THREE.SpotLight, radius = 3, mapSize = 2048) {
  light.castShadow = true;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.radius = radius;
}

// ------------------------------------------------------------------------------------------------ environment
export interface SkyEnvLook {
  top: string;
  hor: string;
  bot: string;
  /** direction to the sun (world), optional sun disc */
  sunDir?: THREE.Vector3;
  sunCol?: string;
  sunSize?: number;
  sunPower?: number;
}

/** Build a PMREM environment (for reflections on gold, brass, glass, water) from a simple sky description.
 *  Cheap (one 256 px cube capture); call once per look and cache the result. */
export function makeSkyEnv(renderer: THREE.WebGLRenderer, look: SkyEnvLook): THREE.Texture {
  const scene = new THREE.Scene();
  const sun = (look.sunDir ?? new THREE.Vector3(0.3, 0.6, 0.7)).clone().normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(look.top) },
      uHor: { value: new THREE.Color(look.hor) },
      uBot: { value: new THREE.Color(look.bot) },
      uSun: { value: sun },
      uSunCol: { value: new THREE.Color(look.sunCol ?? '#fff1d0') },
      uSunSize: { value: look.sunSize ?? 0.0 },
      uSunPow: { value: look.sunPower ?? 6 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uBot; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uSunSize; uniform float uSunPow; varying vec3 vDir;
      void main(){
        float y = vDir.y;
        vec3 c = y > 0.0 ? mix(uHor, uTop, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(uHor, uBot, pow(clamp(-y, 0.0, 1.0), 0.6));
        float s = max(dot(normalize(vDir), uSun), 0.0);
        c += uSunCol * (pow(s, 64.0) * 4.0 * uSunSize + pow(s, uSunPow) * 0.6);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.0, 0.1, 200);
  pm.dispose();
  mat.dispose();
  return rt.texture;
}

/** The three lights of a look (key + rim + hemisphere fill) with sensible painterly defaults; returns them so the film can drive them per shot. */
export function addRig(
  scene: THREE.Scene,
  o: { key: string; rim: string; sky: string; ground: string; keyDir: THREE.Vector3; keyI?: number; rimI?: number; fillI?: number; shadowRadius?: number },
) {
  const key = new THREE.DirectionalLight(o.key, o.keyI ?? 2.6);
  key.position.copy(o.keyDir.clone().multiplyScalar(60));
  softShadow(key, o.shadowRadius ?? 3, 2048);
  const rim = new THREE.DirectionalLight(o.rim, o.rimI ?? 1.4);
  rim.position.copy(o.keyDir.clone().multiplyScalar(-40).add(new THREE.Vector3(0, 25, 0)));
  const hemi = new THREE.HemisphereLight(o.sky, o.ground, o.fillI ?? 0.9);
  scene.add(key, key.target, rim, hemi);
  return { key, rim, hemi };
}
