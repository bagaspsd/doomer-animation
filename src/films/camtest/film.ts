// Camera test bench (round 8, agent "camera"): one slot per recipe of src/engine/kit/camera.ts on a small layered set, so a strip of stills shows what each
// recipe does. Not a story film: not registered in FILMS by default. Register it for testing (add `import { camtest } from './camtest'` and `camtest` to FILMS).
import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { StumbleActor } from '../../engine/stumble';
import { RECIPES, ShotKind, planShotCamera, Subject, rackFocus, stumbleSubject } from '../../engine/kit/camera';

export const SLOT = 4; // seconds per recipe
export const KINDS = Object.keys(RECIPES) as ShotKind[];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function checker(c1: string, c2: string, n = 8) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const g = cv.getContext('2d')!;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? c1 : c2; g.fillRect((i * 512) / n, (j * 512) / n, 512 / n, 512 / n); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class CamTest {
  core: Core;
  scene = new THREE.Scene();
  fig: StumbleActor;
  fig2: StumbleActor;
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    const S = this.scene;
    S.add(new THREE.HemisphereLight('#bcd0ff', '#6a4a3a', 1.1));
    const key = new THREE.DirectionalLight('#ffe2b0', 2.2);
    key.position.set(-4, 8, 5);
    S.add(key);
    // floor: checker tiles; back wall; side walls
    const ft = checker('#e8dcc4', '#5a7a9a', 24); ft.repeat.set(10, 10);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; S.add(floor);
    const wt = checker('#d98c5f', '#c4744a', 6); wt.repeat.set(8, 2);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 9), new THREE.MeshStandardMaterial({ map: wt, roughness: 1 }));
    wall.position.set(0, 4.5, -9); S.add(wall);
    const wl = new THREE.Mesh(new THREE.PlaneGeometry(40, 9), new THREE.MeshStandardMaterial({ map: wt, roughness: 1 }));
    wl.rotation.y = Math.PI / 2; wl.position.set(-9, 4.5, 0); S.add(wl);
    const wr = wl.clone(); wr.rotation.y = -Math.PI / 2; wr.position.x = 9; S.add(wr);
    // layered props at several depths
    const mat = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y + h / 2, z); S.add(m); return m; };
    for (let i = 0; i < 6; i++) { const z = -2 - i * 1.4; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.2, 14), mat('#e9e2d4')); c.position.set(-4.2, 2.1, z); S.add(c); const c2 = c.clone(); c2.position.x = 4.2; S.add(c2); }
    box(1.6, 0.8, 0.8, 2.2, 0, -0.6, '#7a4f2e'); // table
    box(0.5, 0.02, 0.35, 2.0, 0.8, -0.6, '#f4d03f'); // the "ticket" on it
    box(0.25, 0.25, 0.25, 2.6, 0.8, -0.7, '#c0392b');
    box(1.2, 1.4, 0.6, -2.4, 0, 0.8, '#3b6ea5'); // foreground blocks
    box(0.6, 0.6, 0.6, 3.0, 0, 2.2, '#6aa84f');
    box(2.0, 2.4, 0.8, -3.2, 0, -4.5, '#8e5ea2'); box(1.6, 3.2, 0.8, 3.4, 0, -6, '#2e8b57'); box(3, 0.1, 3, 0, 5.8, -4, '#f1c40f');
    for (let i = 0; i < 5; i++) box(0.4, 1 + i * 0.5, 0.4, -6 + i * 2.8, 0, -8, ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad'][i]);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff0b0' })); lamp.position.set(-1.8, 2.6, -2.5); S.add(lamp);
    this.fig = new StumbleActor('fabio', 1.7); this.fig2 = new StumbleActor('boss', 1.7);
    S.add(this.fig.mesh, this.fig.blob, this.fig2.mesh, this.fig2.blob);
    this.fig.draw({ face: 'pill', arms: 'down' } as any); this.fig2.draw({ face: 'angry', arms: 'down' } as any);
    this.core.collect(S);
  }
  frame(t: number) {
    const i = Math.min(KINDS.length - 1, Math.floor(t / SLOT));
    const lt = t - i * SLOT;
    const kind = KINDS[i];
    const r = RECIPES[kind];
    const dur = Math.min(SLOT, r.refDur);
    const isIns = r.size === 'INS';
    const subj: Subject = isIns ? { pos: V(2.0, 0.8, -0.6), height: kind === "insert_topdown" ? 0.9 : 0.45, facing: 0 } : stumbleSubject(V(0, 0, 0), 1.7);
    let rig = planShotCamera(kind, subj, dur, { seed: 2 }).rig;
    if (kind === 'ots_rack') rig = rackFocus(rig, [{ t: 0, focus: 1.0 }, { t: 0.5, focus: 1.0 }, { t: 1.5, focus: 4.5 }], { dof: 'shallow' });
    const c = rig(Math.min(lt, dur));
    const q = this.core.camera;
    q.fov = c.fov; q.updateProjectionMatrix(); q.position.copy(c.pos); q.up.set(0, 1, 0); q.lookAt(c.tgt); if (c.roll) q.rotateZ(c.roll); q.updateMatrixWorld();
    this.fig.place(0, 0, 0, q); this.fig2.place(-1.2, 0, -2.5, q); this.fig2.mesh.scale.setScalar(1);
    this.scene.updateMatrixWorld();
    this.core.begin();
    this.core.view(this.scene, 1, { clear: new THREE.Color('#9fc4e8'), ink: 0.7, inkFar: 60, bloom: 0.05, bloomThreshold: 1.0, focus: c.focus, aperture: c.aperture });
    this.core.finish({ ...DEFAULT_GRADE });
  }
  dispose() { this.core.dispose(); }
}
