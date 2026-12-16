// Material factories for the Core (round 8, "materials"): textures.ts's painted maps + a painterly shading option.
//
//   import { materials as M, metricUVs, updateMaterials } from '../../engine/kit/materials';
//   const wall = new THREE.Mesh(geo, M.stone({ seed: 4 }));  metricUVs(geo);       // UVs in metres: texture at true scale
//   const floor = new THREE.Mesh(g2, M.checker({ base: '#f1efe8', accent: '#1c2640' }));
//   const sea = M.water();  ...  each frame: updateMaterials(scene, t)               // water scroll etc: a pure function of t
//
// Every factory returns a MeshStandardMaterial / MeshPhysicalMaterial, so Core, shadows and the ink pass work unchanged.
// Maps used: map, normalMap, aoMap + roughnessMap + metalnessMap (ONE `orm` texture), anisotropyMap (brass/gold), emissiveMap (ice).
// PAINTERLY SHADING (default on, `painterly: false` for plain PBR): the direct-light diffuse term is replaced by a soft toon ramp
// (a widened, softened terminator, a little wrap light) with a painterly colour in the penumbra, so shadow edges read like the
// reference's hand-painted shading while the texture detail survives (no flat facets: normals stay smooth, the normal map carries
// the relief). Specular, environment light, shadows and everything else are untouched.
import * as THREE from 'three';
import { canvasesOf, makeTexture, metricUVs, TexKind, TexOpts, TexSet } from './textures';

export { metricUVs, makeTexture, canvasesOf, disposeTextures } from './textures';
export type { TexKind, TexOpts, TexSet } from './textures';

// ---------------------------------------------------------------------------------------------------------------- painterly
export interface Painterly {
  /** 0 = plain Lambert, 1 = fully toon ramp (default 0.55) */
  toon: number;
  /** half-width of the terminator, in N.L units (default 0.2: soft, painted) */
  soft: number;
  /** wrap light: how far light creeps past the terminator, 0..0.5 (default 0.18) */
  wrap: number;
  /** colour of the penumbra band (multiplied by the light): painterly plum/blue/warm shadow colour */
  shadow: THREE.ColorRepresentation;
  /** strength of the penumbra colour (default 0.45) */
  band: number;
  /** a soft rim added where the surface turns away from the camera, 0 = off (default 0) */
  rim: number;
  rimColor: THREE.ColorRepresentation;
  rimPow: number;
}
export const PAINTERLY: Painterly = { toon: 0.55, soft: 0.2, wrap: 0.18, shadow: '#7a4a78', band: 0.45, rim: 0, rimColor: '#ffd9a8', rimPow: 3 };

type Patch = (sh: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) => void;
/** chain an onBeforeCompile patch onto a material (several features each add theirs) */
function patch(m: THREE.Material, key: string, fn: Patch) {
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    fn(sh as never);
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|' + key;
}

const RAMP_GLSL = /* glsl */ `
uniform float uPaintToon; uniform float uPaintSoft; uniform float uPaintWrap; uniform vec3 uPaintShadow;
float painterRamp(float d){
  float lam = clamp((d + uPaintWrap) / (1.0 + uPaintWrap), 0.0, 1.0);
  float toon = smoothstep(0.12 - uPaintSoft, 0.12 + uPaintSoft, lam);
  return mix(lam, toon * (0.62 + 0.38 * lam), uPaintToon);
}
float painterBand(float d){ return smoothstep(-0.5, 0.05, d) * (1.0 - smoothstep(0.05, 0.42, d)); }
`;
let rampChunk: string | null = null;
function painterlyChunk() {
  if (rampChunk) return rampChunk;
  let c = THREE.ShaderChunk.lights_physical_pars_fragment;
  const a = /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s*vec3 irradiance = dotNL \* directLight\.color;/;
  const b = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
  if (!a.test(c) || !c.includes(b)) {
    console.warn('materials.ts: three changed lights_physical_pars_fragment; painterly shading disabled');
    return (rampChunk = c);
  }
  c = c.replace(a, 'float dotRaw = dot( geometryNormal, directLight.direction ); float dotNL = saturate( dotRaw ); vec3 irradiance = dotNL * directLight.color; float paintK = painterRamp( dotRaw ); float paintB = painterBand( dotRaw );');
  c = c.replace(b, 'reflectedLight.directDiffuse += directLight.color * ( paintK + uPaintShadow * paintB ) * diffuseBRDF * ( 1.0 - F );');
  return (rampChunk = RAMP_GLSL + c);
}

