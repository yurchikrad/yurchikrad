import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util';
import { heightAt } from './terrain';
import { sharedUniforms } from './underwaterMaterial';

interface School {
  center: THREE.Vector3;
  radius: number;
  speed: number;
  phase: number;
  height: number;
  start: number;
  count: number;
}

/** Fish schools: instanced bodies, swim-wiggle in the vertex shader, CPU path following. */
export class FishSchools {
  mesh: THREE.InstancedMesh;
  private schools: School[] = [];
  private offsets: THREE.Vector3[] = [];
  private pos: THREE.Vector3[] = [];
  private prev: THREE.Vector3[] = [];
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private look = new THREE.Matrix4();

  constructor(quality: 'high' | 'low') {
    const body = new THREE.SphereGeometry(0.5, 14, 10);
    body.scale(0.2, 0.32, 1);
    const tail = new THREE.ConeGeometry(0.16, 0.3, 4);
    tail.rotateX(-Math.PI / 2);
    tail.scale(0.15, 1, 1);
    tail.translate(0, 0, -0.6);
    const geo = mergeGeometries([body.toNonIndexed(), tail.toNonIndexed()]);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.5 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = sharedUniforms.uTime;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float ph = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7;
           transformed.x += sin(uTime * 11.0 + ph - position.z * 6.0) * 0.07 * smoothstep(0.2, -0.7, position.z);`,
        );
    };
    const per = quality === 'high' ? 34 : 18;
    const defs: [number, number, number, number, number, string][] = [
      // x, z, radius, height, speed, colour
      [-22, 10, 9, 3, 0.22, '#f2d24a'],
      [0, 0, 16, 6, -0.12, '#9fc7d9'],
      [-6, -40, 20, 14, 0.09, '#c9e1ef'],
      [26, 22, 7, 4, 0.2, '#ff8f4a'],
      [34, -12, 8, 5, -0.18, '#5ab0ff'],
    ];
    const rnd = mulberry32(11);
    const total = defs.length * per;
    this.mesh = new THREE.InstancedMesh(geo, mat, total);
    this.mesh.frustumCulled = false;
    let k = 0;
    for (const [x, z, r, h, sp, col] of defs) {
      this.schools.push({ center: new THREE.Vector3(x, 0, z), radius: r, height: h, speed: sp, phase: rnd() * 6, start: k, count: per });
      const base = new THREE.Color(col);
      for (let i = 0; i < per; i++, k++) {
        this.offsets.push(new THREE.Vector3((rnd() - 0.5) * 3, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 3));
        this.pos.push(new THREE.Vector3(x, h, z));
        this.prev.push(new THREE.Vector3(x, h, z - 1));
        this.mesh.setColorAt(k, base.clone().offsetHSL((rnd() - 0.5) * 0.05, 0, (rnd() - 0.5) * 0.15));
      }
    }
  }

  update(dt: number, t: number) {
    const target = new THREE.Vector3();
    for (const s of this.schools) {
      const a = t * s.speed + s.phase;
      const cx = s.center.x + Math.cos(a) * s.radius;
      const cz = s.center.z + Math.sin(a * 1.3) * s.radius * 0.7;
      const cy = heightAt(cx, cz) + s.height + Math.sin(a * 2.1) * 1.2;
      for (let i = 0; i < s.count; i++) {
        const k = s.start + i;
        const o = this.offsets[k];
        target.set(cx + o.x + Math.sin(t * 0.7 + k) * 0.6, cy + o.y + Math.sin(t * 0.9 + k * 1.3) * 0.3, cz + o.z + Math.cos(t * 0.6 + k) * 0.6);
        this.prev[k].copy(this.pos[k]);
        this.pos[k].lerp(target, 1 - Math.exp(-1.6 * dt));
        const vel = this.pos[k].clone().sub(this.prev[k]);
        if (vel.lengthSq() > 1e-8) {
          this.look.lookAt(this.pos[k].clone().add(vel), this.pos[k], THREE.Object3D.DEFAULT_UP);
          this.q.setFromRotationMatrix(this.look);
        }
        this.m4.compose(this.pos[k], this.q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.55 + (k % 5) * 0.08));
        this.mesh.setMatrixAt(k, this.m4);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
