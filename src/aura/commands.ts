import * as THREE from 'three';
import type { AuraCharacter } from './character';
import { Behavior, call, face, gesture, mode, swimTo, wait, type Action } from './behavior';
import type { Needs } from '../sim/needs';
import type { MemoryStore } from '../sim/memory';
import type { AreaId, World } from '../world/world';
import type { Pearl } from '../world/landmarks';
import { heightAt } from '../world/terrain';
import { ShellGame } from '../world/shellGame';

export const TRUST_FOR_TREASURE = 40;

export interface CommandUI {
  toast(text: string): void;
  caption(text: string, seconds?: number): void;
}

/**
 * What the Talk/Feed/Play/Explore/Rest buttons and clickable objects do.
 * From M3 the LLM tool calls (swim_to, dance, wave, pick_up, explore, rest,
 * eat) are dispatched to these same methods.
 */
export class Commands {
  private fruit: THREE.Mesh | null = null;
  private fruitVel = 0;
  private game: ShellGame;
  private lastAuraClick = -10;
  private clock = 0;

  constructor(
    private aura: AuraCharacter,
    private behavior: Behavior,
    private world: World,
    private needs: Needs,
    private memory: MemoryStore,
    private ui: CommandUI,
    private cameraPos: () => THREE.Vector3,
    private cam: { frame(p: THREE.Vector3 | null, dist?: number, pitch?: number, yaw?: number): void; recenter(): void },
  ) {
    this.game = new ShellGame(world.scene);
  }

  get shellGame() { return this.game; }

  private user = () => this.cameraPos();
  private tooTired() { return this.needs.state.energy < 20; }