/** Give a MeshStandard/Physical material the painterly diffuse ramp. Tweak later through m.userData.painterly (uniform values). */
export function applyPainterly(m: THREE.MeshStandardMaterial, p: Partial<Painterly> = {}) {
  const q = { ...PAINTERLY, ...p };
  const u = {
    uPaintToon: { value: q.toon }, uPaintSoft: { value: q.soft }, uPaintWrap: { value: q.wrap },
    uPaintShadow: { value: new THREE.Color(q.shadow).multiplyScalar(q.band) },
    uRim: { value: q.rim }, uRimCol: { value: new THREE.Color(q.rimColor) }, uRimPow: { value: q.rimPow },
  };
  m.userData.painterly = u;
  patch(m, 'painterly1', (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', painterlyChunk())
      .replace('#include <common>', '#include <common>\nuniform float uRim; uniform vec3 uRimCol; uniform float uRimPow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if (uRim > 0.0) totalEmissiveRadiance += uRimCol * uRim * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), uRimPow);');
  });
  return m;
}

// ---------------------------------------------------------------------------------------------------------------- options
export interface MatOpts extends TexOpts {
  /** multiply the colour map (a CSS colour) */
  tint?: THREE.ColorRepresentation;
  /** multiply roughness (default 1) */
  rough?: number;
  /** texture scale: 2 = the pattern twice as big (default 1) */
  scale?: number;
  /** rotate the texture, radians (planks the other way: Math.PI / 2) */
  rotate?: number;
  /** normal map strength multiplier (default 1) */
  bump?: number;
  /** ambient occlusion map strength, 0..1 (default 0.8) */
  ao?: number;
  /** environment reflection strength (default per kind) */
  env?: number;
  /** clear coat 0..1 (default per kind; 0 = MeshStandardMaterial) */
  clearcoat?: number;
  /** painterly diffuse ramp: false = plain PBR, object = tweak (default on) */
  painterly?: boolean | Partial<Painterly>;
  side?: THREE.Side;
  opacity?: number;
  /** ice only: how much of the glow map shows as emissive (default 0.45) */
  glow?: number;
}

interface KindDefaults { env: number; clearcoat: number; ccRough: number; painterly: boolean }
const KD: Partial<Record<TexKind, Partial<KindDefaults>>> = {
  polishedWood: { env: 0.9, clearcoat: 0.55, ccRough: 0.12 }, teak: { env: 0.7, clearcoat: 0.3, ccRough: 0.2 }, marble: { env: 1, clearcoat: 0.5, ccRough: 0.08 },
  tile: { env: 0.8, clearcoat: 0.3, ccRough: 0.12 }, checker: { env: 0.8, clearcoat: 0.3, ccRough: 0.12 }, leather: { env: 0.7, clearcoat: 0.2, ccRough: 0.35 },
  metalPlate: { env: 1.1 }, brass: { env: 1.2 }, gold: { env: 1.25 }, rust: { env: 0.6 }, ice: { env: 1.1, clearcoat: 0.4, ccRough: 0.05 }, hull: { env: 0.6 },
  plaster: { env: 0.25 }, brick: { env: 0.25 }, stone: { env: 0.3 }, cinder: { env: 0.25 }, concrete: { env: 0.25 }, snow: { env: 0.4 }, fabric: { env: 0.3 }, carpet: { env: 0.2 }, rug: { env: 0.2 },
  paper: { env: 0.2 }, chart: { env: 0.2 }, planks: { env: 0.35 }, deck: { env: 0.3 }, ceiling: { env: 0.25 },
};

const texClones = new Map<string, THREE.CanvasTexture>();
/** the texture set with its own uv scale/rotation (clones share the painted image: one GPU upload) */
function placed(t: THREE.CanvasTexture, key: string, scale: number, rot: number, tiles: boolean) {
  if (!tiles || (scale === 1 && rot === 0)) return t;
  const k = `${t.uuid}|${scale}|${rot}|${key}`;
  let c = texClones.get(k);
  if (!c) {
    c = t.clone();
    c.repeat.set(t.repeat.x / scale, t.repeat.y / scale);
    c.rotation = rot;
    c.center.set(0.5, 0.5);
    texClones.set(k, c);
  }
  return c;
}

