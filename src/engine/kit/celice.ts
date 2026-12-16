// Cel-shaded ice that is built to be inked from its own mesh.
// The old berg drew its ink from three different places (a normal-edge post pass, a thresholded edge list, an inverted-hull outline) while the
// tone bands came from a fourth (a per-facet hash), so strokes ended in mid-air on flat colour and big faces had no outline at all.
// Here every triangle is grouped into planar facet patches (region growing on the normal), each patch gets ONE normal and ONE tone, and the ink
// is drawn inside the fragment shader along the patch borders only (barycentric distance, constant screen width). The lines can only ever sit
// on an edge between two different tones, they close up into loops, and nothing is drawn from another mesh.
import * as THREE from 'three';

export interface FacetOpts {
  /** max angle (degrees) between a triangle and the seed triangle of its patch */
  angle?: number;
  /** patches smaller than this share of the total area are merged into their most similar neighbour */
  minArea?: number;
  /** silhouette roughness (fraction of the bounding diagonal) */
  rough?: number;
}

/** edge attribute: 0.01 = no crease ink (a shallow seam, only a tone step), otherwise 0.01 + the ink share of a structural crease */
function creaseValue(dihedralDeg: number): number {
  if (dihedralDeg < 20) return 0.01;
  const k = Math.min(1, (dihedralDeg - 20) / 36);
  return 0.01 + 0.58 + 0.42 * k * k * (3 - 2 * k);
}

