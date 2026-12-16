// A Stumble-style character as a camera-facing billboard: the flat canvas drawing of stumbledraw.ts on a plane that is turned to
// the camera (lookAt) every frame, with a soft ground shadow. Same shell as blocky.ts's BlockActor (alpha-cutout colour material,
// a matching normal material for the ink pass, a depth material for the shadow map), so the film's ink pipeline treats it alike.
import * as THREE from 'three';
import { drawStumble, OutfitRef, resolveSpec, StumbleSpec, StumblePose } from './stumbledraw';

/** a character drawer: draws a pose onto the 1024 px square canvas (feet at y = 1000); the default is the Stumble rig, wojakdraw.ts provides another */
export type Drawer = (c: CanvasRenderingContext2D, spec: StumbleSpec, pose: StumblePose) => void;

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RES = 2; // canvas supersampling (2 = a 2048 px texture); StumbleActor opts.res overrides
const LUM_CAP = 0.92; // the lit side's luminance (of a white sprite), so skin never clips under bloom/grade
const FIG = 900; // the figure's height in canvas px (feet y = 1000, hat top about y = 100)

/** Scene light as the actor wants it (all optional). dir = direction the light travels FROM the surface TOWARD the light, world space. */
export interface ActorLight {
  dir?: [number, number, number];
  color?: THREE.ColorRepresentation; // multiplies the lit side
  shadow?: THREE.ColorRepresentation; // tint of the unlit side (painterly shadow colour)
  rim?: THREE.ColorRepresentation; // rim light colour (0 = none)
  rimK?: number; // rim strength 0..1
  strength?: number; // 0 = flat sprite (the old look), 1 = full volume shading
}

export class StumbleActor {
  readonly mesh: THREE.Mesh;
  readonly blob: THREE.Mesh;
  readonly colorMat: THREE.ShaderMaterial;
  readonly normalMat: THREE.ShaderMaterial;
  readonly height: number;
  readonly spec: StumbleSpec;
  readonly outfit: OutfitRef;
  private lightWorld = new THREE.Vector3(0.4, 0.8, 0.5).normalize();
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private last = '';
  private manualLight = false; // setLight() was called: stop following the scene's lights

