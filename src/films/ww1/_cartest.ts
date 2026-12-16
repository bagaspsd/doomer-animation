import * as THREE from 'three';
import { Core, DEFAULT_GRADE } from '../../engine/core';
import { FilmDef } from '../../types';
import { ATMOS, ExteriorKit } from '../../engine/kit/exteriors';
import { InteriorRig } from '../../engine/kit/interiors';
import { LUT_PRESETS, makeLUT, installSoftShadows, installToonLighting, POST_PRESETS } from '../../engine/kit/post';
import { materials, studioEnv } from '../../engine/kit/materials';
import { bindKit } from '../../engine/kit/props';
import { Car, CAR_LOOKS } from './street_car';

class CarTest {
  core: Core; scene = new THREE.Scene(); rig: InteriorRig; kit: ExteriorKit; car: Car;
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    installToonLighting(); installSoftShadows(12);
    this.core = new Core(canvas, o);
    this.core.setPost({ ...POST_PRESETS.rich, ca: { strength: 0.0001 }, lut: makeLUT(LUT_PRESETS.split) });
    const s = this.scene;
    this.rig = new InteriorRig(s);
    s.environment = studioEnv(this.core.renderer); s.environmentIntensity = 0.3;
    bindKit(materials, { safeBrass: false });
    this.kit = new ExteriorKit({ atmosphere: 'golden', ocean: false });
    s.add(this.kit.group);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#8a8590', roughness: 1 }));
    g.rotation.x = -Math.PI / 2; g.receiveShadow = true; s.add(g);
    this.car = new Car(CAR_LOOKS.archduke);
    s.add(this.car.group);
    this.core.collect(s);
  }
  frame(t: number) {
    const cam = this.core.camera;
    const a = t * 0.0 + 0.55;
    cam.fov = 38; cam.aspect = 1080 / 1920; cam.updateProjectionMatrix();
    const mode = Math.floor(t / 4);
    const P = [[9.5, 2.6, 8.5], [-11, 2.4, 3], [2.5, 3.5, -11]][mode % 3];
    cam.position.set(P[0], P[1], P[2]); cam.up.set(0, 1, 0); cam.lookAt(0, 0.9, 0); cam.updateMatrixWorld();
    this.car.pose({ x: 0, z: 0, yaw: 0, dist: 0, steer: 0, bob: 0, pitch: 0, roll: 0, shakeX: 0, shakeY: 0 });
    this.kit.env.set('golden'); this.kit.env.setHeading(0);
    this.kit.update(t, cam);
    this.kit.env.applyLights(this.rig.hemi, this.rig.key, new THREE.Vector3(0, 0, 0), 14);
    this.kit.env.applyFog(this.rig.fog);
    this.scene.updateMatrixWorld();
    this.core.begin();
    this.core.view(this.scene, 1, { clear: this.kit.env.horizonColour(), ink: 0.55, inkFar: 90, bloom: 0.2, bloomThreshold: 0.95, focus: 8, aperture: 0, post: {} });
    this.core.finish({ ...DEFAULT_GRADE, ...this.kit.env.gradeFor() });
  }
  dispose() { this.core.dispose(); }
}
export const carTest: FilmDef = { id: 'Ww1CarTest', duration: 12, words: [], create: (c, o) => new CarTest(c, o) };