/** The generic factory: a material from a painted texture kind. */
export function paintMaterial(kind: TexKind, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const tex = makeTexture(kind, o);
  const d = KD[kind] ?? {};
  const sc = o.scale ?? 1, rot = o.rotate ?? 0;
  const P = (t: THREE.CanvasTexture, k: string) => placed(t, k, sc, rot, tex.tiles);
  const cc = o.clearcoat ?? d.clearcoat ?? 0;
  const params: THREE.MeshPhysicalMaterialParameters = {
    map: P(tex.map, 'm'), normalMap: P(tex.normalMap, 'n'), aoMap: P(tex.orm, 'o'), roughnessMap: P(tex.orm, 'o'),
    roughness: o.rough ?? 1, metalness: tex.metal ? 1 : 0, aoMapIntensity: o.ao ?? 0.8, envMapIntensity: o.env ?? d.env ?? 0.5,
    color: o.tint ?? '#ffffff', side: o.side ?? THREE.FrontSide,
  };
  if (tex.metal) params.metalnessMap = P(tex.orm, 'o');
  const b = o.bump ?? 1;
  const anis = kind === 'brass' || kind === 'gold';
  let m: THREE.MeshStandardMaterial;
  if (cc > 0 || anis || kind === 'ice') {
    const pm = new THREE.MeshPhysicalMaterial(params);
    pm.clearcoat = cc;
    pm.clearcoatRoughness = d.ccRough ?? 0.15;
    if (anis && tex.anisotropyMap) { pm.anisotropy = o.variant === 'scales' ? 0.25 : 0.6; pm.anisotropyMap = P(tex.anisotropyMap, 'a'); }
    m = pm;
  } else m = new THREE.MeshStandardMaterial(params);
  m.normalScale.set(b, b);
  if (tex.emissiveMap) { m.emissiveMap = P(tex.emissiveMap, 'e'); m.emissive = new THREE.Color('#ffffff'); m.emissiveIntensity = o.glow ?? 0.45; }
  if (o.opacity !== undefined && o.opacity < 1) { m.transparent = true; m.opacity = o.opacity; }
  if (tex.alpha) { m.transparent = true; m.depthWrite = false; }
  if (o.painterly !== false) applyPainterly(m, typeof o.painterly === 'object' ? o.painterly : {});
  m.name = kind;
  return m;
}

// ---------------------------------------------------------------------------------------------------------------- special materials
/** Water: two scrolling copies of the wave normal map, the colour map drifting, painted foam in the roughness map. Needs
 *  updateMaterials(scene, t) (or m.userData.update(t)) once a frame: the drift is a pure function of t. `scale` = metres per tile
 *  multiplier. For a glittering sea keep a bright key light and scene.environment. */
export function water(o: MatOpts & { speed?: number; ripple?: number } = {}): THREE.MeshStandardMaterial {
  const m = paintMaterial('water', { relief: 1, painterly: false, env: 1.3, ...o });
  m.metalness = 0;
  m.roughness = o.rough ?? 0.9; // the map's green channel carries 0.06 water / 0.85 foam: roughness multiplies it
  const u = { uWTime: { value: 0 }, uWSpeed: { value: o.speed ?? 1 }, uWRipple: { value: o.ripple ?? 1 } };
  m.userData.water = u;
  m.userData.update = (t: number) => { u.uWTime.value = t; };
  patch(m, 'water1', (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWTime; uniform float uWSpeed; uniform float uWRipple;')
      .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('vMapUv', '( vMapUv + vec2( uWTime * 0.006, uWTime * 0.004 ) * uWSpeed )'))
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec2 wuA = vNormalMapUv + vec2( uWTime * 0.021, uWTime * 0.013 ) * uWSpeed;
          vec2 wuB = vNormalMapUv * 1.73 + vec2( -uWTime * 0.017, uWTime * 0.029 ) * uWSpeed + 0.37;
          vec3 wnA = texture2D( normalMap, wuA ).xyz * 2.0 - 1.0;
          vec3 wnB = texture2D( normalMap, wuB ).xyz * 2.0 - 1.0;
          vec3 mapN = normalize( vec3( ( wnA.xy + wnB.xy ) * 0.75 * uWRipple, wnA.z * wnB.z ) );
          mapN.xy *= normalScale;
          normal = normalize( tbn * mapN );
        #endif`);
  });
  return m;
}

