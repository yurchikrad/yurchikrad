import * as THREE from 'three';
import { damp, dampAngle } from '../util';
import { heightAt } from '../world/terrain';

export type PresetId = 'follow' | 'portrait' | 'sanctuary_wide' | 'swim_side' | 'feeding_top' | 'rest_chamber' | 'hero_low';

export interface CameraSubject {
  focus(out: THREE.Vector3): THREE.Vector3;
  heading(): number;
  speed(): number;
}

const MIN_DIST = 1.2, MAX_DIST = 12, MAX_DIST_OVERRIDE = 40;

/**
 * Third-person orbit camera: drag to orbit, wheel/pinch to zoom, damped,
 * collision-aware, follows from behind while Aura swims (docs/05).
 */
export class ThirdPersonCamera {
  yaw = Math.PI;
  pitch = 0.22;
  dist = 5.5;
  private yawT = Math.PI;
  private pitchT = 0.22;
  private distT = 5.5;
  private focusPos = new THREE.Vector3();
  private focusInit = false;
  /** Fixed world point to look at instead of Aura (wide shots, mini-game). */
  override: THREE.Vector3 | null = null;
  private lastUserInput = -999;
  private clock = 0;
  autoFollow = true;
  private ray = new THREE.Raycaster();
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  private pinchStart = 0;
  private pinchDist0 = 0;
  private moved = false;
  onTap: (e: PointerEvent) => void = () => {};
  onDoubleTap: (e: MouseEvent) => void = () => {};
  blockers: THREE.Object3D[] = [];
  activePreset: PresetId = 'follow';

  constructor(public camera: THREE.PerspectiveCamera, private dom: HTMLElement, private subject: CameraSubject) {
    dom.addEventListener('pointerdown', this.down);
    dom.addEventListener('pointermove', this.move);
    dom.addEventListener('pointerup', this.up);
    dom.addEventListener('pointercancel', this.up);
    dom.addEventListener('wheel', this.wheel, { passive: false });
    dom.addEventListener('dblclick', (e) => this.onDoubleTap(e));
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private userInput() {
    this.lastUserInput = this.clock;
  }

  private down = (e: PointerEvent) => {
    this.dom.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    this.moved = false;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist0 = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchStart = this.distT;
    }
  };

  private move = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 5) this.moved = true;
    if (!this.moved) return;
    this.userInput();
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist0 > 0) this.distT = THREE.MathUtils.clamp(this.pinchStart * (this.pinchDist0 / d), MIN_DIST, this.maxDist());
      return;
    }
    this.yawT -= dx * 0.006;
    this.pitchT = THREE.MathUtils.clamp(this.pitchT + dy * 0.005, -0.45, 1.35);
    this.activePreset = this.override ? this.activePreset : 'follow';
  };

  private up = (e: PointerEvent) => {
    const wasTap = !this.moved && this.pointers.size === 1;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist0 = 0;
    if (wasTap && e.type === 'pointerup') this.onTap(e);
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.userInput();
    this.distT = THREE.MathUtils.clamp(this.distT * Math.exp(e.deltaY * 0.0012), MIN_DIST, this.maxDist());
  };

  private maxDist() { return this.override ? MAX_DIST_OVERRIDE : MAX_DIST; }

  /** Behind Aura, medium distance. */
  recenter() {
    this.override = null;
    this.activePreset = 'follow';
    this.yawT = this.subject.heading() + Math.PI;
    this.pitchT = 0.22;
    this.distT = 5.5;
    this.lastUserInput = -999;
  }

  /** Look at a fixed point (mini-game, wide shots). Pass null to return to Aura. */
  frame(point: THREE.Vector3 | null, dist?: number, pitch?: number, yaw?: number) {
    this.override = point ? point.clone() : null;
    if (dist !== undefined) this.distT = dist;
    if (pitch !== undefined) this.pitchT = pitch;
    if (yaw !== undefined) this.yawT = yaw;
    this.lastUserInput = this.clock;
  }

  /** Cinematic presets matching the concept-art framings (docs/01, docs/05). */
  preset(id: PresetId, places: { sanctuary: THREE.Vector3; rest: THREE.Vector3; restYaw: number }) {
    const h = this.subject.heading();
    this.activePreset = id;
    this.override = null;
    this.lastUserInput = this.clock;
    switch (id) {
      case 'follow': this.recenter(); break;
      case 'portrait': this.yawT = h + 0.35; this.pitchT = 0.02; this.distT = 1.5; break;
      case 'swim_side': this.yawT = h + Math.PI / 2; this.pitchT = 0.05; this.distT = 4.5; break;
      case 'feeding_top': this.yawT = h + 0.4; this.pitchT = 1.05; this.distT = 4.5; break;
      case 'hero_low': this.yawT = h + 0.25; this.pitchT = -0.38; this.distT = 4.2; break;
      case 'sanctuary_wide': this.frame(places.sanctuary, 34, 0.18, Math.PI * 0.12); this.activePreset = id; break;
      case 'rest_chamber': this.frame(places.rest, 7, 0.5, places.restYaw); this.activePreset = id; break;
    }
  }

  update(dt: number) {
    this.clock += dt;
    const target = this.override ?? this.subject.focus(new THREE.Vector3());
    if (!this.focusInit) { this.focusPos.copy(target); this.focusInit = true; }
    this.focusPos.x = damp(this.focusPos.x, target.x, 5, dt);
    this.focusPos.y = damp(this.focusPos.y, target.y, 5, dt);
    this.focusPos.z = damp(this.focusPos.z, target.z, 5, dt);

    // Follow from behind while she swims and the user isn't steering.
    const idleFor = this.clock - this.lastUserInput;
    if (this.autoFollow && !this.override && this.activePreset === 'follow' && idleFor > 2.5 && this.subject.speed() > 0.8) {
      this.yawT = dampAngle(this.yawT, this.subject.heading() + Math.PI, 1.2, dt);
      this.pitchT = damp(this.pitchT, 0.25, 1, dt);
    }

    this.yaw = dampAngle(this.yaw, this.yawT, 7, dt);
    this.pitch = damp(this.pitch, this.pitchT, 7, dt);
    this.dist = damp(this.dist, this.distT, 6, dt);

    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    let d = this.dist;
    // Collision: keep the camera in front of rocks and palace walls.
    this.ray.set(this.focusPos, dir);
    this.ray.far = d + 0.3;
    const hit = this.ray.intersectObjects(this.blockers, true)[0];
    if (hit) d = Math.max(0.6, hit.distance - 0.35);
    const pos = this.focusPos.clone().addScaledVector(dir, d);
    const floor = heightAt(pos.x, pos.z) + 0.45;
    if (pos.y < floor) pos.y = floor;
    pos.y = Math.min(pos.y, 26.5);
    this.camera.position.copy(pos);
    this.camera.lookAt(this.focusPos);
  }
}