  private drawer: Drawer;
  constructor(outfit: OutfitRef, height = 1.5, opts: { res?: number; drawer?: Drawer } = {}) {
    this.drawer = opts.drawer ?? drawStumble;
    this.outfit = outfit;
    this.spec = resolveSpec(outfit);
    const RESX = opts.res ?? RES;
    const cv = document.createElement('canvas');
    cv.width = 1024 * RESX;
    cv.height = 1024 * RESX;
    this.ctx = cv.getContext('2d')!;
    this.ctx.setTransform(RESX, 0, 0, RESX, 0, 0);
    this.tex = new THREE.CanvasTexture(cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.height = height;
    const size = (height * 1024) / FIG; // plane edge in metres
    const geo = new THREE.PlaneGeometry(size, size);
    geo.translate(0, size / 2 - size * (24 / 1024), 0); // feet (y = 1000 of 1024) sit on the origin
    this.colorMat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: this.tex },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uRim: { value: new THREE.Color(1, 0.9, 0.8) },
        uRimK: { value: 0.12 },
        uLit: { value: new THREE.Color(1, 1, 1) },
        uShade: { value: new THREE.Color(0.62, 0.6, 0.74) },
        uL: { value: new THREE.Vector3(0.4, 0.6, 0.7) }, // light direction in the sprite's own frame (x right, y up, z toward the camera)
        uK: { value: 1 }, // volume shading strength (1 = on: lit from the scene's own lights unless setLight() was called)
        uPx: { value: 1 / (1024 * RESX) },
        uOutPx: { value: 0 }, // extra silhouette ink in screen pixels (distant figures keep a readable outline)
      },
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform vec3 uTint; uniform vec3 uRim; uniform float uRimK; uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uL; uniform float uK; uniform float uPx; uniform float uOutPx;
        varying vec2 vUv;
        float amiss(vec2 o, float bias) { return 1.0 - texture2D(map, vUv + o, bias).a; } // 1 where the sprite is empty at the shifted point
        void main() {
          float fwu = max(fwidth(vUv.x), 1e-6); // texture units per screen pixel: the cel band keeps its pixel width instead of growing with a close-up
          float big = smoothstep(1500.0, 3000.0, 1.0 / fwu); // 0 in wide shots, 1 when the drawing fills the frame
          vec4 c = texture2D(map, vUv);
          if (c.a < 0.5) {
            if (uOutPx > 0.0) {
              float r = uOutPx * fwu;
              float hit = 0.0;
              for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; hit = max(hit, texture2D(map, vUv + vec2(cos(a), sin(a)) * r).a); }
              if (hit > 0.5) { gl_FragColor = vec4(0.114, 0.086, 0.149, 1.0); return; }
            }
            discard;
          }
          float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          float ink = smoothstep(0.05, 0.16, luma); // 0 on the black outline: the ink stays black
          // the film's tint only colours the sprite; the scene lighting (uLit/uShade, luminance-capped) sets how bright it is
          vec3 tn = uTint / max(dot(uTint, vec3(0.299, 0.587, 0.114)), 1e-3);
          vec3 albedo = c.rgb * tn;
          vec3 col = albedo;
          if (uK > 0.001) {
            vec2 L = normalize(uL.xy + vec2(1e-4)); // towards the light, in the sprite's own frame (uv: x right, y up)
            // soft normal from the blurred silhouette: a gentle rounded terminator
            float d = uPx * 150.0;
            float b = 5.5;
            float ax = texture2D(map, vUv + vec2(d, 0.0), b).a - texture2D(map, vUv - vec2(d, 0.0), b).a;
            float ay = texture2D(map, vUv + vec2(0.0, d), b).a - texture2D(map, vUv - vec2(0.0, d), b).a;
            vec3 n = normalize(vec3(-ax * 2.4, -ay * 2.4, 0.7));
            float soft = 1.0 - smoothstep(-0.35, 0.55, dot(n, normalize(uL)));
            // cel shadow band: shifted-alpha samples AWAY from the light; empty there means we are on the shadow side's edge
            float band = 0.55 * amiss(-L * min(0.035, 40.0 * fwu), 4.5) + 0.45 * amiss(-L * min(0.08, 95.0 * fwu), 5.5);
            float cel = smoothstep(0.12, 0.88, band); // blurred alpha taps + a wide ramp: the tone band fades in over a few centimetres instead of ending in a hard, jagged line
            // in a close-up the reference drawings carry no cel shade at all (the sheet is flat line art): the volume shading fades out as the drawing fills the frame
            float sh = clamp(max(cel, 0.45 * soft), 0.0, 1.0) * (1.0 - big);
            vec3 lightCol = mix(uLit, uShade, sh);
            vec3 shaded = albedo * mix(vec3(0.92), lightCol, uK);
            // thin rim light on the lit side: shifted samples TOWARD the light
            float rimA = 0.5 * (amiss(L * 0.007, 1.0) + amiss(L * 0.016, 1.5));
            float rimK = uRimK * (1.0 + 0.9 * clamp(-uL.z, 0.0, 1.0));
            shaded += uRim * rimK * smoothstep(0.2, 0.9, rimA) * uK * (1.0 - 0.6 * sh);
            shaded = min(shaded, vec3(0.97)); // the rim never pushes into bloom: no halo round the outline
            col = mix(albedo * 0.9, shaded, ink);
          }
          gl_FragColor = vec4(col, 1.0);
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
    this.mesh.onBeforeRender = (_r, scene) => { if (!this.manualLight) this.followScene(scene); };
    this.mesh.castShadow = true;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    const bc = document.createElement('canvas');
    bc.width = bc.height = 128;
    const b = bc.getContext('2d')!;
    const gr = b.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(10,8,14,0.75)');
    gr.addColorStop(0.45, 'rgba(10,8,14,0.4)');
    gr.addColorStop(1, 'rgba(10,8,14,0)');
    b.fillStyle = gr;
    b.fillRect(0, 0, 128, 128);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(height * 0.62, height * 0.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.layers.set(1);
  }

  /** feet at (x, y, z); the plane turns to face the camera (yaw only, like a standee) */
  place(x: number, y: number, z: number, camera: THREE.Camera, flip = false, opts: { air?: number; squash?: number; yaw?: number } = {}) {
    this.mesh.position.set(x, y, z);
    // contact shadow: stays on the ground under a jump (fades and shrinks with height), stretches away from the light, widens on a squash
    const air = Math.max(0, opts.air ?? 0);
    const k = 1 / (1 + air * 0.9);
    const L = this.lightWorld;
    const away = new THREE.Vector2(-L.x, -L.z).multiplyScalar(0.35 * this.height * (1 - L.y * 0.5));
    this.blob.position.set(x + away.x, y - air + 0.02, z + away.y + 0.03);
    this.blob.scale.set(k * (1 + (opts.squash ?? 0) * 0.3), k, 1);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = Math.max(0.15, k);
    const c = camera.position;
    this.mesh.rotation.set(0, Math.atan2(c.x - x, c.z - z) + (opts.yaw ?? 0), 0); // yaw only: upright on the floor; yaw offsets give a 3/4 stance
    this.mesh.scale.x = (flip ? -1 : 1) / Math.max(0.7, Math.cos(opts.yaw ?? 0)); // a yaw offset turns the plane away from the lens: widen it by 1/cos so the drawn head/body keep their true width (no tall, narrow squeeze)
    this.syncLight();
    this.mesh.visible = true;
    this.blob.visible = true;
  }

