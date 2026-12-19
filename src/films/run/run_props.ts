// Small hand-held 3D props of the Run episode: the nutmeg seed and the tiny Statue of Liberty figurine (the 2026 hook), and the signing quill (the treaty hall).
// Everything is a physical object parented to the cast's palm anchors by film_run.ts; sizes are exaggerated about 2.5x so they read in a portrait frame.
import * as THREE from 'three';

const std = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
const shadowed = <T extends THREE.Object3D>(o: T) => { o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = false; me.receiveShadow = false; } }); return o; };

/** a whole nutmeg seed: a brown egg with fine marbling and a pale seam; origin at the centre, radius ~r */
export function nutmegSeed(r = 0.06): THREE.Group {
  const G = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 256, 256); gr.addColorStop(0, '#9a6232'); gr.addColorStop(0.6, '#7e4a24'); gr.addColorStop(1, '#5e3519');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.lineCap = 'round';
  for (let i = 0; i < 60; i++) {
    const x = (i * 97) % 256, y = (i * 53) % 256;
    g.strokeStyle = i % 3 ? 'rgba(70,38,16,0.5)' : 'rgba(190,140,86,0.45)'; g.lineWidth = 2 + (i % 4);
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 30, y + 10, x + 50, y + 40, x + 90, y + 46); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  const egg = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }));
  egg.scale.set(0.86, 1.12, 0.86); G.add(egg);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(r * 0.9, r * 0.05, 6, 28, Math.PI), std('#c9a070'));
  seam.scale.set(0.86, 1.12, 0.86); seam.rotation.y = Math.PI / 2; G.add(seam);
  const mace = new THREE.Mesh(new THREE.SphereGeometry(r * 0.36, 12, 8), std('#d8301f', { roughness: 0.45 })); // a red mace cap (the lacy aril) so it reads as nutmeg
  mace.position.y = r * 0.98; mace.scale.set(1, 0.45, 1); G.add(mace);
  return shadowed(G);
}

/** the Statue of Liberty as a desk figurine (about h tall): stone plinth, copper-green robe, torch arm, crown rays, tablet; origin at the plinth bottom */
export function libertyFigurine(h = 0.26): THREE.Group {
  const G = new THREE.Group(), s = h; // unit = h
  const stone = std('#cfc7b2'), cu = std('#4fb59c', { roughness: 0.5 }), cuD = std('#3b9a86', { roughness: 0.5 }), gold = std('#ffd25a', { emissive: '#c88a10', emissiveIntensity: 0.9, roughness: 0.35 });
  const box = (w: number, hh: number, d: number, m: THREE.Material, y: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w * s, hh * s, d * s), m); o.position.y = y * s; G.add(o); return o; };
  box(0.5, 0.07, 0.5, stone, 0.035); box(0.38, 0.1, 0.38, stone, 0.12); box(0.28, 0.08, 0.28, stone, 0.21);
  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.075 * s, 0.17 * s, 0.4 * s, 18), cu); robe.position.y = 0.45 * s; G.add(robe);
  const sash = new THREE.Mesh(new THREE.TorusGeometry(0.11 * s, 0.012 * s, 6, 22), cuD); sash.rotation.x = Math.PI / 2; sash.position.y = 0.5 * s; G.add(sash);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.065 * s, 14, 12), cu); head.position.y = 0.69 * s; G.add(head);
  for (let i = 0; i < 7; i++) { // crown rays
    const a = -Math.PI * 0.85 + (i / 6) * Math.PI * 1.7 + Math.PI / 2;
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.014 * s, 0.075 * s, 5), cuD);
    ray.position.set(Math.cos(a) * 0.068 * s, 0.74 * s, Math.sin(a) * 0.068 * s * 0.6 + 0.0); ray.rotation.z = -Math.cos(a) * 0.9; ray.rotation.x = Math.sin(a) * 0.4; G.add(ray);
  }
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * s, 0.026 * s, 0.34 * s, 8), cu); arm.position.set(0.1 * s, 0.76 * s, 0); arm.rotation.z = -0.28; G.add(arm);
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.018 * s, 0.07 * s, 10), gold); torch.position.set(0.152 * s, 0.945 * s, 0); G.add(torch);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.036 * s, 10, 8), gold); flame.scale.set(1, 1.5, 1); flame.position.set(0.157 * s, 1.0 * s, 0); G.add(flame);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.08 * s, 0.11 * s, 0.025 * s), cuD); tab.position.set(-0.1 * s, 0.56 * s, 0.07 * s); tab.rotation.z = 0.15; G.add(tab);
  return shadowed(G);
}

/** a white feather quill (shaft + vane), pointing along +x with the nib at the origin */
export function quillProp(len = 0.3): THREE.Group {
  const G = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, len, 6), std('#f3ead0')); shaft.rotation.z = -Math.PI / 2; shaft.position.x = len / 2; G.add(shaft);
  const nib = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.03, 6), std('#1b1626')); nib.rotation.z = Math.PI / 2; nib.position.x = -0.012; G.add(nib);
  const vane = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), std('#f7f1df', { roughness: 0.8 })); vane.scale.set(len * 0.62, 0.012, 0.075); vane.position.set(len * 0.7, 0.0, 0.0); vane.rotation.z = 0.06; G.add(vane);
  return shadowed(G);
}