  feed() {
    if (this.needs.state.hunger < 12) {
      this.behavior.run([face(this.aura, this.user, 0.5), gesture(this.aura, 'shake', 1.3)]);
      this.ui.toast("Aura isn't hungry right now.");
      return;
    }
    this.removeFruit();
    const a = this.aura.position;
    const fwd = new THREE.Vector3(Math.sin(this.aura.yaw), 0, Math.cos(this.aura.yaw));
    const fruit = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 20, 14),
      new THREE.MeshStandardMaterial({ color: '#ff9a3c', emissive: '#ff7a1a', emissiveIntensity: 1.4, roughness: 0.4 }),
    );
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 6), new THREE.MeshStandardMaterial({ color: '#4caf50', emissive: '#1b5e20' }));
    leaf.position.y = 0.13;
    fruit.add(leaf);
    fruit.position.copy(a).addScaledVector(fwd, 2.2).add(new THREE.Vector3(0, 5, 0));
    this.world.scene.add(fruit);
    this.fruit = fruit;
    this.fruitVel = 0.5;
    this.ui.toast('A sea-fruit drifts down from the surface…');
    let caught = false;
    this.behavior.run([
      wait(0.8),
      swimTo(this.aura, () => (this.fruit ? this.fruit.position.clone().add(new THREE.Vector3(0, -0.45, -0.1)) : a), 0.55, 20),
      call('catch', () => {
        if (!this.fruit) return;
        caught = true;
        this.fruitVel = 0;
        this.aura.rightHand.attach(this.fruit);
        this.fruit.position.set(0, -0.02, 0.05);
      }),
      face(this.aura, this.user, 0.4),
      mode(this.aura, 'eat', 2.6, (_dt, t) => { if (this.fruit) this.fruit.scale.setScalar(Math.max(0.05, 1 - t / 2.6)); }),
      call('fed', () => {
        if (!caught) return;
        this.removeFruit();
        this.needs.feed(30);
        this.memory.log('feed');
      }),
      gesture(this.aura, 'nod', 1.0),
    ]);
  }

  private removeFruit() {
    if (!this.fruit) return;
    this.fruit.removeFromParent();
    this.fruit.geometry.dispose();
    this.fruit = null;
  }

  rest() {
    const lm = this.world.landmarks;
    const approach = lm.restPoint.clone().add(new THREE.Vector3(0, 1.6, 0));
    this.behavior.run([
      swimTo(this.aura, approach, 0.7),
      {
        name: 'rest',
        start: () => {
          this.aura.mode = 'rest';
          this.aura.pinTo = lm.restPoint.clone();
          this.needs.resting = true;
          this.memory.log('rest');
          this.ui.toast('Aura curls up in the clam bed. Energy recovers while she rests.');
        },
        update: (dt) => {
          // Sleep until energy is full, then a little longer.
          if (this.needs.state.energy >= 100) this.restExtra += dt;
          return this.restExtra > 3;
        },
        end: () => { this.needs.resting = false; this.restExtra = 0; this.aura.mode = 'idle'; this.aura.pinTo = null; },
      },
      swimTo(this.aura, approach.clone().add(new THREE.Vector3(0, 0.6, 1.2)), 0.6),
      gesture(this.aura, 'nod', 1),
    ]);
  }
  private restExtra = 0;

  dance(style: 'spin' | 'sway' = 'spin') {
    if (this.tooTired()) return this.decline('Aura yawns: she is too tired to dance. Let her rest first.');
    this.needs.activity = 2;
    this.behavior.run([
      face(this.aura, this.user, 0.6),
      mode(this.aura, 'dance', 5.5, (dt, t) => {
        if (style === 'spin') this.aura.extraYaw += dt * (t < 4.5 ? 4.2 : 0);
        this.aura.position.y += Math.sin(t * 3.2) * 0.004;
      }, () => {
        this.aura.extraYaw = Math.atan2(Math.sin(this.aura.extraYaw), Math.cos(this.aura.extraYaw));
        this.needs.activity = 1;
      }),
      call('danced', () => {
        this.aura.extraYaw = 0;
        this.needs.spendEnergy(4);
        this.needs.cheer(5);
        this.memory.log('dance', style);
      }),
    ]);
  }

  wave() {
    this.behavior.run([face(this.aura, this.user, 0.4), gesture(this.aura, 'wave', 2.2)]);
  }

  /** Clicking Aura herself. */
  touchAura() {
    this.wave();
    if (this.clock - this.lastAuraClick > 20) {
      this.needs.cheer(1);
      this.memory.log('wave');
      this.lastAuraClick = this.clock;
    }
  }

  explore(id: AreaId) {
    const area = this.world.area(id);
    if (id === 'treasure' && this.needs.state.trust < TRUST_FOR_TREASURE) {
      return this.decline(`Aura isn't ready to show you her treasure yet (trust ${Math.round(this.needs.state.trust)} / ${TRUST_FOR_TREASURE}).`);
    }
    this.ui.toast(`Exploring: ${area.label}`);
    this.behavior.run([
      swimTo(this.aura, area.point, 1.5, 60),
      gesture(this.aura, 'scan', 3.2),
      call('explored', () => {
        this.memory.log('explore', id);
        if (id === 'treasure') for (const c of this.world.landmarks.chests) c.target = 1;
      }),
    ]);
  }

  swimToPoint(p: THREE.Vector3) {
    const target = p.clone();
    target.y = Math.max(target.y, heightAt(p.x, p.z)) + 1.3;
    this.behavior.run([swimTo(this.aura, target, 0.8, 40)]);
  }

  openChest(i: number) {
    const chest = this.world.landmarks.chests[i];
    if (this.needs.state.trust < TRUST_FOR_TREASURE) {
      this.ui.toast(`Locked. Aura keeps this closed until she trusts you more (${Math.round(this.needs.state.trust)} / ${TRUST_FOR_TREASURE}).`);
      return;
    }
    chest.target = chest.target > 0.5 ? 0 : 1;
  }

  giftPearl(pearl: Pearl, slot: THREE.Vector3) {
    const start = new THREE.Vector3();
    pearl.mesh.getWorldPosition(start);
    const handPos = () => this.aura.rightHand.getWorldPosition(new THREE.Vector3());
    this.behavior.run([
      face(this.aura, this.user, 0.4),
      {
        name: 'receive',
        start: () => { this.aura.setGesture('cup'); },
        update: (_dt, t) => {
          const k = Math.min(1, t / 1.2);
          const e = k * k * (3 - 2 * k);
          pearl.mesh.position.lerpVectors(start, handPos(), e);
          pearl.mesh.position.y += Math.sin(e * Math.PI) * 1.2;
          return k >= 1;
        },
      },
      call('hold', () => { this.aura.rightHand.attach(pearl.mesh); pearl.mesh.position.set(0, -0.02, 0.06); }),
      gesture(this.aura, 'hold', 1.6),
      call('thanks', () => {
        this.needs.cheer(8);
        this.needs.gainTrust(3);
        this.memory.giftPearl(pearl.id);
        this.ui.toast('Aura treasures your pearl. She will keep it in her resting chamber.');
      }),
      mode(this.aura, 'dance', 1.6, (dt) => { this.aura.extraYaw += dt * 4; }),
      call('store', () => {
        this.aura.extraYaw = 0;
        this.world.scene.attach(pearl.mesh);
        pearl.mesh.position.copy(slot);
      }),
    ]);
  }

  play() {
    if (this.tooTired()) return this.decline('Aura is too tired to play. Let her rest first.');
    if (this.game.active) return;
    const a = this.aura.position.clone();
    const toCam = this.user().clone().sub(a).setY(0).normalize();
    const center = a.clone().addScaledVector(toCam, 1.6);
    center.y = heightAt(center.x, center.z);
    const hover = center.clone().addScaledVector(toCam, -1.3).setY(center.y + 1.25);
    this.needs.activity = 2;
    this.behavior.run([
      swimTo(this.aura, hover, 0.5),
      face(this.aura, () => center.clone().add(toCam.clone().multiplyScalar(3)), 0.6),
      call('start-game', () => {
        this.aura.lookTarget = center;
        this.aura.pinTo = hover;
        this.cam.frame(center.clone().lerp(hover, 0.4), 4.8, 0.45, Math.atan2(toCam.x, toCam.z));
        this.ui.caption('Watch the pearl… then click the shell hiding it.', 4);
        this.game.start(center, toCam, (won) => this.finishGame(won));
      }),
      gesture(this.aura, 'reach', 1.2),
      { name: 'game', update: () => !this.game.active },
    ]);
  }

  private finishGame(won: boolean) {
    this.needs.activity = 1;
    this.needs.spendEnergy(3);
    this.needs.cheer(won ? 6 : 3);
    if (won) this.needs.gainTrust(2);
    this.memory.log('play', won ? 'won' : 'lost');
    this.ui.caption(won ? 'You found it! Aura claps her fins.' : 'Not that one. Aura laughs and shows you where it was.', 3);
    this.aura.lookTarget = null;
    this.aura.pinTo = null;
    setTimeout(() => this.cam.recenter(), 1800);
    this.behavior.run([wait(0.4), won ? mode(this.aura, 'dance', 2.2, (dt) => { this.aura.extraYaw += dt * 3.5; }, () => { this.aura.extraYaw = 0; }) : gesture(this.aura, 'shake', 1.3)]);
  }

  stop() {
    this.behavior.cancel();
    this.needs.resting = false;
    this.needs.activity = 1;
    if (this.game.active) this.game.abort();
  }

  private decline(text: string) {
    this.ui.toast(text);
    this.behavior.run([face(this.aura, this.user, 0.5), gesture(this.aura, 'shake', 1.4)] as Action[]);
  }

  update(dt: number) {
    this.clock += dt;
    if (this.fruit && this.fruit.parent === this.world.scene) {
      const f = this.fruit.position;
      const floor = heightAt(f.x, f.z) + 0.12;
      if (f.y > floor) f.y = Math.max(floor, f.y - this.fruitVel * dt);
      this.fruit.rotation.y += dt;
    }
    this.game.update(dt);
  }
}