  /** scene lights -> sprite lighting: lit = ambient + key colour, shade = ambient (violet/blue hemisphere), both scaled so the lit side's luminance is
   *  LUM_CAP (white skin never clips), chroma partly desaturated so the sprite is tinted, not dyed (warm sunset, cool moonlight). */
  private followScene(scene: THREE.Scene) {
    let hemi: THREE.HemisphereLight | undefined;
    let key: THREE.DirectionalLight | undefined;
    for (const o of scene.children) {
      if (!o.visible) continue;
      if (!hemi && (o as THREE.HemisphereLight).isHemisphereLight) hemi = o as THREE.HemisphereLight;
      else if (!key && (o as THREE.DirectionalLight).isDirectionalLight) key = o as THREE.DirectionalLight;
    }
    if (!hemi && !key) return;
    const lum = (c: THREE.Color) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    const amb = new THREE.Color(0, 0, 0);
    if (hemi) amb.copy(hemi.color).multiplyScalar(0.65).add(hemi.groundColor.clone().multiplyScalar(0.35)).multiplyScalar(hemi.intensity);
    const keyC = new THREE.Color(0, 0, 0);
    if (key) {
      keyC.copy(key.color).multiplyScalar(key.intensity * 0.5);
      const d = new THREE.Vector3().subVectors(key.position, key.target.position);
      if (d.lengthSq() > 1e-6) this.lightWorld.copy(d).normalize();
    }
    const lit = amb.clone().add(keyC);
    const k = LUM_CAP / Math.max(lum(lit), 1e-4);
    lit.multiplyScalar(k);
    amb.multiplyScalar(k);
    const desat = (c: THREE.Color, keep: number) => { const l = lum(c); return c.setRGB(l + (c.r - l) * keep, l + (c.g - l) * keep, l + (c.b - l) * keep); };
    desat(lit, 0.16);
    desat(amb, 0.3);
    amb.lerp(lit, 0.3); // the cel shadow is a darker band, not black
    if (lum(keyC) > 0) { // the shadow side leans toward the key's own hue (soft orange at sunset), not the violet sky
      const kk = keyC.clone(); const kl = lum(kk); kk.multiplyScalar(lum(amb) / Math.max(kl, 1e-4));
      amb.lerp(kk, 0.5);
    }
    const u = this.colorMat.uniforms;
    u.uLit.value.copy(lit);
    u.uShade.value.copy(amb);
    const rim = lum(keyC) > 0 ? keyC.clone().multiplyScalar(1 / Math.max(keyC.r, keyC.g, keyC.b)) : new THREE.Color(1, 1, 1);
    u.uRim.value.copy(rim);
    this.syncLight();
  }

  /** feed the scene's light so the sprite gets a soft terminator, a painterly shadow tint and a rim (strength 0 = the old flat look) */
  setLight(l: ActorLight) {
    this.manualLight = true;
    if (l.dir) this.lightWorld.set(...l.dir).normalize();
    const u = this.colorMat.uniforms;
    if (l.color !== undefined) u.uLit.value.set(l.color);
    if (l.shadow !== undefined) u.uShade.value.set(l.shadow);
    if (l.rim !== undefined) u.uRim.value.set(l.rim);
    if (l.rimK !== undefined) u.uRimK.value = l.rimK;
    if (l.strength !== undefined) u.uK.value = l.strength;
    this.syncLight();
  }

  /** the light in the sprite's frame: right = +x, up = +y, toward the camera = +z (the plane's normal after the yaw turn) */
  private syncLight() {
    const yaw = this.mesh.rotation.y;
    const L = this.lightWorld;
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const nx = Math.sin(yaw);
    const nz = Math.cos(yaw);
    const sgn = this.mesh.scale.x < 0 ? -1 : 1;
    this.colorMat.uniforms.uL.value.set((L.x * rx + L.z * rz) * sgn, L.y, L.x * nx + L.z * nz);
  }

  hide() {
    this.mesh.visible = false;
    this.blob.visible = false;
    this.mesh.position.set(0, -500, 0);
  }

  draw(p: StumblePose) {
    const key = JSON.stringify(p);
    if (key === this.last) return;
    this.last = key;
    this.drawer(this.ctx, this.spec, p);
    this.tex.needsUpdate = true;
  }
}
