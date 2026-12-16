// Simple cel-shaded white foam for the liner: a bow wave that curls back along both sides, a scalloped waterline strip, and a few spray blobs
// that pop at the stem. Flat white shapes with scalloped edges (the film's ink pass outlines them). A pure function of t.
import * as THREE from 'three';

function foamTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) {
    const v = y / 63; // 0 at the hull, 1 at the outer edge
    const n = 0.5 + 0.5 * Math.sin(x * 0.37 + Math.sin(x * 0.11) * 2) * Math.sin(x * 0.13 + 1.7);
    const edge = 1 - Math.pow(v, 1.6) * (0.8 + 0.5 * n);
    const a = Math.max(0, Math.min(1, edge * 1.6)) * (0.55 + 0.45 * n);
    const k = (y * 256 + x) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}
const WHITE = new THREE.MeshBasicMaterial({ color: '#f4fbff', map: foamTex(), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
const N = 36;
/** soft foam is not outlined: it writes nothing into the ink pass */
const NOINK = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });

export interface BowFoam {
  group: THREE.Group;
  update(t: number, speed?: number, stripW?: number): void;
}

/** a ribbon in the XZ plane: centre line from `pts`, half-width function w(u, t), scalloped outer edge */
function ribbon(nu: number) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array((nu + 1) * 2 * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array((nu + 1) * 2 * 2);
  for (let i = 0; i <= nu; i++) { uv[i * 4] = i * 0.5; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = i * 0.5; uv[i * 4 + 3] = 1; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const idx: number[] = [];
  for (let i = 0; i < nu; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setIndex(idx);
  const m = new THREE.Mesh(g, WHITE);
  m.frustumCulled = false;
  m.userData.normalMaterial = NOINK;
  return { mesh: m, pos, g };
}

export function makeBowFoam(len = 36, half = 2.7, bowZ = 18): BowFoam {
  const group = new THREE.Group();
  const bow: { mesh: THREE.Mesh; pos: Float32Array; g: THREE.BufferGeometry; side: number }[] = [];
  const strip: typeof bow = [];
  for (const side of [-1, 1]) {
    const r = ribbon(N);
    group.add(r.mesh);
    bow.push({ ...r, side });
    const q = ribbon(N);
    group.add(q.mesh);
    strip.push({ ...q, side });
  }
  // spray blobs at the stem
  const blobs: THREE.Mesh[] = [];
  for (let i = 0; i < 0; i++) { // the polygonal stem blobs read as hard white pebbles: removed (the soft bow wave and the smoke carry the spray)
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), WHITE);
    b.userData.normalMaterial = NOINK;
    group.add(b);
    blobs.push(b);
  }
  const y = 0.12;
  const update = (t: number, speed = 1, stripW = 1) => {
    const k = Math.min(1.4, 0.55 + 0.45 * speed);
    // bow wave: from the stem, flaring out and back; the outer edge is scalloped and rolls with t
    for (const w of bow) {
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const cx = w.side * (0.15 + (half + 1.4 * k) * Math.pow(u, 0.62));
        const cz = bowZ + 0.5 - 9.5 * k * u;
        const scal = 0.5 + 0.5 * Math.sin(u * 17 - t * 3.2 * speed + w.side);
        const width = 0.45 * (0.35 + 2.1 * k * Math.sin(Math.PI * Math.min(1, u * 1.15))) * (0.72 + 0.4 * scal);
        const a = i * 2;
        const ix = cx - w.side * 0.05; // inner edge hugs the hull
        const ox = cx + w.side * width;
        w.pos.set([ix, y + 0.02 * Math.sin(u * 9 + t * 2), cz, ox, y + 0.05 * scal, cz - 0.25 * width], a * 3);
      }
      w.g.attributes.position.needsUpdate = true;
    }
    // the waterline strip along the hull, scalloped and drifting aft
    for (const w of strip) {
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const cz = bowZ - 9 * k - u * (len - 10 * k);
        const taper = Math.min(1, u * 5) * Math.min(1, (1 - u) * 4 + 0.15);
        const scal = 0.5 + 0.5 * Math.sin(u * 40 - t * 2.4 * speed + w.side * 2);
        const width = 0.5 * (0.5 + 1.0 * scal) * taper * (0.8 + 0.3 * k) * stripW;
        const x0 = w.side * (half + 0.12);
        const a = i * 2;
        w.pos.set([x0, y, cz, x0 + w.side * width, y + 0.03, cz], a * 3);
      }
      w.g.attributes.position.needsUpdate = true;
    }
    blobs.forEach((b, i) => {
      const ph = (t * 0.9 * speed + i * 0.37) % 1;
      const side = i % 2 ? 1 : -1;
      b.position.set(side * (0.3 + ph * 1.8 * k), 0.15 + 1.0 * Math.sin(ph * Math.PI) * k, bowZ + 0.2 - ph * 2.6);
      b.scale.setScalar(Math.max(0.01, (1 - ph) * (0.2 + 0.12 * k)));
    });
  };
  update(0);
  return { group, update };
}