/** group the triangles of a (non-indexed or indexed) geometry into planar patches; returns a non-indexed geometry with patch normals, barycentrics and border flags */
export function facetPatches(src: THREE.BufferGeometry, o: FacetOpts = {}): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nT = Math.floor(pos.count / 3);
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const diag = bb.max.distanceTo(bb.min) || 1;
  const q = 1e-5 * diag;
  const vid = new Map<string, number>();
  const vi = new Int32Array(nT * 3);
  for (let i = 0; i < nT * 3; i++) {
    const k = `${Math.round(pos.getX(i) / q)},${Math.round(pos.getY(i) / q)},${Math.round(pos.getZ(i) / q)}`;
    let id = vid.get(k);
    if (id === undefined) { id = vid.size; vid.set(k, id); }
    vi[i] = id;
  }
  const nrm: THREE.Vector3[] = [], area = new Float32Array(nT);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < nT; t++) {
    a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    area[t] = n.length() * 0.5;
    nrm.push(n.normalize());
  }
  const edgeTris = new Map<number, number[]>();
  const ek = (u: number, v: number) => (u < v ? u * 4194304 + v : v * 4194304 + u);
  for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) {
    const k = ek(vi[t * 3 + e], vi[t * 3 + (e + 1) % 3]);
    const l = edgeTris.get(k);
    if (l) l.push(t); else edgeTris.set(k, [t]);
  }
  const nb = (t: number) => {
    const out: number[] = [];
    for (let e = 0; e < 3; e++) for (const o2 of edgeTris.get(ek(vi[t * 3 + e], vi[t * 3 + (e + 1) % 3]))!) if (o2 !== t) out.push(o2);
    return out;
  };
  const cosA = Math.cos(((o.angle ?? 16) * Math.PI) / 180);
  const cl = new Int32Array(nT).fill(-1);
  // seeds: biggest triangles first so patches grow from solid faces
  const order = Array.from({ length: nT }, (_, i) => i).sort((p, r) => area[r] - area[p]);
  let nC = 0;
  for (const s of order) {
    if (cl[s] >= 0) continue;
    cl[s] = nC;
    const st = [s];
    while (st.length) {
      const t = st.pop()!;
      for (const u of nb(t)) if (cl[u] < 0 && nrm[u].dot(nrm[s]) > cosA) { cl[u] = nC; st.push(u); }
    }
    nC++;
  }
  // merge tiny patches
  let total = 0;
  for (let t = 0; t < nT; t++) total += area[t];
  const minA = (o.minArea ?? 0.004) * total;
  for (let pass = 0; pass < 4; pass++) {
    const ca = new Float32Array(nC), cn: THREE.Vector3[] = Array.from({ length: nC }, () => new THREE.Vector3());
    for (let t = 0; t < nT; t++) { ca[cl[t]] += area[t]; cn[cl[t]].addScaledVector(nrm[t], area[t]); }
    cn.forEach((v) => v.normalize());
    let changed = false;
    const idx = Array.from({ length: nC }, (_, i) => i).filter((i) => ca[i] > 0 && ca[i] < minA).sort((p, r) => ca[p] - ca[r]);
    const remap = new Map<number, number>();
    const find = (c0: number) => { while (remap.has(c0)) c0 = remap.get(c0)!; return c0; };
    const members = new Map<number, number[]>();
    for (let t = 0; t < nT; t++) { const l = members.get(cl[t]); if (l) l.push(t); else members.set(cl[t], [t]); }
    for (const c0 of idx) {
      if (remap.has(c0)) continue;
      let best = -1, bd = -2;
      for (const t of members.get(c0) ?? []) {
        for (const u of nb(t)) { const cu = find(cl[u]); if (cu !== c0) { const d = cn[c0].dot(cn[cu]); if (d > bd) { bd = d; best = cu; } } }
      }
      if (best >= 0 && best !== c0) { remap.set(c0, best); members.set(best, (members.get(best) ?? []).concat(members.get(c0) ?? [])); changed = true; }
    }
    if (!changed) break;
    for (let t = 0; t < nT; t++) cl[t] = find(cl[t]);
  }
  // compact ids and area-weighted patch normals
  const ids = new Map<number, number>();
  for (let t = 0; t < nT; t++) if (!ids.has(cl[t])) ids.set(cl[t], ids.size);
  const pn: THREE.Vector3[] = Array.from({ length: ids.size }, () => new THREE.Vector3());
  for (let t = 0; t < nT; t++) pn[ids.get(cl[t])!].addScaledVector(nrm[t], area[t]);
  pn.forEach((v) => v.normalize());
  const N = new Float32Array(nT * 9), B = new Float32Array(nT * 9), E = new Float32Array(nT * 9), I = new Float32Array(nT * 3), INK = new Float32Array(nT * 3).fill(1);
  const NB = [new Float32Array(nT * 9), new Float32Array(nT * 9), new Float32Array(nT * 9)];
  for (let t = 0; t < nT; t++) {
    const id = ids.get(cl[t])!;
    const flags = [0, 0, 0]; // edge k is opposite vertex k: between vertices k+1 and k+2
    const nbn = [pn[id], pn[id], pn[id]];
    for (let k = 0; k < 3; k++) {
      const others = edgeTris.get(ek(vi[t * 3 + (k + 1) % 3], vi[t * 3 + (k + 2) % 3]))!.filter((u) => u !== t);
      const diff = others.find((u) => ids.get(cl[u]) !== id);
      if (others.length === 0 || diff !== undefined) {
        flags[k] = creaseValue(diff === undefined ? 90 : (Math.acos(Math.max(-1, Math.min(1, pn[id].dot(pn[ids.get(cl[diff])!])))) * 180) / Math.PI);
        if (diff !== undefined) nbn[k] = pn[ids.get(cl[diff])!];
      }
    }
    for (let v = 0; v < 3; v++) {
      const o9 = t * 9 + v * 3;
      N[o9] = pn[id].x; N[o9 + 1] = pn[id].y; N[o9 + 2] = pn[id].z;
      B[o9 + v] = 1;
      E[o9] = flags[0]; E[o9 + 1] = flags[1]; E[o9 + 2] = flags[2];
      for (let k = 0; k < 3; k++) { NB[k][o9] = nbn[k].x; NB[k][o9 + 1] = nbn[k].y; NB[k][o9 + 2] = nbn[k].z; }
      I[t * 3 + v] = id + 1;
    }
  }
  if (o.rough) {
    // irregular silhouette: shared vertices are pushed along their own direction by a hash; normals stay the patch normals, so shading and ink are unchanged
    const cen = new THREE.Vector3(); g.boundingBox!.getCenter(cen);
    const disp = new Map<number, THREE.Vector3>();
    const v3 = new THREE.Vector3();
    for (let i = 0; i < nT * 3; i++) {
      let d = disp.get(vi[i]);
      if (!d) {
        const k = vi[i];
        const hh = (a2: number) => { const x = Math.sin(k * 12.9898 + a2 * 78.233) * 43758.5453; return x - Math.floor(x); };
        d = v3.fromBufferAttribute(pos, i).clone().sub(cen).normalize().multiplyScalar((hh(1) - 0.35) * o.rough * diag);
        d.x += (hh(2) - 0.5) * 0.5 * o.rough * diag; d.z += (hh(3) - 0.5) * 0.5 * o.rough * diag;
        disp.set(k, d);
      }
      pos.setXYZ(i, pos.getX(i) + d.x, pos.getY(i) + d.y * 0.6, pos.getZ(i) + d.z);
    }
    pos.needsUpdate = true;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('aBary', new THREE.BufferAttribute(B, 3));
  g.setAttribute('aEdge', new THREE.BufferAttribute(E, 3));
  g.setAttribute('aId', new THREE.BufferAttribute(I, 1));
  g.setAttribute('aInk', new THREE.BufferAttribute(INK, 1));
  g.setAttribute('aPar', new THREE.BufferAttribute(I, 1));
  for (let k = 0; k < 3; k++) g.setAttribute('aNb' + k, new THREE.BufferAttribute(NB[k], 3));
  g.userData.patches = ids.size;
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// crystal chunks: an irregular convex block of ice built by cutting a polytope with random planes (every cut is one planar facet), then
// small chips knocked off its corners and narrow bevels along its strongest edges. Lobes can be merged into one jagged mass, and big facets
// can be crumpled into smaller tilted ones.
// ---------------------------------------------------------------------------------------------------------------------------------
export interface CrystalOpts {
  seed: number;
  /** half extents of the block */
  size: [number, number, number];
  /** number of main facets */
  cuts?: number;
  /** corners knocked off */
  chips?: number;
  /** edges bevelled */
  bevels?: number;
  /** share of the main cuts facing upward (a sloped crown) */
  up?: number;
  /** a flat base plane at this fraction of the height (-1..0), e.g. -0.62 sits on a table */
  base?: number;
  /** a plane pressed against something: normal (unit space) and distance, e.g. a hull */
  press?: { n: [number, number, number]; d: number };
  /** centre offset of the lobe */
  at?: [number, number, number];
  /** 0..1 how elongated the cuts are along y (spires) */
  spire?: number;
  /** break every facet larger than this area (world units squared) into smaller, slightly tilted facets: a crumpled crystal surface */
  sub?: { area: number; amp: number };
}
interface CFace { pts: THREE.Vector3[]; kind: number; lobe: number; n?: THREE.Vector3; par?: number }
function mulberry(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function clipFaces(faces: CFace[], n: THREE.Vector3, d: number, kind: number, lobe: number): CFace[] {
  const eps = 1e-6, out: CFace[] = [], cut: THREE.Vector3[] = [];
  for (const f of faces) {
    const P = f.pts, res: THREE.Vector3[] = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const da = a.dot(n) - d, db = b.dot(n) - d;
      if (da <= eps) res.push(a);
      if (Math.abs(da) <= eps) cut.push(a);
      else if ((da < -eps && db > eps) || (da > eps && db < -eps)) { const p = a.clone().lerp(b, da / (da - db)); res.push(p); cut.push(p); }
    }
    if (res.length >= 3) out.push({ pts: res, kind: f.kind, lobe: f.lobe });
  }
  const uq: THREE.Vector3[] = [];
  for (const c of cut) if (!uq.some((u) => u.distanceToSquared(c) < 1e-8)) uq.push(c);
  if (uq.length >= 3) {
    const cen = new THREE.Vector3(); uq.forEach((u) => cen.add(u)); cen.multiplyScalar(1 / uq.length);
    const ax = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const bu = new THREE.Vector3().crossVectors(n, ax).normalize(), bv = new THREE.Vector3().crossVectors(n, bu);
    const ang = (p: THREE.Vector3) => { const r = p.clone().sub(cen); return Math.atan2(r.dot(bv), r.dot(bu)); };
    uq.sort((p, q) => ang(p) - ang(q));
    out.push({ pts: uq, kind, lobe });
  }
  return out;
}
const faceNormal = (P: THREE.Vector3[]) => {
  const n = new THREE.Vector3();
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y); }
  return n.normalize();
};
const polyArea = (P: THREE.Vector3[]) => { const c = new THREE.Vector3(); for (let i = 1; i + 1 < P.length; i++) c.add(P[i].clone().sub(P[0]).cross(P[i + 1].clone().sub(P[0]))); return c.length() * 0.5; };
const edgeKey = (a: THREE.Vector3, b: THREE.Vector3) => {
  const q = (p: THREE.Vector3) => `${Math.round(p.x * 2e3)},${Math.round(p.y * 2e3)},${Math.round(p.z * 2e3)}`;
  const ka = q(a), kb = q(b);
  return ka < kb ? ka + '|' + kb : kb + '|' + ka;
};
/** Bowyer-Watson Delaunay triangulation of 2D points (the hull of the points is covered, indices into the input) */
function delaunay2(pts: number[][]): [number, number, number][] {
  const n = pts.length;
  let minx = 1e18, maxx = -1e18, miny = 1e18, maxy = -1e18;
  for (const [x, y] of pts) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
  const d = Math.max(maxx - minx, maxy - miny) * 20 + 1, cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
  const P = pts.concat([[cx - d, cy - d], [cx + d, cy - d], [cx, cy + d]]);
  let tris: [number, number, number][] = [[n, n + 1, n + 2]];
  const circ = (t: [number, number, number], x: number, y: number) => {
    const [ax, ay] = P[t[0]], [bx, by] = P[t[1]], [cx2, cy2] = P[t[2]];
    const adx = ax - x, ady = ay - y, bdx = bx - x, bdy = by - y, cdx = cx2 - x, cdy = cy2 - y;
    const det = (adx * adx + ady * ady) * (bdx * cdy - cdx * bdy) - (bdx * bdx + bdy * bdy) * (adx * cdy - cdx * ady) + (cdx * cdx + cdy * cdy) * (adx * bdy - bdx * ady);
    const orient = (bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax);
    return orient > 0 ? det > 0 : det < 0;
  };
  for (let i = 0; i < n; i++) {
    const [x, y] = P[i];
    const bad = tris.filter((t) => circ(t, x, y));
    const cnt = new Map<string, [number, number]>();
    for (const t of bad) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3]; const k = a < b ? a + '_' + b : b + '_' + a; if (cnt.has(k)) cnt.delete(k); else cnt.set(k, [a, b]); }
    tris = tris.filter((t) => !bad.includes(t));
    for (const [a, b] of cnt.values()) tris.push([a, b, i]);
  }
  return tris.filter((t) => t[0] < n && t[1] < n && t[2] < n);
}
/** the faces of one lobe (unit space, then scaled and moved) */
function crystalFaces(o: CrystalOpts, lobe: number): CFace[] {
  const r = mulberry(o.seed);
  const B = 4;
  const sq = (c: number[]) => new THREE.Vector3(c[0] * B, c[1] * B, c[2] * B);
  const cube = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map(sq);
  const quad = (a: number, b: number, c: number, d: number) => ({ pts: [cube[a], cube[b], cube[c], cube[d]], kind: 0, lobe });
  let faces: CFace[] = [quad(0, 3, 2, 1), quad(4, 5, 6, 7), quad(0, 1, 5, 4), quad(3, 7, 6, 2), quad(0, 4, 7, 3), quad(1, 2, 6, 5)];
  const nC = o.cuts ?? 14, nUp = Math.round(nC * (o.up ?? 0.4));
  const phase = r() * 6.28;
  for (let i = 0; i < nC; i++) {
    const up = i < nUp;
    const a = phase + (i * 2.399963) + (r() - 0.5) * 0.6; // golden-angle spread, jittered
    const el = up ? 0.25 + r() * 0.8 + (o.spire ?? 0) * 0.3 : -0.55 + r() * 0.95;
    const n = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize();
    faces = clipFaces(faces, n, 0.70 + r() * 0.30, 0, lobe);
  }
  if (o.base !== undefined) faces = clipFaces(faces, new THREE.Vector3(0, -1, 0), -o.base, 0, lobe);
  if (o.press) faces = clipFaces(faces, new THREE.Vector3(...o.press.n).normalize(), o.press.d, 0, lobe);
  // chips: knock corners off with small planes
  const verts = () => { const m: THREE.Vector3[] = []; for (const f of faces) for (const p of f.pts) if (!m.some((q) => q.distanceToSquared(p) < 1e-8)) m.push(p); return m; };
  for (let i = 0; i < (o.chips ?? 0); i++) {
    const vs = verts();
    const v = vs[Math.floor(r() * vs.length)];
    const n = v.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.5)).normalize();
    faces = clipFaces(faces, n, v.dot(n) - (0.07 + r() * 0.12), 1, lobe);
  }
  // bevels: narrow planes along some edges, half way between the two neighbouring faces
  if (o.bevels) {
    const edges = new Map<string, { a: THREE.Vector3; b: THREE.Vector3; n: THREE.Vector3[] }>();
    for (const f of faces) {
      if (f.kind !== 0) continue;
      const fn = faceNormal(f.pts);
      for (let i = 0; i < f.pts.length; i++) {
        const a = f.pts[i], b = f.pts[(i + 1) % f.pts.length];
        const k = edgeKey(a, b);
        const e = edges.get(k) ?? { a, b, n: [] };
        e.n.push(fn); edges.set(k, e);
      }
    }
    const list = [...edges.values()].filter((e) => e.n.length === 2 && e.a.distanceTo(e.b) > 0.28);
    list.sort((x, y) => x.n[0].dot(x.n[1]) - y.n[0].dot(y.n[1])); // the sharpest creases first
    const pick = list.slice(0, Math.min(list.length, o.bevels * 2)).filter(() => r() < 0.5).slice(0, o.bevels);
    for (const e of pick) {
      const n = e.n[0].clone().add(e.n[1]).normalize();
      const m = e.a.clone().add(e.b).multiplyScalar(0.5);
      faces = clipFaces(faces, n, m.dot(n) - (0.035 + r() * 0.04), 2, lobe);
    }
  }
  // anisotropic scale, then centre offset (planes stay planes)
  const at = o.at ?? [0, 0, 0];
  for (const f of faces) f.pts = f.pts.map((p) => new THREE.Vector3(p.x * o.size[0] + at[0], p.y * o.size[1] + at[1], p.z * o.size[2] + at[2]));
  return faces;
}
/** merge lobes into one geometry with patch normals, barycentrics, crease-weighted border flags, neighbour normals and per-patch ink scale */
export function crystalCluster(lobes: CrystalOpts[]): THREE.BufferGeometry {
  const raw: CFace[] = [];
  lobes.forEach((o, i) => raw.push(...crystalFaces(o, i)));
  // orient every polygon outward from its lobe centre
  const lc: THREE.Vector3[] = lobes.map(() => new THREE.Vector3());
  const lcount = lobes.map(() => 0);
  for (const f of raw) for (const p of f.pts) { lc[f.lobe].add(p); lcount[f.lobe]++; }
  lc.forEach((c, i) => c.multiplyScalar(1 / Math.max(1, lcount[i])));
  for (const f of raw) {
    let n = faceNormal(f.pts);
    const cen = new THREE.Vector3(); f.pts.forEach((p) => cen.add(p)); cen.multiplyScalar(1 / f.pts.length);
    if (n.dot(cen.sub(lc[f.lobe])) < 0) { f.pts.reverse(); n = n.negate(); }
    f.n = n;
  }
  // crumple big facets: scatter jittered interior points over a facet, triangulate (Delaunay), lift the interior points off the plane by a random amount:
  // the slab turns into irregular tilted triangles that share the facet's border (no T-junctions), like broken ice
  // long edges get extra collinear points (the same ones on both faces that share the edge), so the triangulation of a thin facet has no skinny
  // 70 m triangles and neighbouring facets still meet vertex to vertex
  const edgeSplit = (P: THREE.Vector3[], sp: number) => {
    const out2: THREE.Vector3[] = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      out2.push(a);
      const len = a.distanceTo(b), k = Math.floor(len / sp);
      if (k < 1) continue;
      const qa = `${Math.round(a.x * 2e3)},${Math.round(a.y * 2e3)},${Math.round(a.z * 2e3)}`, qb = `${Math.round(b.x * 2e3)},${Math.round(b.y * 2e3)},${Math.round(b.z * 2e3)}`;
      const s0 = qa < qb ? a : b, s1 = qa < qb ? b : a;
      const mid: THREE.Vector3[] = [];
      for (let j = 1; j <= k; j++) mid.push(s0.clone().lerp(s1, j / (k + 1)));
      if (qa >= qb) mid.reverse();
      out2.push(...mid);
    }
    return out2;
  };
  for (const f of raw) { const sb = lobes[f.lobe].sub; if (sb) f.pts = edgeSplit(f.pts, Math.sqrt(sb.area) * 1.2); }
  const rs = mulberry(97);
  const faces: CFace[] = [];
  const crumple = (f: CFace, sp: number, amp: number) => {
    const P = f.pts, n = f.n!;
    if (polyArea(P) < sp * sp * 1.6) { faces.push(f); return; }
    const o0 = P[0];
    // the long axis of the facet is the grid's first axis, so thin strips still get interior points
    let li = 0, ll = -1;
    for (let i = 0; i < P.length; i++) { const l = P[i].distanceToSquared(P[(i + 1) % P.length]); if (l > ll) { ll = l; li = i; } }
    const u = P[(li + 1) % P.length].clone().sub(P[li]).normalize(), v = new THREE.Vector3().crossVectors(n, u);
    const to2 = (p: THREE.Vector3) => { const d = p.clone().sub(o0); return [d.dot(u), d.dot(v)]; };
    const poly = P.map(to2);
    const m = P.length;
    let area2 = 0; for (let i = 0; i < m; i++) { const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % m]; area2 += ax * by - bx * ay; }
    const sgn = area2 >= 0 ? -1 : 1;
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (const [x, y] of poly) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    const nu = Math.max(1, Math.round((maxx - minx) / sp)), nv = Math.max(1, Math.round((maxy - miny) / sp));
    const su = (maxx - minx) / nu, sv = (maxy - miny) / nv;
    const mg = Math.min(sp * 0.42, 0.22 * Math.min(maxx - minx, maxy - miny));
    const insideS = (x: number, y: number) => { for (let i = 0; i < m; i++) { const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % m]; const ex = bx - ax, ey = by - ay; const l = Math.hypot(ex, ey) || 1; if (sgn * (((x - ax) * ey - (y - ay) * ex) / l) < mg) return false; } return true; };
    const pts2: number[][] = poly.map((q) => q.slice());
    const z: number[] = P.map(() => 0);
    for (let iu = 0; iu < nu; iu++) for (let iv = 0; iv < nv; iv++) {
      const x = minx + (iu + 0.5 + (rs() - 0.5) * 0.7) * su, y = miny + (iv + 0.5 + (rs() - 0.5) * 0.7) * sv;
      if (insideS(x, y)) { pts2.push([x, y]); z.push((rs() - 0.5) * 2 * amp * Math.min(sp, Math.max(su, sv))); }
    }
    if (pts2.length === m) { // no grid point fitted (a thin sliver): the centroid is always inside
      let cx = 0, cy = 0; for (const [x, y] of poly) { cx += x / m; cy += y / m; }
      pts2.push([cx, cy]); z.push((rs() - 0.5) * 2 * amp * Math.min(sp, Math.sqrt(polyArea(P))));
    }
    for (const [i, j, k] of delaunay2(pts2)) {
      const to3 = (q: number) => (q < m ? P[q].clone() : o0.clone().addScaledVector(u, pts2[q][0]).addScaledVector(v, pts2[q][1]).addScaledVector(n, z[q]));
      let T3 = [to3(i), to3(j), to3(k)];
      let tn = faceNormal(T3);
      if (tn.dot(n) < 0) { T3 = [T3[0], T3[2], T3[1]]; tn = tn.negate(); }
      faces.push({ pts: T3, kind: f.kind, lobe: f.lobe, n: tn, par: f.par });
    }
  };
  for (const f of raw) {
    const sub = lobes[f.lobe].sub;
    if (sub) crumple(f, Math.sqrt(sub.area), sub.amp); else faces.push(f);
  }
  const fn = faces.map((f) => f.n!);
  const em = new Map<string, number[]>();
  faces.forEach((f, fi) => f.pts.forEach((a, i) => {
    const k = edgeKey(a, f.pts[(i + 1) % f.pts.length]);
    const l = em.get(k); if (l) l.push(fi); else em.set(k, [fi]);
  }));
  const pos: number[] = [], nor: number[] = [], bar: number[] = [], edg: number[] = [], idd: number[] = [], ink: number[] = [], par: number[] = [];
  const nb: number[][] = [[], [], []];
  const inkScale = [1, 0.55, 0.4];
  faces.forEach((f, fi) => {
    const P = f.pts, n = fn[fi];
    const edgeInfo = (i: number) => { // edge between P[i] and P[i+1]
      const other = (em.get(edgeKey(P[i], P[(i + 1) % P.length])) ?? []).find((u) => u !== fi);
      if (other === undefined) return { v: creaseValue(90), nn: n };
      const dih = (Math.acos(Math.max(-1, Math.min(1, n.dot(fn[other])))) * 180) / Math.PI;
      return { v: creaseValue(dih), nn: fn[other] };
    };
    for (let i = 1; i + 1 < P.length; i++) {
      const tri = [P[0], P[i], P[i + 1]];
      // edge k is opposite vertex k: edge0 = (P[i],P[i+1]) always a border; edge1 = (P[i+1],P[0]) a border if i+1 is last; edge2 = (P[0],P[i]) a border if i == 1
      const es = [edgeInfo(i), i + 1 === P.length - 1 ? edgeInfo(P.length - 1) : null, i === 1 ? edgeInfo(0) : null];
      for (let v = 0; v < 3; v++) {
        pos.push(tri[v].x, tri[v].y, tri[v].z); nor.push(n.x, n.y, n.z);
        bar.push(v === 0 ? 1 : 0, v === 1 ? 1 : 0, v === 2 ? 1 : 0);
        for (let k = 0; k < 3; k++) edg.push(es[k] ? es[k]!.v : 0);
        for (let k = 0; k < 3; k++) { const nn = es[k] ? es[k]!.nn : n; nb[k].push(nn.x, nn.y, nn.z); }
        idd.push(fi + 1);
        par.push(f.par ?? fi + 1);
        ink.push(inkScale[f.kind]);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aBary', new THREE.Float32BufferAttribute(bar, 3));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edg, 3));
  g.setAttribute('aId', new THREE.Float32BufferAttribute(idd, 1));
  g.setAttribute('aInk', new THREE.Float32BufferAttribute(ink, 1));
  g.setAttribute('aPar', new THREE.Float32BufferAttribute(par, 1));
  for (let k = 0; k < 3; k++) g.setAttribute('aNb' + k, new THREE.Float32BufferAttribute(nb[k], 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.patches = faces.length;
  return g;
}
export const crystalChunk = (o: CrystalOpts) => crystalCluster([o]);

/** a whole berg: a faceted main mass, a crown of jagged spires, ragged shelves at the waterline; size = [width, height, depth] of the berg as the film uses it */
export function crystalBerg(size: [number, number, number], seed: number): THREE.BufferGeometry {
  const [sx, sy, sz] = size;
  const r = mulberry(seed * 31 + 7);
  const big = Math.max(sx, sz);
  const sub = { area: big * big * 0.0032, amp: 0.3 };
  const lobes: CrystalOpts[] = [{ seed: seed * 7 + 1, size: [0.85 * sx, 0.5 * sy, 0.78 * sz], at: [0, 0.08 * sy, 0], cuts: 26, up: 0.45, chips: 14, bevels: 14, sub }];
  // spires: a jagged crown, taller toward the middle
  const nS = 7;
  for (let i = 0; i < nS; i++) {
    const a = (i / nS) * Math.PI * 2 + r() * 0.8;
    const rad = 0.12 + 0.42 * r();
    const h = 0.30 + 0.18 * (1 - rad) + 0.08 * r();
    lobes.push({ seed: seed * 13 + i * 5 + 3, size: [(0.17 + 0.12 * r()) * sx, (0.20 + 0.10 * r()) * sy, (0.17 + 0.12 * r()) * sz], at: [Math.cos(a) * rad * 0.7 * sx, h * sy, Math.sin(a) * rad * 0.7 * sz], cuts: 13, up: 0.65, spire: 1, chips: 5, bevels: 4, sub });
  }
  // ragged shelves at the waterline
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.5 + r() * 0.6;
    lobes.push({ seed: seed * 17 + i * 3 + 1, size: [(0.26 + 0.10 * r()) * sx, 0.13 * sy, (0.26 + 0.10 * r()) * sz], at: [Math.cos(a) * 0.55 * sx, -0.02 * sy, Math.sin(a) * 0.55 * sz], cuts: 11, up: 0.5, chips: 4, bevels: 3, sub });
  }
  return crystalCluster(lobes);
}

export const CEL_ICE_VERT = /* glsl */ `
attribute vec3 aBary; attribute vec3 aEdge; attribute float aId; attribute float aPar; attribute float aInk; attribute vec3 aNb0; attribute vec3 aNb1; attribute vec3 aNb2;
varying vec3 vWP; varying vec3 vFN; varying vec3 vBary; varying vec3 vEdge; varying float vId; varying float vPar; varying float vInk; varying vec3 vNb0; varying vec3 vNb1; varying vec3 vNb2;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWP = wp.xyz;
  mat3 nm = mat3(modelMatrix);
  vFN = nm * normal; // one normal per patch
  vNb0 = nm * aNb0; vNb1 = nm * aNb1; vNb2 = nm * aNb2;
  vBary = aBary; vEdge = aEdge; vId = aId; vPar = aPar; vInk = aInk;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

/** the fragment shader; `sky` is GLSL that defines horizonAt(vec3) (or an empty string), `hazeUniforms` declares what it needs */
export function celIceFrag(sky: string, withHaze: boolean) {
  return /* glsl */ `
uniform float uNight; uniform float uClipY; uniform float uLevel; uniform float uSnow; uniform float uSnowY; uniform float uHeight;
uniform float uInkPx; uniform float uBevelPx; uniform vec3 uInkCol; uniform vec3 uKeyDir; uniform vec3 uBounce; uniform float uFoam; uniform vec3 uTint; uniform float uBias;
${sky}
varying vec3 vWP; varying vec3 vFN; varying vec3 vBary; varying vec3 vEdge; varying float vId; varying float vPar; varying float vInk; varying vec3 vNb0; varying vec3 vNb1; varying vec3 vNb2;
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  if (vWP.y < uClipY) discard;
  vec3 V = normalize(cameraPosition - vWP);
  vec3 N = normalize(vFN);
  vec3 L = normalize(uKeyDir);
  float dist = length(cameraPosition - vWP);
  float depth = max(uLevel - vWP.y, 0.0);
  float hn = clamp((vWP.y - uLevel) / max(uHeight, 1.0), 0.0, 1.0);
  float hvO = h11(floor(vId + 0.5)), hvP = h11(floor(vPar + 0.5) * 1.7 + 3.0);
  float hv = clamp(0.5 + (hvP - 0.5) * 0.80 + (hvO - 0.5) * 0.36, 0.0, 1.0);
  // tone: the facing against the key light decides the side (sun side vs a darker blue shade side); each facet's own hash moves it up or down a step, so neighbours differ
  float ndl = dot(N, L);
  float sunSide = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
  float lit = clamp(uBias + sunSide * 0.62 + (hv - 0.5) * 0.66 + 0.06 - 0.10 * (1.0 - hn) + 0.04 * N.y, 0.0, 0.999);
  // six cel tones: deep cyan shadow, cyan, lilac, pale blue, white, warm white (night: moonlit blues)
  vec3 t0 = mix(vec3(0.20, 0.42, 0.78), vec3(0.04, 0.07, 0.32), uNight);
  vec3 t1 = mix(vec3(0.34, 0.64, 0.92), vec3(0.09, 0.17, 0.52), uNight);
  vec3 t2 = mix(vec3(0.62, 0.66, 0.95), vec3(0.20, 0.28, 0.72), uNight);
  vec3 t3 = mix(vec3(0.78, 0.92, 1.00), vec3(0.34, 0.52, 0.90), uNight);
  vec3 t4 = mix(vec3(0.95, 0.985, 1.00), vec3(0.58, 0.78, 1.00), uNight);
  vec3 t5 = mix(vec3(1.00, 0.97, 0.93), vec3(0.78, 0.90, 1.00), uNight);
  float band = floor(lit * 6.0);
  vec3 col = band < 0.5 ? t0 : band < 1.5 ? t1 : band < 2.5 ? t2 : band < 3.5 ? t3 : band < 4.5 ? t4 : t5;
  // translucency: facets looking straight into the block read a little deeper and more saturated, grazing ones go pale and glassy
  float nv = clamp(dot(N, V), 0.0, 1.0);
  col = mix(col, col * vec3(0.84, 0.95, 1.04), 0.45 * pow(nv, 1.4) * (1.0 - uNight * 0.5));
  col += vec3(0.50, 0.78, 1.0) * pow(1.0 - nv, 3.0) * 0.14;
  // a soft gradient inside the facet (darker toward the base), bounce light from what the ice stands on
  col *= 0.93 + 0.12 * hn + 0.04 * sin(vWP.y * 0.35 + hv * 6.0);
  col += uBounce * clamp(0.5 - N.y * 0.5, 0.0, 1.0) * (1.0 - hn) * 0.55;
  float sunFace = smoothstep(0.55, 0.9, ndl) * (1.0 - uNight);
  col = mix(col, vec3(1.0, 0.84, 0.74), sunFace * 0.22);
  // snow: an irregular cap that keeps the facet's own shade (cooler lilac in the shadow, white in the sun)
  float sn = sin(vWP.x * 0.21 + vWP.z * 0.13) * 0.7 + sin(vWP.x * 0.47 - vWP.z * 0.31 + 1.3) * 0.5;
  float cf = (vWP.y - uSnowY) / max(uHeight, 1.0) + 0.07 * sn;
  float cap = step(0.0, cf) * step(0.45, N.y) * uSnow;
  vec3 snowLit = mix(vec3(0.99, 0.995, 1.0), vec3(0.70, 0.84, 1.0), uNight);
  vec3 snowShade = mix(vec3(0.70, 0.74, 0.96), vec3(0.30, 0.42, 0.82), uNight);
  vec3 snowCol = mix(snowShade, snowLit, smoothstep(0.35, 0.70, sunSide + (hv - 0.5) * 0.22));
  col = mix(col, snowCol, cap * 0.9);
  float capEdge = (1.0 - smoothstep(0.0, 1.0, abs(cf) / max(fwidth(cf) * uInkPx * 1.1, 1e-5))) * step(0.45, N.y) * uSnow * 0.5;
  // translucent base: the ice turns deeper aqua toward the water
  col = mix(col, mix(vec3(0.16, 0.56, 0.84), vec3(0.06, 0.24, 0.62), uNight), (1.0 - smoothstep(0.0, 0.12, hn)) * 0.6 * step(-5e4, uLevel));
  // below the water: flat aqua, darker with depth in two steps, no ink
  float under = step(0.0, depth - 0.01);
  vec3 shelf = (depth > 4.0 ? vec3(0.10, 0.42, 0.76) : vec3(0.30, 0.78, 0.94)) * mix(1.0, 0.55, uNight);
  col = mix(col, shelf, 0.88 * under);
  col *= uTint;
  // ink: only on the silhouette and on strong creases. A facet looks at the facet across each of its borders: opposite sides of the view = silhouette.
  vec3 fw = max(fwidth(vBary), vec3(1e-6));
  vec3 dpx = vBary / fw;
  float hw = uInkPx * 0.5;
  float tsz = 0.333 / max(max(fw.x, fw.y), fw.z); // roughly the inner radius of this triangle in pixels: tiny facets keep their tone steps but lose their crease ink
  float cfade = smoothstep(7.0, 22.0, tsz);
  float sil0 = step(dot(N, V) * dot(normalize(vNb0), V), 0.0);
  float sil1 = step(dot(N, V) * dot(normalize(vNb1), V), 0.0);
  float sil2 = step(dot(N, V) * dot(normalize(vNb2), V), 0.0);
  float c0 = vEdge.x - 0.01, c1 = vEdge.y - 0.01, c2 = vEdge.z - 0.01;
  // per edge: the distance to the border minus the half width this border is allowed
  float e0 = 1e4, e1 = 1e4, e2 = 1e4;
  float w0 = (sil0 > 0.5 ? 1.75 : (c0 > 0.1 ? c0 * 0.95 * cfade : 0.0)) * vInk;
  float w1 = (sil1 > 0.5 ? 1.75 : (c1 > 0.1 ? c1 * 0.95 * cfade : 0.0)) * vInk;
  float w2 = (sil2 > 0.5 ? 1.75 : (c2 > 0.1 ? c2 * 0.95 * cfade : 0.0)) * vInk;
  if (vEdge.x > 0.005 && w0 > 0.0) e0 = dpx.x - hw * w0;
  if (vEdge.y > 0.005 && w1 > 0.0) e1 = dpx.y - hw * w1;
  if (vEdge.z > 0.005 && w2 > 0.0) e2 = dpx.z - hw * w2;
  float eMin = min(e0, min(e1, e2));
  float ink = 1.0 - smoothstep(-0.7, 0.7, eMin);
  // bevel: a pale strip inside strong creases
  float dB = 1e4;
  if (vEdge.x > 0.005 && c0 > 0.1) dB = min(dB, dpx.x);
  if (vEdge.y > 0.005 && c1 > 0.1) dB = min(dB, dpx.y);
  if (vEdge.z > 0.005 && c2 > 0.1) dB = min(dB, dpx.z);
  float bev = (1.0 - smoothstep(hw + uBevelPx - 1.2, hw + uBevelPx, dB)) * (1.0 - ink) * cfade;
  col = mix(col, min(col * 1.18 + 0.10, vec3(1.0)), bev * 0.7 * (1.0 - under));
  col = mix(col, uInkCol, max(ink, capEdge) * (1.0 - under));
  // the waterline: a soft foam collar, ragged on top, thinning into flecks, over a darker wet band of ice just above the water
  if (uLevel > -5e4) {
    float fh = uFoam;
    float nz = vn(vWP.xz * 0.35) * 0.6 + vn(vWP.xz * 1.3) * 0.4;
    float up = vWP.y - uLevel;
    float foamTop = (0.20 + 0.55 * nz) * fh;
    float foam = 1.0 - smoothstep(foamTop * 0.45, foamTop, up + 0.25 * fh);
    float flecks = step(0.58, vn(vWP.xz * 2.6 + vec2(up * 3.0, 0.0))) * (1.0 - smoothstep(foamTop, foamTop * 1.9, up));
    float wet = (1.0 - smoothstep(0.0, 1.1 * fh, up)) * smoothstep(-0.2, 0.15, up);
    col = mix(col, col * vec3(0.78, 0.90, 1.0), wet * 0.45);
    col = mix(col, mix(vec3(0.96, 0.99, 1.0), vec3(0.66, 0.78, 0.96), uNight), clamp(foam * 0.88 + flecks * 0.55, 0.0, 1.0));
  }
  ${withHaze ? 'vec3 hz = horizonAt(-V); col = mix(col, hz, clamp(1.0 - exp(-dist * uHazeD), 0.0, 1.0) * 0.12);' : ''}
  gl_FragColor = vec4(col, 1.0);
}`;
}

/** a constant-normal material for core's normal/ink pass: the post-process must not add its own lines on the ice (the patch ink is in the shader) */
export function flatNormalMaterial() {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 1.0), side: THREE.DoubleSide });
}

/** uniforms the ice shader needs besides the exterior environment's */
export function iceUniforms(o: { night?: number; level?: number; snow?: number; snowY?: number; height?: number; inkPx?: number; bevelPx?: number; keyDir?: THREE.Vector3; bounce?: THREE.ColorRepresentation; tint?: THREE.ColorRepresentation; bias?: number; foam?: number; inkCol?: string } = {}) {
  return {
    uNight: { value: o.night ?? 0 }, uClipY: { value: -1e9 }, uLevel: { value: o.level ?? -1e5 }, uSnow: { value: o.snow ?? 0.7 }, uSnowY: { value: o.snowY ?? -1e5 }, uHeight: { value: o.height ?? 4 },
    uInkPx: { value: o.inkPx ?? 4.0 }, uBevelPx: { value: o.bevelPx ?? 6.0 }, uInkCol: { value: new THREE.Color(o.inkCol ?? '#1d1a42') },
    uKeyDir: { value: (o.keyDir ?? new THREE.Vector3(-0.35, 0.8, 0.5)).clone().normalize() },
    uBounce: { value: new THREE.Color(o.bounce ?? 0x000000) }, uFoam: { value: o.foam ?? 1 }, uTint: { value: new THREE.Color(o.tint ?? 0xffffff) }, uBias: { value: o.bias ?? 0 },
  };
}

/** standalone ice material for scenes without the exterior atmosphere (desk model, underwater, wheelhouse window) */
export function localCelIceMaterial(o: Parameters<typeof iceUniforms>[0] = {}) {
  return new THREE.ShaderMaterial({
    uniforms: iceUniforms(o),
    vertexShader: CEL_ICE_VERT,
    fragmentShader: celIceFrag('', false),
    fog: false,
  });
}
