// Turntable / contact-sheet harness for the props kit and the new liner (round 8, "props"). NOT part of any film.
// Composition id "PropsDemo". Frame number (60 fps) = item * 10 + view:  node scripts/stills.mjs <frames> --id PropsDemo --nocaps --scale 0.5
// views 0..5: orbit 0,60..300 deg at 14 deg elevation; 6: top-down; 7: low hero angle; 8: close detail; 9: lit-from-behind (rim) view.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { FilmDef } from '../../types';
import { bindKit, makeProp, PROPS, PropObj } from '../../engine/kit/props';
import { buildShip2 } from './ship2';
import { materials, studioEnv } from '../../engine/kit/materials';

// ?kit=0 style switch: set USE_KIT false to render with the local fallback materials
const USE_KIT = (globalThis as { __propsKit?: boolean }).__propsKit !== false;
import { makeSky, V } from './kit';

interface Item {
  id: string;
  make: () => { obj: THREE.Object3D; update?: (t: number) => void; frame?: THREE.Box3 };
}
const items: Item[] = [
  ...Object.keys(PROPS).map((k) => ({
    id: k,
    make: () => {
      const p: PropObj = PROPS[k]({ ringAt: [0.2, 1.5], clapAt: 0.7 });
      return { obj: p.group, update: p.update };
    },
  })),
  {
    id: 'ship2',
    make: () => {
      const s = buildShip2({ lod: 0 });
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-3.2, -1.5, -9), V(3.2, 12.5, 9)) };
    },
  },
  {
    id: 'ship2_full',
    make: () => {
      const s = buildShip2({ lod: 0 });
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-3, -1.5, -17), V(3, 13, 17)) };
    },
  },
  {
    id: 'ship2_bow',
    make: () => {
      const s = buildShip2({ lod: 0 });
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-2.8, 0, 9), V(2.8, 7, 19)) };
    },
  },
  {
    id: 'ship2_stern',
    make: () => {
      const s = buildShip2({ lod: 0 });
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-2.8, 0, -19), V(2.8, 8, -9)) };
    },
  },
  {
    id: 'ship2_deck',
    make: () => {
      const s = buildShip2({ lod: 0 });
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-3, 3, -9), V(3, 10, 5)) };
    },
  },
  {
    id: 'ship2_bridge',
    make: () => {
      const s = buildShip2({ lod: 0 });
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-3, 4, 1), V(3, 9, 9)) };
    },
  },
  {
    id: 'ship2_lod1',
    make: () => {
      const s = buildShip2({ lod: 1 });
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-3, -1.5, -17), V(3, 13, 17)) };
    },
  },
  {
    id: 'ship2_lod2',
    make: () => {
      const s = buildShip2({ lod: 2 });
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-3, -1.5, -17), V(3, 13, 17)) };
    },
  },
  {
    id: 'ship2_fold',
    make: () => {
      const s = buildShip2({ lod: 0 });
      s.setFold(0.8);
      return { obj: s.group, update: (t: number) => s.update(t), frame: new THREE.Box3(V(-3, -1.5, -17), V(3, 13, 17)) };
    },
  },
  {
    id: 'makeProp_toolbox',
    make: () => {
      const p = makeProp('toolbox', [
        { t: 'box', size: [0.42, 0.2, 0.2], r: 0.015, color: '#b8321f', mat: 'paint', at: { p: [0, 0.1, 0] }, panel: { cols: 2, rows: 1 } },
        { t: 'box', size: [0.44, 0.03, 0.22], r: 0.01, color: '#9a2818', mat: 'paint', at: { p: [0, 0.215, 0] } },
        { t: 'tube', pts: [[-0.14, 0.23, 0], [-0.1, 0.32, 0], [0.1, 0.32, 0], [0.14, 0.23, 0]], r: 0.012, color: '#888', mat: 'steel' },
        { t: 'box', size: [0.05, 0.05, 0.012], r: 0.004, color: '#ffffff', mat: 'brass', at: { p: [0, 0.16, 0.108] } },
        { t: 'cyl', rt: 0.012, h: 0.012, color: '#ffffff', mat: 'steel', at: { p: [0.17, 0.1, 0.106], r: [Math.PI / 2, 0, 0] } },
      ]);
      return { obj: p.group };
    },
  },
];
export const DEMO_ITEMS = items.map((i) => i.id);

