import * as THREE from 'three';
import { fbm2, noise2, smoothstep } from '../util';
import { underwater } from './underwaterMaterial';

export const WORLD_RADIUS = 95;

/** Seabed height in metres. Used for placement, locomotion and camera. */
export function heightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  let h = fbm2(x * 0.018, z * 0.018, 4) * 2.6;
  h += Math.sin(x * 0.11 + noise2(x * 0.03, z * 0.03) * 2.0) * 0.35; // dunes
  h += Math.sin((x + z) * 0.9 + noise2(x * 0.2, z * 0.2) * 3) * 0.04; // ripples
  h *= 0.4 + 0.6 * smoothstep(r, 6, 22); // sanctuary floor is gentle
  h += smoothstep(r, 62, 110) * 26; // bowl walls hide the world edge
  return h;
}

export function createTerrain(): THREE.Mesh {
  const size = 240, seg = 220;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const sandLight = new THREE.Color('#a8957a');
  const sandDark = new THREE.Color('#5a5244');
  const rockish = new THREE.Color('#3f4a4c');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = heightAt(x, z);
    pos.setY(i, y);
    const n = noise2(x * 0.15, z * 0.15) * 0.5 + 0.5;
    c.copy(sandDark).lerp(sandLight, THREE.MathUtils.clamp(0.35 + n * 0.5 + y * 0.03, 0, 1));
    c.lerp(rockish, smoothstep(Math.hypot(x, z), 60, 90) * 0.8);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = underwater(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'seabed';
  return mesh;
}