/** Glass pane: the map's alpha carries smudges and reflection streaks; a minimum opacity and a Fresnel rise at grazing angles
 *  keep the sky reflection. IMPORTANT for Core: put the mesh on layer 1 (mesh.layers.set(1)) so the ink/normal pass ignores it. */
export function glass(o: MatOpts & { base?: string; baseAlpha?: number; fresnel?: number } = {}): THREE.MeshStandardMaterial {
  const tex = makeTexture('glass', o);
  const m = new THREE.MeshStandardMaterial({
    map: tex.map, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: o.env ?? 1.6, side: o.side ?? THREE.FrontSide, color: o.tint ?? '#ffffff',
  });
  const u = { uGBase: { value: o.baseAlpha ?? 0.1 }, uGFres: { value: o.fresnel ?? 0.7 } };
  patch(m, 'glass1', (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGBase; uniform float uGFres;')
      .replace('#include <opaque_fragment>', 'float gF = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 4.0);\n diffuseColor.a = clamp(max(diffuseColor.a, uGBase) + gF * uGFres, 0.0, 1.0);\n#include <opaque_fragment>');
  });
  m.name = 'glass';
  return m;
}

/** Ice: the painted ice map, a clear coat and a blue emissive "subsurface" glow (the thicker the ice the deeper the glow). */
export const ice = (o: MatOpts = {}) => paintMaterial('ice', { glow: 0.5, ...o });

/** A flat-colour painted material (no texture) with the same painterly shading: for walls you colour by hand, prop parts, etc. */
export function plain(color: THREE.ColorRepresentation, o: { rough?: number; metal?: number; painterly?: boolean | Partial<Painterly>; env?: number; emissive?: THREE.ColorRepresentation; emissiveIntensity?: number; side?: THREE.Side } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, envMapIntensity: o.env ?? 0.4, side: o.side ?? THREE.FrontSide });
  if (o.emissive !== undefined) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; }
  if (o.painterly !== false) applyPainterly(m, typeof o.painterly === 'object' ? o.painterly : {});
  return m;
}

