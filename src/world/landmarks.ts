import * as THREE from 'three';
import { mulberry32 } from '../util';
import { heightAt } from './terrain';
import { makeRock } from './flora';
import { underwater } from './underwaterMaterial';

export interface Pearl {
  id: string;
  mesh: THREE.Group;
  home: THREE.Vector3;
}
export interface Chest {
  group: THREE.Group;
  lid: THREE.Object3D;
  open: number; // 0..1 current
  target: number;
}

export interface Landmarks {
  group: THREE.Group;
  colliders: THREE.Sphere[];
  pearls: Pearl[];
  chests: Chest[];
  clamBed: THREE.Group;
  /** Where Aura lies when resting. */
  restPoint: THREE.Vector3;
  /** Slots on the display rock where gifted pearls are kept. */
  shelfSlots: THREE.Vector3[];
  vents: THREE.Vector3[];
  update(dt: number, t: number): void;
}

export const PALACE_CENTER = new THREE.Vector3(0, 0, -46);
export const GROTTO_CENTER = new THREE.Vector3(36, 0, -12);
export const REST_CENTER = new THREE.Vector3(26, 0, 26);

const nacre = () =>
  underwater(
    new THREE.MeshPhysicalMaterial({
      color: '#e6ddd0', roughness: 0.32, metalness: 0.05,
      iridescence: 1, iridescenceIOR: 1.5, 
      sheen: 0.6, sheenColor: new THREE.Color('#bfe9ff'), clearcoat: 0.4,
    }),
  );

function shell(radius: number, mat: THREE.Material, inner: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(radius, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
    const a = Math.atan2(z, x);
    const ridge = 1 + Math.abs(Math.sin(a * 9)) * 0.06 * (1 - y / radius);
    p.setXYZ(i, x * ridge, y * 0.45, z * ridge);
  }
  geo.computeVertexNormals();
  const outer = new THREE.Mesh(geo, mat);
  const innerMesh = new THREE.Mesh(geo, inner);
  innerMesh.scale.setScalar(0.97);
  g.add(outer, innerMesh);
  outer.castShadow = true;
  return g;
}

function pearlMesh(): THREE.Group {
  const g = new THREE.Group();
  const pearl = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 24, 16),
    new THREE.MeshPhysicalMaterial({
      color: '#fff4ef', roughness: 0.15, iridescence: 1, iridescenceIOR: 1.8, clearcoat: 1,
      emissive: '#ffe9f2', emissiveIntensity: 0.35,
    }),
  );
  pearl.name = 'pearl';
  g.add(pearl);
  return g;
}