class Demo {
  core: Core;
  scene = new THREE.Scene();
  hemi = new THREE.HemisphereLight('#ffe9cc', '#8a7a68', 1.0);
  key = new THREE.DirectionalLight('#fff0d8', 2.6);
  rim = new THREE.DirectionalLight('#9cc4ff', 1.4);
  sky = makeSky();
  built = new Map<string, { obj: THREE.Object3D; update?: (t: number) => void; frame?: THREE.Box3 }>();
  floor: THREE.Mesh;
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    if (USE_KIT) { bindKit(materials, { safeBrass: (globalThis as { __safeBrass?: boolean }).__safeBrass === true }); this.scene.environment = studioEnv(this.core.renderer); }
    const s = this.scene;
    s.add(this.hemi, this.key, this.key.target, this.rim, this.rim.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshStandardMaterial({ color: '#8f8a80', roughness: 0.9 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    s.add(this.floor);
    const u = this.sky.uniforms;
    u.uTop.value.set('#6f86a8');
    u.uHor.value.set('#e9d8c0');
    u.uBot.value.set('#9a8f80');
  }
  get(i: number) {
    const it = items[Math.min(items.length - 1, i)];
    let b = this.built.get(it.id);
    if (!b) {
      b = it.make();
      b.obj.visible = false;
      this.scene.add(b.obj);
      this.built.set(it.id, b);
    }
    return b;
  }
  frame(t: number) {
    const f = Math.round(t * 60);
    const idx = Math.floor(f / 10);
    const view = f % 10;
    for (const b of this.built.values()) b.obj.visible = false;
    const b = this.get(idx);
    b.obj.visible = true;
    b.update?.(0.4 + view * 0.37);
    b.obj.updateMatrixWorld(true);
    const box = b.frame ?? new THREE.Box3().setFromObject(b.obj);
    const ctr = box.getCenter(new THREE.Vector3());
    const sz = box.getSize(new THREE.Vector3());
    const r = Math.max(sz.x, sz.y, sz.z) * 0.5 * 1.08 + 0.02;
    const cam = this.core.camera;
    const vf = 30;
    cam.fov = vf;
    cam.aspect = 1080 / 1920;
    cam.updateProjectionMatrix();
    const hf = 2 * Math.atan(Math.tan((vf * Math.PI) / 360) * cam.aspect);
    const dist = r / Math.sin(Math.min(vf * Math.PI / 180, hf) / 2);
    const az = (Math.min(view, 5) * 60 + 30) * (Math.PI / 180);
    let el = 14 * (Math.PI / 180);
    let d = dist;
    let tgt = ctr.clone();
    if (view === 6) el = 78 * (Math.PI / 180);
    if (view === 7) { el = -4 * (Math.PI / 180); }
    if (view === 8) { d = dist * 0.55; tgt = ctr.clone().add(V(0, sz.y * 0.15, 0)); el = 10 * (Math.PI / 180); }
    const azz = view === 9 ? Math.PI + 0.4 : view === 8 ? 0.6 : view === 7 ? 0.5 : az;
    cam.position.set(tgt.x + Math.sin(azz) * Math.cos(el) * d, tgt.y + Math.sin(el) * d, tgt.z + Math.cos(azz) * Math.cos(el) * d);
    if (view === 7) cam.position.y = Math.max(0.05, box.min.y + 0.12);
    cam.lookAt(tgt);
    cam.updateMatrixWorld();
    this.floor.position.y = box.min.y - 0.002;
    this.floor.scale.setScalar(Math.max(0.05, r * 0.12));
    this.floor.visible = !(b.frame && idx >= Object.keys(PROPS).length); // the ships float: no floor
    this.key.position.set(ctr.x + Math.sin(azz + 0.9) * r * 8, ctr.y + r * 7, ctr.z + Math.cos(azz + 0.9) * r * 8).add(V(0, 0, 0));
    this.key.target.position.copy(ctr);
    const sc = this.key.shadow.camera;
    sc.left = sc.bottom = -r * 1.6;
    sc.right = sc.top = r * 1.6;
    sc.near = 0.1;
    sc.far = r * 30;
    sc.updateProjectionMatrix();
    this.rim.position.set(ctr.x - Math.sin(azz + 0.9) * r * 6, ctr.y + r * 3, ctr.z - Math.cos(azz + 0.9) * r * 6);
    this.rim.target.position.copy(ctr);
    this.sky.mesh.position.copy(cam.position);
    this.core.begin();
    this.scene.updateMatrixWorld();
    this.core.collect(this.scene);
    this.core.view(this.scene, 1, { clear: new THREE.Color('#d8cdb8'), ink: 0.55, inkFar: 200, bloom: 0.12, bloomThreshold: 0.95, focus: d, aperture: 0 });
    this.core.setGlitch(0, t);
    this.core.finish({ ...DEFAULT_GRADE, exposure: 1.0, sat: 1.12, contrast: 1.05, lift: 0.05 });
  }
  dispose() {
    this.core.dispose();
  }
}

export const propsDemo: FilmDef = {
  id: 'PropsDemo',
  duration: 200,
  words: [],
  create: async (canvas, o) => new Demo(canvas, o),
};