/** Call once a frame with the film time: runs every material's `userData.update(t)` under `root` (water). Pure function of t. */
export function updateMaterials(root: THREE.Object3D, t: number) {
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const ms = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!ms) return;
    for (const m of Array.isArray(ms) ? ms : [ms]) {
      if (seen.has(m)) continue;
      seen.add(m);
      (m.userData.update as ((t: number) => void) | undefined)?.(t);
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------- the library interface
/** The interface the set/props agents code against: every method takes optional MatOpts and returns a (cached-texture) material. */
export interface MaterialLib {
  stone(o?: MatOpts): THREE.MeshStandardMaterial;
  brick(o?: MatOpts): THREE.MeshStandardMaterial;
  cinder(o?: MatOpts): THREE.MeshStandardMaterial;
  wood(o?: MatOpts): THREE.MeshStandardMaterial; // painted planks
  polishedWood(o?: MatOpts): THREE.MeshStandardMaterial;
  teak(o?: MatOpts): THREE.MeshStandardMaterial;
  deck(o?: MatOpts): THREE.MeshStandardMaterial;
  plaster(o?: MatOpts): THREE.MeshStandardMaterial;
  rug(o?: MatOpts): THREE.MeshStandardMaterial;
  carpet(o?: MatOpts): THREE.MeshStandardMaterial;
  fabric(o?: MatOpts): THREE.MeshStandardMaterial;
  leather(o?: MatOpts): THREE.MeshStandardMaterial;
  tile(o?: MatOpts): THREE.MeshStandardMaterial;
  checker(o?: MatOpts): THREE.MeshStandardMaterial;
  ceiling(o?: MatOpts): THREE.MeshStandardMaterial;
  concrete(o?: MatOpts): THREE.MeshStandardMaterial;
  metal(o?: MatOpts): THREE.MeshStandardMaterial; // riveted steel plate; variant 'painted' | 'tread'
  brass(o?: MatOpts): THREE.MeshStandardMaterial;
  gold(o?: MatOpts): THREE.MeshStandardMaterial;
  rust(o?: MatOpts): THREE.MeshStandardMaterial;
  hull(o?: MatOpts): THREE.MeshStandardMaterial;
  ice(o?: MatOpts): THREE.MeshStandardMaterial;
  water(o?: MatOpts): THREE.MeshStandardMaterial;
  marble(o?: MatOpts): THREE.MeshStandardMaterial;
  paper(o?: MatOpts): THREE.MeshStandardMaterial;
  chart(o?: MatOpts): THREE.MeshStandardMaterial;
  glass(o?: MatOpts): THREE.MeshStandardMaterial;
  snow(o?: MatOpts): THREE.MeshStandardMaterial;
  plain: typeof plain;
}

export const materials: MaterialLib = {
  stone: (o) => paintMaterial('stone', o), brick: (o) => paintMaterial('brick', o), cinder: (o) => paintMaterial('cinder', o),
  wood: (o) => paintMaterial('planks', o), polishedWood: (o) => paintMaterial('polishedWood', o), teak: (o) => paintMaterial('teak', o), deck: (o) => paintMaterial('deck', o),
  plaster: (o) => paintMaterial('plaster', o), rug: (o) => paintMaterial('rug', o), carpet: (o) => paintMaterial('carpet', o), fabric: (o) => paintMaterial('fabric', o),
  leather: (o) => paintMaterial('leather', o), tile: (o) => paintMaterial('tile', o), checker: (o) => paintMaterial('checker', o), ceiling: (o) => paintMaterial('ceiling', o),
  concrete: (o) => paintMaterial('concrete', o), metal: (o) => paintMaterial('metalPlate', o), brass: (o) => paintMaterial('brass', o), gold: (o) => paintMaterial('gold', o),
  rust: (o) => paintMaterial('rust', o), hull: (o) => paintMaterial('hull', o), ice, water, marble: (o) => paintMaterial('marble', o), paper: (o) => paintMaterial('paper', o),
  chart: (o) => paintMaterial('chart', o), glass, snow: (o) => paintMaterial('snow', o), plain,
};

// ---------------------------------------------------------------------------------------------------------------- environment for reflections
/** A small PMREM environment for metals and gloss when a film has no scene.environment of its own: a warm-to-cool sky gradient, a
 *  bright warm "window" and a cool fill panel, so brass/gold/varnish pick up broad highlights instead of a grey nothing.
 *  Call once; assign to scene.environment. Costs about 40 ms. */
export function studioEnv(renderer: THREE.WebGLRenderer, o: { top?: string; horizon?: string; ground?: string; key?: string; fill?: string; keyPower?: number } = {}): THREE.Texture {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uTop: { value: new THREE.Color(o.top ?? '#7fa6e0') }, uHor: { value: new THREE.Color(o.horizon ?? '#f0d2a8') }, uGround: { value: new THREE.Color(o.ground ?? '#3a2e3c') } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uTop, uHor, uGround; varying vec3 vD; void main(){ float y = vD.y; vec3 c = y > 0.0 ? mix(uHor, uTop, pow(y, 0.5)) : mix(uHor, uGround, smoothstep(0.0, 0.25, -y)); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  s.add(dome);
  const panel = (w: number, h: number, pos: [number, number, number], col: string, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(power), side: THREE.DoubleSide, toneMapped: false }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(22, 14, [-24, 18, 20], o.key ?? '#ffe2b0', o.keyPower ?? 7);
  panel(14, 20, [26, 8, -12], o.fill ?? '#9fc4ff', 2.2);
  panel(30, 6, [0, 38, 0], '#ffffff', 2.5);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.03).texture;
  pm.dispose();
  s.traverse((x) => { const mm = x as THREE.Mesh; mm.geometry?.dispose(); (mm.material as THREE.Material | undefined)?.dispose(); });
  return tex;
}

/** convenience: a plane/box/etc. with UVs in metres and a material in one call */
export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, uv?: { scale?: number; rot?: number } | null) {
  if (uv !== null) metricUVs(geo, uv ?? {});
  return new THREE.Mesh(geo, mat);
}

export type { TexSet as TextureSet };
