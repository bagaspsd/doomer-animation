// A 1910s open touring car (Graef & Stift-like "double phaeton"): long hood, pointed brass radiator, big brass headlamps, spoked wooden
// artillery wheels with real rotation, running boards, fenders, folded canvas top, tufted leather seats, steering wheel on the RIGHT.
// Everything is a pure function of the CarPose you give pose(). Local frame: forward +z, up +y, the driver's side (right) is -x.
// Origin: on the ground below the middle of the wheelbase. Length ~4.7 m, width ~1.75 m (over the running boards 1.85 m).
import * as THREE from 'three';
import { Parts, propMat, PartMat } from '../../engine/kit/props';
import { canvasTexture } from '../../engine/paint';

type A3 = [number, number, number];
const HP = Math.PI / 2;

export interface CarLook {
  body: string; // body paint
  fender: string; // fenders / chassis
  seat: string; // leather tint (multiplies the brown fallback leather)
  top: string; // canvas top
  plate: string; // number plate text
  brass: boolean;
}
export const CAR_LOOKS: Record<'archduke' | 'police' | 'rear', CarLook> = {
  archduke: { body: '#5a1624', fender: '#17151b', seat: '#6a3a22', top: '#6a5a46', plate: 'A III 118', brass: true },
  police: { body: '#23252e', fender: '#121216', seat: '#4a2a1c', top: '#3a3a40', plate: 'A III 105', brass: true },
  rear: { body: '#2c4469', fender: '#14161c', seat: '#5a3422', top: '#58503e', plate: 'A III 131', brass: true },
};

export interface CarPose {
  x: number; z: number; yaw: number; // ground position and rotation.y (heading of the car's local +z)
  dist: number; // metres travelled (wheels turn by dist / radius)
  steer: number; // front wheel angle, radians (+ = turns left)
  bob: number; // body vertical offset, metres
  pitch: number; // body pitch, radians (+ = nose down)
  roll: number; // body roll, radians (+ = leans to the car's left)
  shakeX: number; shakeY: number; // engine shake offsets of the sprung body, metres
}

/** textured plane for plates / grilles */
function labelMat(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, rough = 0.5) {
  const tex = canvasTexture(w, h, (c) => draw(c, w, h));
  return new THREE.MeshStandardMaterial({ map: tex, roughness: rough });
}

export class Car {
  readonly group = new THREE.Group();
  readonly chassis = new THREE.Group(); // frame, axles, wheels (not shaken)
  readonly sprung = new THREE.Group(); // body, hood, seats, lamps (shakes, pitches, rolls)
  readonly frontSteer: THREE.Group[] = [];
  readonly spin: THREE.Group[] = [];
  readonly spinR: number[] = [];
  readonly lampLens: THREE.Mesh[] = [];
  /** anchors in CAR-local metres (use car.world(v) to get world positions) */
  readonly anchors = {
    driverSeat: new THREE.Vector3(-0.34, 0.74, 0.12), // seat cushion centre, right front
    driverHead: new THREE.Vector3(-0.34, 1.62, 0.02),
    passengerSeat: new THREE.Vector3(0.34, 0.74, 0.12),
    archdukeSeat: new THREE.Vector3(-0.3, 0.74, -1.0), // rear bench, right side (the driver's side)
    archdukeHead: new THREE.Vector3(-0.3, 1.62, -1.08),
    consortSeat: new THREE.Vector3(0.3, 0.74, -1.0),
    steeringWheel: new THREE.Vector3(-0.34, 1.1, 0.58),
    radiatorCap: new THREE.Vector3(0, 1.2, 2.06),
    hoodSteam: new THREE.Vector3(0, 1.12, 1.7),
    exhaust: new THREE.Vector3(-0.5, 0.3, -2.18),
    muzzleSide: new THREE.Vector3(-0.9, 1.15, -0.8), // a point just outside the right side, at seat height
  };
  readonly look: CarLook;

