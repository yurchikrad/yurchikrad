import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, noise3 } from '../util';
import { heightAt } from './terrain';
import { underwater } from './underwaterMaterial';

type Rnd = () => number;

/** Displaced icosphere rock. Shared by the reef, grotto and resting chamber. */
export function rockGeometry(seed: number, detail = 4): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, detail);
  base.deleteAttribute('normal');
  base.deleteAttribute('uv');
  const geo = mergeVertices(base);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const o = seed * 13.7;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * 1.3 + o, v.y * 1.3, v.z * 1.3) * 0.28 + noise3(v.x * 3.7, v.y * 3.7 + o, v.z * 3.7) * 0.08;
    v.multiplyScalar(1 + n);
    v.y *= 0.75;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color(), dark = new THREE.Color('#2d3a3e'), moss = new THREE.Color('#4f6b4a'), pale = new THREE.Color('#7f8a85');
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const up = nrm.getY(i);
    c.copy(dark).lerp(pale, noise3(p.getX(i) * 4, p.getY(i) * 4 + o, p.getZ(i) * 4) * 0.5 + 0.4);
    if (up > 0.5) c.lerp(moss, (up - 0.5) * 1.2);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export const rockMaterial = underwater(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));

export function makeRock(seed: number, scale: THREE.Vector3Like): THREE.Mesh {
  const m = new THREE.Mesh(rockGeometry(seed), rockMaterial);
  m.scale.set(scale.x, scale.y, scale.z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function branchCoral(rnd: Rnd): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const end = start.clone().addScaledVector(dir, len);
    const g = new THREE.CylinderGeometry(rad * 0.7, rad, len, 7, 1);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    g.translate(start.x, start.y, start.z);
    parts.push(g);
    if (depth === 0) {
      const tip = new THREE.SphereGeometry(rad * 0.9, 7, 5);
      tip.translate(end.x, end.y, end.z);
      parts.push(tip);
      return;
    }
    const n = 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const d = dir.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.4, rnd() - 0.5).multiplyScalar(1.3)).normalize();
      grow(end, d, len * (0.65 + rnd() * 0.2), rad * 0.7, depth - 1);
    }
  };
  grow(new THREE.Vector3(), up.clone(), 0.45, 0.09, 3);
  const merged = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  merged.computeVertexNormals();
  return merged;
}

function brainCoral(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.6, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const ridge = Math.abs(Math.sin(noise3(v.x * 3, v.y * 3, v.z * 3) * 14));
    v.multiplyScalar(1 + ridge * 0.06);
    v.y *= 0.7;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function tubeSponge(rnd: Rnd): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const h = 0.4 + rnd() * 0.8, r = 0.07 + rnd() * 0.05;
    const g = new THREE.CylinderGeometry(r * 1.15, r * 0.8, h, 10, 1, true);
    g.translate((rnd() - 0.5) * 0.35, h / 2, (rnd() - 0.5) * 0.35);
    parts.push(g.toNonIndexed());
  }
  const m = mergeGeometries(parts);
  m.computeVertexNormals();
  return m;
}

function fanTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.strokeStyle = '#fff';
  x.lineCap = 'round';
  const rnd = mulberry32(3);
  const draw = (sx: number, sy: number, ang: number, len: number, w: number, d: number) => {
    const ex = sx + Math.cos(ang) * len, ey = sy - Math.sin(ang) * len;
    x.lineWidth = w;
    x.beginPath(); x.moveTo(sx, sy); x.lineTo(ex, ey); x.stroke();
    if (d > 0) for (let i = 0; i < 2; i++) draw(ex, ey, ang + (i ? 0.35 : -0.35) + (rnd() - 0.5) * 0.2, len * 0.78, w * 0.75, d - 1);
  };
  draw(128, 256, Math.PI / 2, 60, 6, 6);
  // lattice between branches
  x.globalAlpha = 0.5; x.lineWidth = 1;
  for (let r = 40; r < 250; r += 9) { x.beginPath(); x.arc(128, 256, r, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface FloraResult { group: THREE.Group; colliders: THREE.Sphere[] }

/** Coral garden, scattered reef pieces, kelp forest and seagrass. Instanced for speed. */
export function createFlora(coralCenter: THREE.Vector3, quality: 'high' | 'low'): FloraResult {
  const group = new THREE.Group();
  group.name = 'flora';
  const colliders: THREE.Sphere[] = [];
  const rnd = mulberry32(42);
  const palette = ['#d9826a', '#e8a070', '#c9677e', '#a2779e', '#dcc48a', '#e8b0a0', '#8f7fb0', '#d68aa0', '#e9dccb'].map((c) => new THREE.Color(c));
  const coralMat = underwater(new THREE.MeshStandardMaterial({ roughness: 0.75, emissive: '#1a0a10', emissiveIntensity: 0.4 }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();

  const place = (mesh: THREE.InstancedMesh, i: number, x: number, z: number, scale: number, sink = 0.05) => {
    p.set(x, heightAt(x, z) - sink, z);
    q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25));
    s.setScalar(scale);
    mesh.setMatrixAt(i, m4.compose(p, q, s));
    mesh.setColorAt(i, palette[Math.floor(rnd() * palette.length)].clone().offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.1));
  };
  const scatter = (center: THREE.Vector3, radius: number) => {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * radius;
    return [center.x + Math.cos(a) * r, center.z + Math.sin(a) * r] as const;
  };

  // Branching coral, 3 shape variants.
  for (let v = 0; v < 3; v++) {
    const n = quality === 'high' ? 45 : 22;
    const mesh = new THREE.InstancedMesh(branchCoral(mulberry32(100 + v)), coralMat, n);
    for (let i = 0; i < n; i++) {
      const [x, z] = scatter(coralCenter, 14);
      place(mesh, i, x, z, 0.9 + rnd() * 1.6);
    }
    mesh.castShadow = true;
    group.add(mesh);
  }
  // Brain coral.
  {
    const n = quality === 'high' ? 40 : 20;
    const mesh = new THREE.InstancedMesh(brainCoral(), coralMat, n);
    for (let i = 0; i < n; i++) {
      const [x, z] = scatter(coralCenter, 16);
      const sc = 0.8 + rnd() * 1.4;
      place(mesh, i, x, z, sc, 0.15);
      colliders.push(new THREE.Sphere(new THREE.Vector3(x, heightAt(x, z), z), sc * 0.6));
    }
    mesh.castShadow = true;
    group.add(mesh);
  }
  // Tube sponges.
  {
    const n = quality === 'high' ? 30 : 14;
    const mesh = new THREE.InstancedMesh(tubeSponge(mulberry32(7)), underwater(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide })), n);
    for (let i = 0; i < n; i++) {
      const [x, z] = scatter(coralCenter, 18);
      place(mesh, i, x, z, 1 + rnd() * 1.5);
    }
    group.add(mesh);
  }
  // Sea fans.
  {
    const n = quality === 'high' ? 26 : 12;
    const geo = new THREE.PlaneGeometry(1.6, 1.6, 6, 6);
    geo.translate(0, 0.8, 0);
    const gp = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gp.count; i++) gp.setZ(i, Math.sin(gp.getX(i) * 1.6) * 0.12);
    geo.computeVertexNormals();
    const mat = underwater(new THREE.MeshStandardMaterial({ map: fanTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 }), { sway: { amount: 0.04, frequency: 0.9 } });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) {
      const [x, z] = scatter(coralCenter, 17);
      place(mesh, i, x, z, 0.8 + rnd() * 1.5);
    }
    group.add(mesh);
  }
  // Kelp forest: ribbons in clusters at the garden edge and around the palace grounds.
  {
    const geo = new THREE.PlaneGeometry(0.45, 10, 1, 28);
    geo.translate(0, 5, 0);
    const kp = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < kp.count; i++) {
      const y = kp.getY(i), x = kp.getX(i);
      const tw = y * 0.35;
      kp.setXYZ(i, x * Math.cos(tw) + Math.sin(y * 0.8) * 0.15, y, x * Math.sin(tw));
    }
    geo.computeVertexNormals();
    const mat = underwater(
      new THREE.MeshStandardMaterial({ color: '#6b7a2a', roughness: 0.6, side: THREE.DoubleSide, emissive: '#1f2a05', emissiveIntensity: 0.5 }),
      { sway: { amount: 0.012, frequency: 0.6 } },
    );
    const clusters: [number, number, number][] = [
      [-40, 22, 7], [-36, -6, 6], [-12, 30, 5], [16, -26, 6], [-20, -30, 6], [45, 8, 5], [8, 40, 5], [-50, 2, 6],
    ];
    const n = quality === 'high' ? 260 : 120;
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) {
      const c = clusters[i % clusters.length];
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * c[2];
      const x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r;
      p.set(x, heightAt(x, z) - 0.1, z);
      q.setFromEuler(new THREE.Euler(0, rnd() * Math.PI * 2, 0));
      s.set(1, 0.6 + rnd() * 0.9, 1);
      mesh.setMatrixAt(i, m4.compose(p, q, s));
      mesh.setColorAt(i, new THREE.Color().setHSL(0.17 + rnd() * 0.05, 0.5, 0.35 + rnd() * 0.15));
    }
    mesh.castShadow = quality === 'high';
    group.add(mesh);
  }
  // Seagrass meadow across the sanctuary.
  {
    const geo = new THREE.PlaneGeometry(0.1, 0.6, 1, 4);
    geo.translate(0, 0.35, 0);
    const mat = underwater(new THREE.MeshStandardMaterial({ color: '#6f9a48', side: THREE.DoubleSide, roughness: 0.8, emissive: '#16300e', emissiveIntensity: 0.7 }), { sway: { amount: 0.35, frequency: 1.4 } });
    const n = quality === 'high' ? 5000 : 2000;
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = 4 + Math.sqrt(rnd()) * 45;
      const x = Math.cos(a) * r + Math.sin(i) * 2, z = Math.sin(a) * r;
      p.set(x, heightAt(x, z) - 0.02, z);
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.4, rnd() * Math.PI, 0));
      s.set(1, 0.6 + rnd() * 1.0, 1);
      mesh.setMatrixAt(i, m4.compose(p, q, s));
      mesh.setColorAt(i, new THREE.Color().setHSL(0.2 + rnd() * 0.08, 0.5, 0.4 + rnd() * 0.15));
    }
    group.add(mesh);
  }
  // Scattered reef rocks.
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, r = 15 + rnd() * 45;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x, z + 46) < 22) continue; // keep the palace clear
    const sc = 0.8 + rnd() * 2.6;
    const rock = makeRock(i + 3, { x: sc * (1 + rnd() * 0.5), y: sc, z: sc });
    rock.position.set(x, heightAt(x, z) - sc * 0.2, z);
    rock.rotation.y = rnd() * 6;
    rock.userData.cameraBlocker = true;
    group.add(rock);
    colliders.push(new THREE.Sphere(rock.position.clone(), sc * 1.2));
  }
  return { group, colliders };
}
