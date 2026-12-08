import * as THREE from 'three';
import type { AuraCharacter, AuraMode, Gesture } from './character';

/** One step in Aura's behaviour queue. update() returns true when finished. */
export interface Action {
  name: string;
  start?(): void;
  update?(dt: number, elapsed: number): boolean;
  /** Called when the action is interrupted or finishes; restore any state. */
  end?(): void;
}

export class Behavior {
  private queue: Action[] = [];
  private current: Action | null = null;
  private elapsed = 0;
  onIdle: () => void = () => {};

  constructor(private aura: AuraCharacter) {}

  get busy() { return this.current !== null || this.queue.length > 0; }
  get currentName() { return this.current?.name ?? 'idle'; }

  /** Replace whatever she is doing with a new sequence (docs/05: new commands can replace the queue). */
  run(actions: Action[]) {
    this.cancel();
    this.queue = [...actions];
  }

  cancel() {
    this.current?.end?.();
    this.current = null;
    this.queue = [];
    this.aura.stop();
    this.aura.mode = 'idle';
    this.aura.setGesture('none');
    this.aura.extraYaw = 0;
    this.aura.pinTo = null;
    this.aura.faceTarget = null;
    this.aura.lookTarget = null;
  }

  update(dt: number) {
    if (!this.current && this.queue.length) {
      this.current = this.queue.shift()!;
      this.elapsed = 0;
      this.current.start?.();
    }
    if (!this.current) return;
    this.elapsed += dt;
    const done = this.current.update ? this.current.update(dt, this.elapsed) : true;
    if (done) {
      this.current.end?.();
      this.current = null;
      if (!this.queue.length) this.onIdle();
    }
  }
}

// ── Action builders ─────────────────────────────────────────────────────────

export const call = (name: string, fn: () => void): Action => ({ name, start: fn });

export const wait = (seconds: number, name = 'wait'): Action => ({ name, update: (_dt, t) => t >= seconds });

export function swimTo(aura: AuraCharacter, target: THREE.Vector3 | (() => THREE.Vector3), arrive = 1, timeout = 30): Action {
  return {
    name: 'swim',
    start: () => { aura.mode = 'idle'; aura.moveTo(target, arrive); },
    update: (_dt, t) => aura.arrived || t > timeout,
    end: () => aura.stop(),
  };
}

export function face(aura: AuraCharacter, point: () => THREE.Vector3, seconds = 0.8): Action {
  return {
    name: 'face',
    start: () => { aura.faceTarget = point().clone(); },
    update: (_dt, t) => { aura.faceTarget = point().clone(); return t >= seconds; },
  };
}

export function gesture(aura: AuraCharacter, g: Gesture, seconds: number): Action {
  return {
    name: `gesture:${g}`,
    start: () => aura.setGesture(g),
    update: (_dt, t) => t >= seconds,
    end: () => aura.setGesture('none'),
  };
}

export function mode(aura: AuraCharacter, m: AuraMode, seconds: number, onUpdate?: (dt: number, t: number) => void, onEnd?: () => void): Action {
  return {
    name: `mode:${m}`,
    start: () => { aura.mode = m; },
    update: (dt, t) => { onUpdate?.(dt, t); return t >= seconds; },
    end: () => { aura.mode = 'idle'; onEnd?.(); },
  };
}