  constructor(look: CarLook) {
    this.look = look;
    this.group.add(this.chassis, this.sprung);
    this.buildChassis();
    this.buildBody();
    for (const o of [this.chassis, this.sprung]) o.traverse((m) => { const me = m as THREE.Mesh; if (me.isMesh) { me.castShadow = true; me.receiveShadow = true; } });
  }

  /** car-local -> world */
  world(v: THREE.Vector3, out = new THREE.Vector3()) {
    this.group.updateMatrixWorld(true);
    return out.copy(v).applyMatrix4(this.sprung.matrixWorld);
  }

  pose(p: CarPose) {
    this.group.position.set(p.x, 0, p.z);
    this.group.rotation.set(0, p.yaw, 0);
    this.sprung.position.set(p.shakeX, 0.5 * 0 + p.bob + p.shakeY, 0);
    // pitch / roll about the wheelbase centre at axle height
    this.sprung.rotation.set(p.pitch, 0, -p.roll);
    this.sprung.position.y += 0;
    this.frontSteer.forEach((g) => { g.rotation.y = p.steer; });
    this.spin.forEach((g, i) => { g.rotation.x = p.dist / this.spinR[i]; });
  }

  private wheel(r: number): THREE.Group {
    const P = new Parts();
    P.ao = null;
    const wood = '#cdb48a', tyre = '#1b1a1f';
    // hub barrel + brass cap + bolts, along x
    P.cyl(0.068, 0.068, 0.17, wood, 'oak', { r: [0, 0, HP] }, 18);
    P.lathe([[0, 0.092], [0.03, 0.092], [0.075, 0.07], [0.082, 0.05], [0.07, 0.0]], '#ffffff', 'brass', { p: [0.085, 0, 0], r: [0, 0, -HP] }, 18);
    P.lathe([[0, 0.092], [0.03, 0.092], [0.075, 0.07], [0.082, 0.05], [0.07, 0.0]], '#ffffff', 'brass', { p: [-0.085, 0, 0], r: [0, 0, HP] }, 18);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      P.sph(0.011, '#ffffff', 'steel', { p: [0.075, Math.cos(a) * 0.055, Math.sin(a) * 0.055] }, 6, 4);
    }
    // 12 spokes, tapered, in two staggered rows (artillery wheel): flat wooden blades
    const rin = 0.07, rout = r - 0.095;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const side = i % 2 ? 0.012 : -0.012;
      const ca = Math.cos(a), sa = Math.sin(a);
      P.rod([side, ca * rin, sa * rin], [side * 0.3, ca * rout, sa * rout], 0.021, wood, 'oak', 6, 0.0135);
    }
    // felloe (wooden rim), steel band and the tyre
    P.tor(r - 0.092, 0.036, '#b89a6e', 'oak', { r: [0, HP, 0] }, 40, 8);
    P.tor(r - 0.058, 0.014, '#ffffff', 'steel', { r: [0, HP, 0] }, 40, 6);
    P.tor(r - 0.05, 0.05, tyre, 'rubber', { r: [0, HP, 0] }, 44, 12);
    // tread ridges: thin rings on the tyre crown
    P.tor(r - 0.002, 0.012, '#0e0d11', 'rubber', { p: [0.026, 0, 0], r: [0, HP, 0] }, 44, 5);
    P.tor(r - 0.002, 0.012, '#0e0d11', 'rubber', { p: [-0.026, 0, 0], r: [0, HP, 0] }, 44, 5);
    return P.build();
  }

  private buildChassis() {
    const P = new Parts();
    P.ao = null;
    const F = this.look.fender;
    // frame rails + cross members + axles + differential + leaf springs
    for (const sx of [-1, 1]) {
      P.box(0.07, 0.15, 4.2, F, 'iron', { p: [sx * 0.46, 0.5, 0.0] }, 0.01);
      for (const [az, ar] of [[1.5, 1.0], [-1.6, 1.15]] as [number, number][]) {
        const pts: A3[] = [];
        for (let i = 0; i <= 8; i++) { const u = i / 8 - 0.5; pts.push([sx * 0.62, 0.465 - 0.09 * (1 - 4 * u * u) + 0.0, az + u * ar]); }
        P.tube(pts, 0.016, '#2a2630', 'iron', { segs: 16, radial: 5 });
        P.box(0.05, 0.03, ar * 0.9, '#2a2630', 'iron', { p: [sx * 0.62, 0.5, az] }, 0);
      }
    }
    for (const z of [1.95, 0.9, -0.2, -1.2, -2.05]) P.box(0.9, 0.07, 0.07, F, 'iron', { p: [0, 0.48, z] }, 0);
    P.cyl(0.032, 0.032, 1.5, '#2a2630', 'iron', { p: [0, 0.42, 1.5], r: [0, 0, HP] }, 10);
    P.cyl(0.036, 0.036, 1.5, '#2a2630', 'iron', { p: [0, 0.44, -1.6], r: [0, 0, HP] }, 10);
    P.sph(0.12, '#3a3640', 'iron', { p: [0, 0.44, -1.6], s: [1, 0.9, 1.1] }, 14, 10); // rear axle differential
    // gearbox / engine sump / exhaust muffler
    P.box(0.5, 0.2, 0.75, '#2c2831', 'iron', { p: [0, 0.34, 0.2] }, 0.02);
    P.box(0.46, 0.2, 0.9, '#2c2831', 'iron', { p: [0, 0.38, 1.35] }, 0.02);
    P.cyl(0.075, 0.075, 0.8, '#ffffff', 'steel', { p: [-0.58, 0.3, -0.55], r: [HP, 0, 0] }, 14);
    P.rod([-0.58, 0.3, -0.15], [-0.58, 0.3, 0.9], 0.025, '#3a3640', 'iron', 8);
    P.rod([-0.58, 0.3, -0.95], [-0.5, 0.3, -2.25], 0.025, '#3a3640', 'iron', 8);
    P.cyl(0.04, 0.03, 0.12, '#ffffff', 'steel', { p: [-0.5, 0.3, -2.28], r: [HP, 0, 0] }, 10);
    // fuel tank under the rear seat
    P.cyl(0.18, 0.18, 1.1, '#2d2a33', 'iron', { p: [0, 0.4, -1.95], r: [0, 0, HP] }, 12);
    // running boards (wood top, steel edge), with brackets
    for (const sx of [-1, 1]) {
      P.box(0.36, 0.035, 2.35, '#6a4a30', 'darkwood', { p: [sx * 0.84, 0.4, -0.05] }, 0.004);
      P.box(0.38, 0.02, 2.37, '#ffffff', 'steel', { p: [sx * 0.84, 0.375, -0.05] }, 0.002);
      for (const z of [0.7, 0.0, -0.7, -1.2]) P.rod([sx * 0.66, 0.46, z], [sx * 0.9, 0.38, z], 0.012, '#2a2630', 'iron', 5);
      // ridges on the boards
      for (let i = 0; i < 10; i++) P.box(0.3, 0.008, 0.02, '#2a2018', 'darkwood', { p: [sx * 0.84, 0.42, -1.0 + i * 0.22] }, 0);
    }
    this.chassis.add(P.build());

    // wheels: steering front, driven rear; each is steer group > spin group > wheel mesh
    const wf = this.wheel(0.42), wr = this.wheel(0.44);
    const place = (w: THREE.Group, x: number, z: number, r: number, steer: boolean) => {
      const spin = new THREE.Group();
      spin.add(w.clone());
      const pivot = new THREE.Group();
      pivot.position.set(x, r, z);
      pivot.add(spin);
      if (steer) this.frontSteer.push(pivot);
      this.spin.push(spin);
      this.spinR.push(r);
      this.chassis.add(pivot);
    };
    for (const sx of [-1, 1]) { place(wf, sx * 0.79, 1.5, 0.42, true); place(wr, sx * 0.79, -1.6, 0.44, false); }
  }

  private buildBody() {
    const L = this.look;
    const P = new Parts();
    P.ao = null;
    const B = L.body, F = L.fender;
    const brass: PartMat = 'brass';
    const mb = (w: number, h: number, d: number, c: string, m: PartMat, at: Parameters<Parts['box']>[5], r = 0.01) => P.box(w, h, d, c, m, at, r);

    // ---- fenders (swept shells over the wheels) with beads and stays
    for (const sx of [-1, 1]) for (const [z, r, len] of [[1.5, 0.42, 0.28], [-1.6, 0.44, 0.28]] as [number, number, number][]) {
      const R = r + 0.09, a0 = -0.16 * Math.PI, aL = 1.32 * Math.PI;
      const g = new THREE.CylinderGeometry(R, R, len, 30, 1, true, a0, aL);
      g.rotateZ(HP);
      const mat = new THREE.MeshStandardMaterial();
      void mat;
      P.add(g, F, 'paint', { p: [sx * 0.79, r, z] });
      // the same shell reversed so it also shows from below / inside
      const gi = new THREE.CylinderGeometry(R - 0.004, R - 0.004, len, 30, 1, true, a0, aL);
      gi.rotateZ(HP);
      const ix = gi.index!.array as Uint16Array | Uint32Array;
      for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; (ix as unknown as number[])[i] = ix[i + 1]; (ix as unknown as number[])[i + 1] = t; }
      const nn = gi.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
      P.add(gi, F, 'paint', { p: [sx * 0.79, r, z] });
      for (const dx of [-len / 2, len / 2]) {
        const bead = new THREE.TorusGeometry(R, 0.011, 6, 30, aL);
        bead.rotateZ(-0.16 * Math.PI);
        bead.rotateY(HP);
        P.add(bead, F, 'paint', { p: [sx * 0.79 + dx, r, z] });
      }
      P.rod([sx * 0.66, r + R * 0.7, z + (z > 0 ? 0.2 : -0.2)], [sx * 0.66, 0.56, z + (z > 0 ? 0.55 : -0.5)], 0.012, '#2a2630', 'iron', 5);
    }

    // ---- hood (long bonnet), louvres, hinge, straps, cowl
    const hz0 = 0.8, hz1 = 2.0, hl = hz1 - hz0, hzc = (hz0 + hz1) / 2;
    mb(0.68, 0.5, hl, B, 'paint', { p: [0, 0.8, hzc] }, 0.03);
    const hoodTop = new THREE.CylinderGeometry(0.34, 0.34, hl, 22, 1, false, -HP, Math.PI);
    hoodTop.rotateX(HP);
    P.add(hoodTop, B, 'paint', { p: [0, 1.05, hzc], s: [1, 0.55, 1] });
    mb(0.012, 0.018, hl, '#17151b', 'iron', { p: [0, 1.235, hzc] }, 0);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 12; i++) mb(0.014, 0.2, 0.014, '#2a1218', 'iron', { p: [sx * 0.344, 0.88, hz0 + 0.1 + i * 0.092] }, 0);
      for (const z of [hz0 + 0.04, hz1 - 0.05]) mb(0.016, 0.52, 0.02, '#17151b', 'iron', { p: [sx * 0.346, 0.8, z] }, 0);
      // leather hood straps
      mb(0.02, 0.09, 0.05, '#4a2c1a', 'leather', { p: [sx * 0.35, 0.99, hz0 + 0.55] }, 0.004);
      mb(0.015, 0.02, 0.05, '#ffffff', 'brass', { p: [sx * 0.36, 0.95, hz0 + 0.55] }, 0);
      // fender-top lamp shelves / hood shelf rails
      mb(0.05, 0.03, hl, F, 'paint', { p: [sx * 0.36, 0.56, hzc] }, 0);
    }
    // the pointed Graef & Stift radiator: brass V in plan, a dark honeycomb grille on both faces, cap on top
    const rz0 = hz1, rzTip = hz1 + 0.26;
    const sh = new THREE.Shape();
    const hw = 0.3;
    sh.moveTo(-hw, -rz0); sh.lineTo(-hw, -(rz0 + 0.06)); sh.lineTo(0, -rzTip); sh.lineTo(hw, -(rz0 + 0.06)); sh.lineTo(hw, -rz0); sh.closePath();
    const rad = new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
    rad.rotateX(-HP);
    P.add(rad, '#ffffff', brass, { p: [0, 0.54, 0] });
    {
      const grille = labelMat(128, 256, (c, w, h) => {
        c.fillStyle = '#1d1a20'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#d29a3e'; c.lineWidth = 3;
        for (let x = -h; x < w + h; x += 14) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + h, h); c.stroke(); c.beginPath(); c.moveTo(x + h, 0); c.lineTo(x, h); c.stroke(); }
        c.strokeStyle = '#6a4a1c'; c.lineWidth = 6; c.strokeRect(0, 0, w, h);
      }, 0.6);
      const fl = Math.hypot(hw, rzTip - rz0 - 0.06);
      for (const sx of [-1, 1]) {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(fl * 0.8, 0.46), grille);
        const ny = Math.atan2(0.2 * sx, 0.3);
        const mx = sx * hw * 0.5, mz = (rz0 + 0.06 + rzTip) / 2;
        pl.position.set(mx + Math.sin(ny) * 0.022, 0.84, mz + Math.cos(ny) * 0.022);
        pl.rotation.y = ny;
        this.sprung.add(pl);
      }
    }
    P.lathe([[0, 0], [0.06, 0], [0.065, 0.02], [0.05, 0.05], [0.03, 0.09], [0.018, 0.14], [0, 0.15]], '#ffffff', brass, { p: [0, 1.15, rz0 + 0.06] }, 14);
    P.lathe([[0, 0.14], [0.02, 0.15], [0.04, 0.17], [0.03, 0.2], [0.0, 0.2]], '#ffffff', brass, { p: [0, 1.15, rz0 + 0.06] }, 10);
    // winged radiator cap bar
    mb(0.2, 0.012, 0.03, '#ffffff', brass, { p: [0, 1.34, rz0 + 0.06] }, 0);
    // starting crank handle + dumb iron
    P.rod([0, 0.46, rzTip + 0.06], [0, 0.46, rzTip - 0.1], 0.012, '#2a2630', 'iron', 6);
    P.rod([0, 0.46, rzTip + 0.06], [0, 0.55, rzTip + 0.06], 0.012, '#2a2630', 'iron', 6);
    P.rod([0, 0.55, rzTip + 0.06], [0.1, 0.55, rzTip + 0.06], 0.014, '#2a1c14', 'darkwood', 6);
    // cowl / scuttle (dash panel) + bulkhead
    mb(1.32, 0.52, 0.2, B, 'paint', { p: [0, 0.81, 0.7] }, 0.03);
    const cowl = new THREE.CylinderGeometry(0.66, 0.66, 0.2, 24, 1, false, -HP * 0.55, Math.PI * 0.55 * 1.0);
    cowl.rotateX(HP);
    P.add(cowl, B, 'paint', { p: [0, 0.68, 0.7], s: [1, 0.24, 1] });

    // ---- body tub: side panels from a (z, y) profile, extruded across x
    const prof = new THREE.Shape();
    const pts: [number, number][] = [[0.78, 0.5], [0.78, 1.0], [0.4, 1.0], [0.34, 0.93], [-0.5, 0.93], [-0.56, 1.0], [-1.9, 1.02], [-2.14, 0.9], [-2.2, 0.72], [-2.1, 0.5]];
    prof.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) prof.lineTo(pts[i][0], pts[i][1]);
    prof.closePath();
    for (const sx of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(prof, { depth: 0.045, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 1 });
      g.rotateY(-HP); // shape x -> world z, extrusion -> world -x
      P.add(g, B, 'paint', { p: [sx > 0 ? 0.665 : -0.62, 0, 0] });
      // door seams and handles
      for (const z of [0.4, -0.52]) mb(0.006, 0.45, 0.008, '#1a0f12', 'iron', { p: [sx * 0.672, 0.74, z] }, 0);
      mb(0.006, 0.006, 0.7, '#1a0f12', 'iron', { p: [sx * 0.672, 0.6, -0.06] }, 0);
      for (const z of [0.3, -0.62]) P.cyl(0.011, 0.011, 0.07, '#ffffff', brass, { p: [sx * 0.69, 0.9, z], r: [HP, 0, 0] }, 6);
      // rolled leather coaming along the top edge (black/brown), a real padded rail
      const rail: A3[] = [[sx * 0.66, 0.995, 0.77], [sx * 0.66, 1.0, 0.4], [sx * 0.66, 0.94, 0.34], [sx * 0.66, 0.94, -0.5], [sx * 0.66, 1.0, -0.56], [sx * 0.66, 1.03, -1.9], [sx * 0.66, 0.92, -2.14]];
      P.tube(rail, 0.026, '#3a2418', 'leather', { segs: 36, radial: 7 });
    }
    // floor boards, rear panel, front footwell, rear deck
    mb(1.24, 0.04, 2.9, '#6a4a30', 'darkwood', { p: [0, 0.5, -0.6] }, 0);
    mb(1.3, 0.5, 0.05, B, 'paint', { p: [0, 0.76, -2.15] }, 0.015);
    P.cyl(0.65, 0.65, 0.05, B, 'paint', { p: [0, 0.97, -2.15], r: [HP, 0, 0], s: [1, 1, 0.2] }, 20);
    // tail lamp and number plate on the back
    P.cyl(0.04, 0.04, 0.05, '#c3252b', 'paint', { p: [0.4, 0.8, -2.22], r: [HP, 0, 0] }, 12);
    P.cyl(0.05, 0.05, 0.03, '#ffffff', brass, { p: [0.4, 0.8, -2.2], r: [HP, 0, 0] }, 12);
    const plateRear = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.12), labelMat(256, 96, (c, w, h) => { c.fillStyle = '#f3ecd6'; c.fillRect(0, 0, w, h); c.strokeStyle = '#1a1a1a'; c.lineWidth = 6; c.strokeRect(5, 5, w - 10, h - 10); c.fillStyle = '#1a1a1a'; c.font = '900 56px "Inter","CapSans",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(L.plate, w / 2, h / 2 + 3); }));
    plateRear.position.set(0, 0.68, -2.2);
    plateRear.rotation.y = Math.PI;
    this.sprung.add(plateRear);
    const plateFront = plateRear.clone();
    plateFront.position.set(0, 0.5, rzTip + 0.075);
    plateFront.rotation.y = 0;
    this.sprung.add(plateFront);

    // ---- seats: tufted leather, brass buttons
    const leather = (w: number, h: number, d: number, at: Parameters<Parts['box']>[5], r = 0.04) => P.box(w, h, d, L.seat, 'paint', at, r);
    for (const sx of [-1, 1]) {
      leather(0.54, 0.16, 0.52, { p: [sx * 0.34, 0.6, 0.22] }, 0.05);
      leather(0.54, 0.5, 0.12, { p: [sx * 0.34, 0.9, -0.08], r: [-0.12, 0, 0] }, 0.05);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) P.sph(0.012, '#ffffff', brass, { p: [sx * 0.34 - 0.13 + i * 0.087, 0.8 + j * 0.2, -0.015 + (j ? -0.025 : 0.0)] }, 6, 4);
    }
    leather(1.2, 0.18, 0.78, { p: [0, 0.61, -0.95] }, 0.05);
    leather(1.2, 0.62, 0.15, { p: [0, 0.96, -1.42], r: [-0.14, 0, 0] }, 0.06);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) P.sph(0.013, '#ffffff', brass, { p: [-0.5 + i * 0.2, 0.8 + j * 0.17, -1.35 + j * 0.0 + 0.0] }, 6, 4);
    for (let i = 0; i < 4; i++) mb(0.012, 0.55, 0.012, '#2a1810', 'iron', { p: [-0.45 + i * 0.3, 0.97, -1.345] }, 0);
    for (const sx of [-1, 1]) leather(0.12, 0.2, 0.7, { p: [sx * 0.6, 0.72, -0.95] }, 0.03); // rear armrests

    // ---- dashboard and instruments, steering gear (right hand drive: driver at -x)
    mb(1.2, 0.18, 0.04, '#4a2f1c', 'mahogany', { p: [0, 1.08, 0.62] }, 0.01);
    for (const x of [-0.58, 0.58]) P.cyl(0.05, 0.05, 0.02, '#f3ecd6', 'paint', { p: [x, 1.08, 0.595], r: [HP, 0, 0] }, 16);
    for (const [x, y] of [[-0.1, 1.1], [0.0, 1.1], [0.1, 1.1]] as [number, number][]) P.cyl(0.035, 0.035, 0.02, '#ffffff', brass, { p: [x, y, 0.595], r: [HP, 0, 0] }, 14);
    const sc = this.anchors.steeringWheel;
    const colTop = new THREE.Vector3(sc.x, sc.y - 0.01, sc.z - 0.02), colBot = new THREE.Vector3(sc.x, 0.6, 0.98);
    P.rod([colBot.x, colBot.y, colBot.z], [colTop.x, colTop.y, colTop.z], 0.02, '#ffffff', 'steel', 8);
    const axis = colTop.clone().sub(colBot).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
    const e = new THREE.Euler().setFromQuaternion(q);
    P.tor(0.19, 0.014, '#8a5a32', 'mahogany', { p: [sc.x, sc.y, sc.z], r: [e.x, e.y, e.z] }, 32, 8);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      const v = new THREE.Vector3(Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0).applyQuaternion(q);
      P.rod([sc.x, sc.y, sc.z], [sc.x + v.x, sc.y + v.y, sc.z + v.z], 0.007, '#ffffff', brass, 5);
    }
    P.cyl(0.03, 0.03, 0.04, '#ffffff', brass, { p: [sc.x, sc.y, sc.z], r: [e.x + HP, e.y, e.z] }, 10);
    // outside gear / brake levers on the right body side with a quadrant, and the brass bulb horn
    P.rod([-0.7, 0.62, 0.3], [-0.72, 1.08, 0.12], 0.012, '#2a2630', 'iron', 6);
    P.sph(0.022, '#2a1c14', 'darkwood', { p: [-0.72, 1.1, 0.12] }, 8, 6);
    mb(0.01, 0.16, 0.18, '#ffffff', 'steel', { p: [-0.7, 0.78, 0.2] }, 0);
    P.rod([-0.72, 0.9, 0.55], [-0.72, 0.9, 0.2], 0.014, '#ffffff', brass, 6);
    P.sph(0.05, '#1f1a1a', 'rubber', { p: [-0.72, 0.9, 0.62] }, 10, 8);
    P.lathe([[0.012, 0.0], [0.016, 0.1], [0.04, 0.2], [0.085, 0.3], [0.1, 0.33]], '#ffffff', brass, { p: [-0.72, 0.9, 0.55], r: [HP, 0, 0] }, 20);
    // ---- windscreen: brass frame, two panes (not inked), tilted back, with a centre post and side oil lamps
    const wsBase = 1.0, wsTop = 1.56, wz = 0.66, tilt = 0.2;
    for (const x of [-0.62, 0, 0.62]) P.rod([x, wsBase, wz], [x, wsTop, wz - tilt * 0.55], 0.014, '#ffffff', brass, 6);
    for (const y of [wsBase + 0.02, wsTop]) {
      const zz = wz - tilt * 0.55 * ((y - wsBase) / (wsTop - wsBase));
      P.rod([-0.62, y, zz], [0.62, y, zz], 0.012, '#ffffff', brass, 6);
    }
    const glassMat = new THREE.MeshStandardMaterial({ color: '#c7e2f0', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
    glassMat.userData.normalMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    for (const x of [-0.31, 0.31]) {
      const gp = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.54), glassMat);
      gp.position.set(x, (wsBase + wsTop) / 2, wz - tilt * 0.27);
      gp.rotation.x = -tilt * 0.9;
      gp.visible = false; // no pane: a transparent pane tints the billboard faces behind it (QA)
      this.sprung.add(gp);
    }
    for (const sx of [-1, 1]) {
      P.cyl(0.035, 0.04, 0.16, '#ffffff', brass, { p: [sx * 0.66, 1.2, wz + 0.02] }, 10);
      P.cyl(0.035, 0.035, 0.02, sx > 0 ? '#2f8f4a' : '#c0332e', 'paint', { p: [sx * 0.66, 1.2, wz + 0.1], r: [HP, 0, 0] }, 10);
    }
    // ---- headlamps (big brass drums on the fenders) with glass lens, bracket, top vent
    for (const sx of [-1, 1]) {
      const lx = sx * 0.66, ly = 1.02, lz = 1.72;
      P.cyl(0.125, 0.125, 0.22, '#ffffff', brass, { p: [lx, ly, lz], r: [HP, 0, 0] }, 24);
      P.cyl(0.14, 0.14, 0.03, '#ffffff', brass, { p: [lx, ly, lz + 0.115], r: [HP, 0, 0] }, 24);
      P.cyl(0.04, 0.05, 0.07, '#ffffff', brass, { p: [lx, ly + 0.15, lz - 0.02] }, 10);
      P.cyl(0.04, 0.03, 0.12, '#ffffff', brass, { p: [lx, ly, lz - 0.15], r: [HP, 0, 0] }, 10);
      P.rod([lx, ly - 0.1, lz - 0.02], [sx * 0.68, 0.76, lz - 0.1], 0.016, '#2a2630', 'iron', 6);
      P.rod([lx, ly - 0.1, lz + 0.05], [sx * 0.7, 0.7, lz + 0.1], 0.012, '#2a2630', 'iron', 6);
      const lensMat = new THREE.MeshStandardMaterial({ color: '#fff4cf', emissive: '#ffe9a8', emissiveIntensity: 0.55, roughness: 0.15 });
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.115, 24), lensMat);
      lens.position.set(lx, ly, lz + 0.133);
      this.sprung.add(lens);
      this.lampLens.push(lens);
    }
    // ---- the folded canvas top behind the rear seat: bundle, bows and straps
    const bundle = P.box(1.18, 0.3, 0.56, L.top, 'canvas', { p: [0, 1.17, -1.9] }, 0.11);
    void bundle;
    const bowC = '#3a2a1c';
    for (const sx of [-1, 1]) {
      for (const k of [0, 1, 2]) P.rod([sx * 0.6, 1.0, -1.7 - k * 0.18], [sx * 0.6, 1.35, -1.72 - k * 0.18], 0.014, bowC, 'iron', 6);
      P.rod([sx * 0.62, 1.05, -1.6], [sx * 0.62, 1.04, -2.1], 0.012, '#ffffff', brass, 6);
      P.sph(0.026, '#ffffff', brass, { p: [sx * 0.62, 1.05, -1.6] }, 8, 6);
    }
    for (const z of [-1.7, -2.1]) { P.box(1.2, 0.34, 0.03, '#2a1c12', 'leather', { p: [0, 1.17, z] }, 0.01); P.box(0.04, 0.05, 0.04, '#ffffff', brass, { p: [0, 1.31, z] }, 0); }
    // ---- a spare tyre strapped to the back on the left, and a luggage rack
    P.tor(0.34, 0.06, '#1b1a1f', 'rubber', { p: [0.0, 0.7, -2.3], r: [0, 0, 0] }, 36, 10);
    P.rod([-0.3, 0.45, -2.2], [-0.3, 0.7, -2.32], 0.01, '#2a2630', 'iron', 5);
    P.rod([0.3, 0.45, -2.2], [0.3, 0.7, -2.32], 0.01, '#2a2630', 'iron', 5);
    this.sprung.add(P.build());
  }
}
void propMat;