export function createLandmarks(): Landmarks {
  const group = new THREE.Group();
  group.name = 'landmarks';
  const colliders: THREE.Sphere[] = [];
  const rnd = mulberry32(2024);
  const nacreMat = nacre();
  const darkNacre = underwater(new THREE.MeshStandardMaterial({ color: '#9fb4b6', roughness: 0.5, metalness: 0.1 }));
  const glowMat = new THREE.MeshStandardMaterial({ color: '#0d2b30', emissive: '#7ff5e8', emissiveIntensity: 1.6 });

  // ── Palace ──────────────────────────────────────────────────────────────
  const palace = new THREE.Group();
  palace.name = 'palace';
  const pc = PALACE_CENTER;
  const baseY = heightAt(pc.x, pc.z) - 0.4;
  palace.position.set(pc.x, baseY, pc.z);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, blocker = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.cameraBlocker = blocker;
    palace.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(17, 18, 1.6, 64), darkNacre, 0, 0.4, 0);
  add(new THREE.CylinderGeometry(15, 15.5, 0.6, 64), nacreMat, 0, 1.4, 0);
  // Steps toward the sanctuary (+z).
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(8, 0.4, 1.2), darkNacre, 0, 0.2 + i * 0.4, 18.6 - i * 1.0);
  // Colonnade with capitals.
  const colGeo = new THREE.CylinderGeometry(0.5, 0.6, 9, 20);
  const capGeo = new THREE.CylinderGeometry(0.9, 0.55, 0.7, 20);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    if (Math.abs(Math.sin(a) - 1) < 0.05) continue; // leave the gate open
    const x = Math.cos(a) * 13, z = Math.sin(a) * 13;
    add(colGeo, nacreMat, x, 6.2, z);
    add(capGeo, nacreMat, x, 11, z);
  }
  // Ring beam (entablature).
  add(new THREE.TorusGeometry(13, 0.55, 10, 72), nacreMat, 0, 11.5, 0).rotation.x = Math.PI / 2;
  // Drum and main dome.
  add(new THREE.CylinderGeometry(8.5, 8.8, 7, 48, 1), nacreMat, 0, 5.2, 0);
  const dome = add(new THREE.SphereGeometry(8.6, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), nacreMat, 0, 8.7, 0);
  dome.scale.y = 1.25;
  add(new THREE.ConeGeometry(0.5, 4, 12), nacreMat, 0, 21.5, 0);
  add(new THREE.SphereGeometry(0.6, 20, 12), glowMat, 0, 23.6, 0, false);
  // Glowing windows in the drum.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const w = add(new THREE.PlaneGeometry(1.1, 2.6), glowMat, Math.cos(a) * 8.86, 5.6, Math.sin(a) * 8.86, false);
    w.rotation.y = -a + Math.PI / 2;
  }
  // Four towers.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = Math.cos(a) * 16.5, z = Math.sin(a) * 16.5;
    add(new THREE.CylinderGeometry(1.8, 2.1, 13, 24), nacreMat, x, 6.5, z);
    const td = add(new THREE.SphereGeometry(2.0, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), nacreMat, x, 13, z);
    td.scale.y = 1.4;
    add(new THREE.ConeGeometry(0.25, 2.5, 8), nacreMat, x, 16.6, z);
    colliders.push(new THREE.Sphere(new THREE.Vector3(x, baseY + 7, z).add(new THREE.Vector3(pc.x, 0, pc.z)), 3));
  }
  // Gate arch facing the sanctuary.
  add(new THREE.CylinderGeometry(0.8, 0.9, 8, 20), nacreMat, -4.2, 5.6, 13);
  add(new THREE.CylinderGeometry(0.8, 0.9, 8, 20), nacreMat, 4.2, 5.6, 13);
  add(new THREE.TorusGeometry(4.2, 0.7, 14, 40, Math.PI), nacreMat, 0, 9.6, 13);
  group.add(palace);
  colliders.push(new THREE.Sphere(new THREE.Vector3(pc.x, baseY + 8, pc.z), 11));
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    colliders.push(new THREE.Sphere(new THREE.Vector3(pc.x + Math.cos(a) * 13, baseY + 6, pc.z + Math.sin(a) * 13), 1.1));
  }

  // ── Treasure grotto ─────────────────────────────────────────────────────
  const gc = GROTTO_CENTER;
  const gy = heightAt(gc.x, gc.z);
  const rocks: [number, number, number, number, number][] = [
    [-5, 0, 1, 4.5, 3.6], [5.5, 1, 0, 4.2, 3.8], [0, -5.5, 2, 5, 4.2], [-4, -4, 3, 3.6, 4], [4, -4.5, 4, 3.6, 4.4],
  ];
  for (const [dx, dz, seed, sx, sy] of rocks) {
    const r = makeRock(seed + 50, { x: sx, y: sy, z: sx });
    r.position.set(gc.x + dx, gy + sy * 0.25, gc.z + dz);
    r.userData.cameraBlocker = true;
    group.add(r);
    colliders.push(new THREE.Sphere(r.position.clone(), sx * 0.95));
  }
  const roof = makeRock(77, { x: 7.5, y: 2.2, z: 6 });
  roof.position.set(gc.x, gy + 7.2, gc.z - 2);
  roof.userData.cameraBlocker = true;
  group.add(roof);
  const gold = underwater(new THREE.MeshStandardMaterial({ color: '#d9a940', metalness: 1, roughness: 0.3, emissive: '#3a2600', emissiveIntensity: 0.6 }));
  const wood = underwater(new THREE.MeshStandardMaterial({ color: '#4a3424', roughness: 0.85 }));
  const chests: Chest[] = [];
  for (let i = 0; i < 2; i++) {
    const cg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.9), wood);
    body.position.y = 0.4;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 0.95), gold);
    band.position.y = 0.72;
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.8, -0.45);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.4, 20, 1, false, 0, Math.PI), wood);
    lid.rotation.z = Math.PI / 2;
    lid.position.z = 0.45;
    const lidBand = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.14, 20, 1, false, 0, Math.PI), gold);
    lidBand.rotation.z = Math.PI / 2;
    lidBand.position.z = 0.45;
    lidPivot.add(lid, lidBand);
    // Coins inside, visible when open.
    const coins = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold);
    coins.scale.set(1.15, 0.35, 0.7);
    coins.position.y = 0.7;
    cg.add(body, band, coins, lidPivot);
    cg.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    const x = gc.x - 1.6 + i * 3.2, z = gc.z - 1.5 - i * 0.8;
    cg.position.set(x, heightAt(x, z) - 0.05, z);
    cg.rotation.y = 0.3 - i * 0.7;
    cg.name = `chest-${i + 1}`;
    group.add(cg);
    chests.push({ group: cg, lid: lidPivot, open: 0, target: 0 });
  }
  // Coin piles on the grotto floor.
  {
    const n = 160;
    const coin = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 14), gold, n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 1.6) * 2.4;
      const x = gc.x + Math.cos(a) * r, z = gc.z - 1 + Math.sin(a) * r;
      m4.compose(
        new THREE.Vector3(x, heightAt(x, z) + (2.4 - r) * 0.08 + rnd() * 0.05, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() - 0.5, rnd() * 6, rnd() - 0.5)),
        new THREE.Vector3(1, 1, 1),
      );
      coin.setMatrixAt(i, m4);
    }
    group.add(coin);
  }
  const grottoLight = new THREE.PointLight('#ffc76b', 14, 12, 1.6);
  grottoLight.position.set(gc.x, gy + 2.5, gc.z - 1);
  group.add(grottoLight);

  // ── Resting chamber ─────────────────────────────────────────────────────
  const rc = REST_CENTER;
  const ry = heightAt(rc.x, rc.z);
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * 0.15 + (i / 6) * Math.PI * 1.3 + Math.PI;
    const sc = 2.4 + rnd() * 1.4;
    const r = makeRock(200 + i, { x: sc, y: sc * 1.5, z: sc });
    r.position.set(rc.x + Math.cos(a) * 8, ry + sc * 0.5, rc.z + Math.sin(a) * 8);
    r.userData.cameraBlocker = true;
    group.add(r);
    colliders.push(new THREE.Sphere(r.position.clone(), sc * 1.1));
  }
  const shellOuter = underwater(new THREE.MeshStandardMaterial({ color: '#c7b2a6', roughness: 0.6 }));
  const shellInner = new THREE.MeshPhysicalMaterial({ color: '#f6d6e0', roughness: 0.2, iridescence: 1, side: THREE.BackSide, emissive: '#3a1a2a', emissiveIntensity: 0.3 });
  const clamBed = new THREE.Group();
  clamBed.name = 'clam-bed';
  const bottom = shell(2.0, shellOuter, shellInner);
  bottom.rotation.x = Math.PI; // cup facing up
  bottom.position.y = 0.95;
  const top = shell(2.0, shellOuter, shellInner);
  top.position.set(0, 0.9, -1.95);
  top.rotation.x = -1.45;
  const pillow = new THREE.Mesh(new THREE.SphereGeometry(1.6, 32, 12), new THREE.MeshStandardMaterial({ color: '#2a5a60', roughness: 1, emissive: '#0a2428', emissiveIntensity: 0.3 }));
  pillow.scale.set(1, 0.18, 1);
  pillow.position.y = 0.62;
  clamBed.add(bottom, top, pillow);
  clamBed.position.set(rc.x, ry, rc.z);
  clamBed.rotation.y = Math.PI * 0.85;
  group.add(clamBed);
  const restPoint = new THREE.Vector3(rc.x, ry + 1.05, rc.z);
  // Bioluminescent anemones around the bed.
  {
    const n = 46;
    const stalk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.035, 0.5, 6).translate(0, 0.25, 0), new THREE.MeshStandardMaterial({ color: '#204a4a' }), n);
    const tip = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 8), glowMat, n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = 2.6 + rnd() * 4;
      const x = rc.x + Math.cos(a) * r, z = rc.z + Math.sin(a) * r;
      const y = heightAt(x, z), h = 0.6 + rnd() * 0.9;
      stalk.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(1, h * 2, 1)));
      tip.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y + h, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1).multiplyScalar(0.7 + rnd() * 0.8)));
    }
    group.add(stalk, tip);
  }
  const restLight = new THREE.PointLight('#7ff5e8', 10, 14, 1.5);
  restLight.position.set(rc.x, ry + 3, rc.z);
  group.add(restLight);
  // Display rock for gifted pearls.
  const shelf = makeRock(310, { x: 1.6, y: 0.7, z: 1.0 });
  const shelfPos = new THREE.Vector3(rc.x + 4.2, 0, rc.z + 2.5);
  shelf.position.set(shelfPos.x, heightAt(shelfPos.x, shelfPos.z) + 0.25, shelfPos.z);
  group.add(shelf);
  const shelfSlots: THREE.Vector3[] = [];
  for (let i = 0; i < 12; i++) {
    shelfSlots.push(new THREE.Vector3(shelf.position.x - 1.0 + (i % 6) * 0.38, shelf.position.y + 0.55 - Math.floor(i / 6) * 0.05, shelf.position.z - 0.15 + Math.floor(i / 6) * 0.35));
  }

  // ── Pearls in small open clams around the world ─────────────────────────
  const pearlSpots: [number, number][] = [
    [-22, 6], [-30, 16], [-18, 18], [5, 7], [-6, -9], [33, -10], [39, -14], [11, -27], [-11, -27], [18, 14],
  ];
  const smallOuter = underwater(new THREE.MeshStandardMaterial({ color: '#d8c4b4', roughness: 0.6 }));
  const smallInner = new THREE.MeshStandardMaterial({ color: '#f3dbe4', roughness: 0.3, side: THREE.BackSide });
  const pearls: Pearl[] = pearlSpots.map(([x, z], i) => {
    const y = heightAt(x, z);
    const clam = new THREE.Group();
    const b = shell(0.28, smallOuter, smallInner);
    b.rotation.x = Math.PI;
    b.position.y = 0.13;
    const t = shell(0.28, smallOuter, smallInner);
    t.rotation.x = -1.2;
    t.position.set(0, 0.16, -0.26);
    clam.add(b, t);
    clam.position.set(x, y, z);
    clam.rotation.y = rnd() * Math.PI * 2;
    group.add(clam);
    const pm = pearlMesh();
    const home = new THREE.Vector3(x, y + 0.16, z);
    pm.position.copy(home);
    pm.name = `pearl-${i + 1}`;
    group.add(pm);
    return { id: `pearl-${i + 1}`, mesh: pm, home };
  });

  const vents = [
    new THREE.Vector3(-24, 0, 4), new THREE.Vector3(-16, 0, 14), new THREE.Vector3(8, 0, -14),
    new THREE.Vector3(30, 0, 22), new THREE.Vector3(-34, 0, -10), new THREE.Vector3(14, 0, 30),
  ].map((v) => v.setY(heightAt(v.x, v.z)));

  return {
    group, colliders, pearls, chests, clamBed, restPoint, shelfSlots, vents,
    update(dt, t) {
      for (const c of chests) {
        c.open += (c.target - c.open) * (1 - Math.exp(-4 * dt));
        c.lid.rotation.x = -c.open * 1.9;
      }
      for (const p of pearls) {
        const s = p.mesh.children[0] as THREE.Mesh;
        (s.material as THREE.MeshPhysicalMaterial).emissiveIntensity = 0.3 + Math.sin(t * 2 + p.home.x) * 0.12;
      }
    },
  };
}
