import * as THREE from 'three';
import { underwater } from './underwaterMaterial';

type Phase = 'idle' | 'show' | 'cover' | 'shuffle' | 'choose' | 'reveal';

/**
 * Play: Aura hides a pearl under one of three shells and shuffles them;
 * you click the shell you think hides it (docs/05).
 */
export class ShellGame {
  shells: THREE.Group[] = [];
  private pearl: THREE.Mesh;
  private slots: THREE.Vector3[] = [];
  /** Which slot each shell is in. */
  private at = [0, 1, 2];
  private pearlShell = 0;
  private phase: Phase = 'idle';
  private t = 0;
  private swaps: [number, number][] = [];
  private swapFrom: THREE.Vector3[] = [];
  private chosen = -1;
  private done: (won: boolean) => void = () => {};
  private side = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const outer = underwater(new THREE.MeshStandardMaterial({ color: '#e8cdb8', roughness: 0.5 }));
    const inner = new THREE.MeshStandardMaterial({ color: '#f6dbe6', roughness: 0.3, side: THREE.BackSide });
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const geo = new THREE.SphereGeometry(0.22, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) {
        const a = Math.atan2(p.getZ(k), p.getX(k));
        const r = 1 + Math.abs(Math.sin(a * 7)) * 0.07;
        p.setXYZ(k, p.getX(k) * r, p.getY(k) * 0.6, p.getZ(k) * r);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, outer);
      m.castShadow = true;
      g.add(m, new THREE.Mesh(geo, inner));
      g.name = `shell-${i}`;
      g.visible = false;
      scene.add(g);
      this.shells.push(g);
    }
    this.pearl = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 20, 14),
      new THREE.MeshPhysicalMaterial({ color: '#fff4ef', roughness: 0.15, iridescence: 1, clearcoat: 1, emissive: '#ffe9f2', emissiveIntensity: 0.6 }),
    );
    this.pearl.visible = false;
    scene.add(this.pearl);
  }

  get active() { return this.phase !== 'idle'; }
  get choosing() { return this.phase === 'choose'; }

  start(center: THREE.Vector3, toCamera: THREE.Vector3, done: (won: boolean) => void) {
    this.done = done;
    this.side.set(toCamera.z, 0, -toCamera.x).normalize();
    this.slots = [-1, 0, 1].map((k) => center.clone().addScaledVector(this.side, k * 0.62));
    this.at = [0, 1, 2];
    this.pearlShell = Math.floor(Math.random() * 3);
    this.shells.forEach((s, i) => { s.visible = true; s.position.copy(this.slots[i]); s.rotation.set(0, 0, 0); });
    this.pearl.visible = true;
    this.pearl.position.copy(this.slots[this.pearlShell]).add(new THREE.Vector3(0, 0.07, 0));
    this.swaps = Array.from({ length: 6 }, () => {
      const a = Math.floor(Math.random() * 3);
      return [a, (a + 1 + Math.floor(Math.random() * 2)) % 3] as [number, number];
    });
    this.phase = 'show';
    this.t = 0;
    this.chosen = -1;
  }

  /** Called when the user clicks a shell. */
  pick(i: number) {
    if (this.phase !== 'choose') return;
    this.chosen = i;
    this.phase = 'reveal';
    this.t = 0;
    const p = this.shells[this.pearlShell].position;
    this.pearl.position.set(p.x, p.y + 0.07, p.z);
    this.pearl.visible = true;
  }

  abort() {
    this.phase = 'idle';
    this.shells.forEach((s) => (s.visible = false));
    this.pearl.visible = false;
  }

  private lift(i: number, k: number) {
    const s = this.shells[i];
    s.position.y = this.slots[this.at[i]].y + k * 0.32;
    s.rotation.x = -k * 0.5;
  }

  update(dt: number) {
    if (this.phase === 'idle') return;
    this.t += dt;
    switch (this.phase) {
      case 'show':
        this.lift(this.pearlShell, 1);
        if (this.t > 1.6) { this.phase = 'cover'; this.t = 0; }
        break;
      case 'cover': {
        const k = Math.max(0, 1 - this.t / 0.5);
        this.lift(this.pearlShell, k);
        if (this.t > 0.7) { this.pearl.visible = false; this.phase = 'shuffle'; this.t = 0; this.beginSwap(); }
        break;
      }
      case 'shuffle': {
        const dur = 0.5;
        const [a, b] = this.swaps[0];
        const k = Math.min(1, this.t / dur);
        const e = k * k * (3 - 2 * k);
        const pa = this.slots[this.at[b]], pb = this.slots[this.at[a]];
        this.shells[a].position.lerpVectors(this.swapFrom[0], pa, e).addScaledVector(this.forward(), Math.sin(e * Math.PI) * 0.35);
        this.shells[b].position.lerpVectors(this.swapFrom[1], pb, e).addScaledVector(this.forward(), -Math.sin(e * Math.PI) * 0.35);
        if (k >= 1) {
          [this.at[a], this.at[b]] = [this.at[b], this.at[a]];
          this.swaps.shift();
          this.t = 0;
          if (this.swaps.length) this.beginSwap();
          else this.phase = 'choose';
        }
        break;
      }
      case 'reveal': {
        const k = Math.min(1, this.t / 0.4);
        this.lift(this.chosen, k);
        if (this.chosen !== this.pearlShell) this.lift(this.pearlShell, Math.min(1, Math.max(0, (this.t - 0.6) / 0.4)));
        if (this.t > 2.4) {
          const won = this.chosen === this.pearlShell;
          this.abort();
          this.done(won);
        }
        break;
      }
    }
  }

  private forward() { return new THREE.Vector3(-this.side.z, 0, this.side.x); }

  private beginSwap() {
    const [a, b] = this.swaps[0];
    this.swapFrom = [this.shells[a].position.clone(), this.shells[b].position.clone()];
  }
}
