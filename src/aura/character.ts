import * as THREE from 'three';
import { damp, dampAngle, mulberry32, noise3 } from '../util';
import { heightAt } from '../world/terrain';
import { underwater } from '../world/underwaterMaterial';
import { finTexture, scaleTexture } from './textures';

export type AuraMode = 'idle' | 'swim' | 'eat' | 'rest' | 'dance';
export type Gesture = 'none' | 'wave' | 'reach' | 'hold' | 'cup' | 'shake' | 'scan' | 'nod';

const TAIL_SEGMENTS = 14;
const SEG_LEN = 0.1;

interface Joint { obj: THREE.Object3D; x: number; z: number }

/**
 * Stand-in for Aura until the M4 asset exists: a jointed, procedurally animated
 * mermaid built from primitives. Same public surface the real rig will expose.
 */
export class AuraCharacter {
  root = new THREE.Group();
  private pose = new THREE.Group();
  private body = new THREE.Group();
  private neck = new THREE.Group();
  head = new THREE.Group();
  private eyes: THREE.Group[] = [];
  private shoulder: Record<'L' | 'R', Joint>;
  private elbow: Record<'L' | 'R', Joint>;
  rightHand = new THREE.Group();
  private tail: THREE.Group[] = [];
  private freckleMat: THREE.MeshStandardMaterial;
  private chest: THREE.Mesh;

  // Hair (verlet strands, world space).
  private hair: THREE.InstancedMesh;
  private strands: { anchor: THREE.Vector3; pts: THREE.Vector3[]; prev: THREE.Vector3[] }[] = [];

  // Locomotion.
  velocity = new THREE.Vector3();
  yaw = 0;
  extraYaw = 0;
  private yawRate = 0;
  private moveTarget: (() => THREE.Vector3) | null = null;
  private arriveDist = 1;
  arrived = false;
  maxSpeed = 2.6;
  speedMul = 1;
  colliders: THREE.Sphere[] = [];
  faceTarget: THREE.Vector3 | null = null;
  lookTarget: THREE.Vector3 | null = null;
  /** When set, locomotion is bypassed and the body is pinned here (rest, games). */
  pinTo: THREE.Vector3 | null = null;

  // Animation state.
  mode: AuraMode = 'idle';
  gesture: Gesture = 'none';
  private gestureT = 0;
  happiness = 50;
  energy = 100;
  private swimBlend = 0;
  private restBlend = 0;
  private danceBlend = 0;
  private tailPhase = 0;
  private blinkT = 2;
  private blink = 0;
  private headYaw = 0;
  private headPitch = 0;
  private time = 0;

  constructor() {
    this.root.name = 'aura';
    this.root.add(this.pose);
    this.pose.add(this.body);

    const skin = underwater(new THREE.MeshPhysicalMaterial({ color: '#d8b39a', roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color('#ffd2c2'), sheenRoughness: 0.6 }));
    const scaleMap = scaleTexture();
    const scaleMat = (c: string) =>
      underwater(new THREE.MeshPhysicalMaterial({
        color: c, map: scaleMap, bumpMap: scaleMap, bumpScale: 1.5, roughness: 0.35, metalness: 0.25,
        iridescence: 0.9, iridescenceIOR: 1.6, clearcoat: 0.6, clearcoatRoughness: 0.25,
      }));
    const fin = new THREE.MeshPhysicalMaterial({ map: finTexture(), transparent: true, opacity: 0.72, side: THREE.DoubleSide, roughness: 0.3, emissive: '#0d3b3b', emissiveIntensity: 0.6, depthWrite: false });
    const nacre = new THREE.MeshPhysicalMaterial({ color: '#f1e6dc', roughness: 0.25, iridescence: 1, clearcoat: 0.8 });
    const gold = new THREE.MeshStandardMaterial({ color: '#e0b860', metalness: 1, roughness: 0.25 });
    const hairMat = underwater(new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }));
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    // Torso: lathe profile, flattened front-to-back.
    const prof = [[0.0, -0.06], [0.15, -0.06], [0.135, 0.08], [0.112, 0.2], [0.13, 0.32], [0.145, 0.42], [0.13, 0.5], [0.07, 0.56], [0.045, 0.6], [0.0, 0.61]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const torsoGeo = new THREE.LatheGeometry(prof, 32);
    torsoGeo.scale(1, 1, 0.72);
    this.chest = add(this.body, torsoGeo, skin);
    // Scaled hip piece: the skin-to-scale transition.
    const hipGeo = new THREE.LatheGeometry([[0.0, -0.12], [0.165, -0.12], [0.16, 0.0], [0.13, 0.12], [0.118, 0.16]].map(([r, y]) => new THREE.Vector2(r, y)), 32);
    hipGeo.scale(1.03, 1, 0.76);
    add(this.body, hipGeo, scaleMat('#1f9a9a'));
    // Shell top.
    for (const s of [-1, 1]) {
      const cup = add(this.body, new THREE.SphereGeometry(0.058, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), nacre, s * 0.055, 0.385, 0.085);
      cup.rotation.x = Math.PI / 2;
      cup.scale.set(1, 0.7, 1);
    }
    // Bioluminescent freckles across the shoulders.
    this.freckleMat = new THREE.MeshStandardMaterial({ color: '#0a2a2a', emissive: '#7ff5e8', emissiveIntensity: 1 });
    const rnd = mulberry32(8);
    const freckles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.004, 6, 4), this.freckleMat, 60);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 60; i++) {
      const a = (rnd() - 0.5) * Math.PI * 1.1 + Math.PI, y = 0.42 + rnd() * 0.12;
      const r = 0.142 - (y - 0.42) * 0.6;
      m4.makeTranslation(Math.sin(a) * r, y, Math.cos(a) * r * 0.72);
      freckles.setMatrixAt(i, m4);
    }
    this.body.add(freckles);

    // Neck and head.
    this.neck.position.set(0, 0.58, 0);
    this.body.add(this.neck);
    add(this.neck, new THREE.CylinderGeometry(0.04, 0.048, 0.12, 14), skin, 0, 0.04, 0);
    this.head.position.set(0, 0.17, 0.01);
    this.neck.add(this.head);
    const skull = add(this.head, new THREE.SphereGeometry(0.1, 32, 24), skin);
    skull.scale.set(0.86, 1.08, 0.98);
    const chin = add(this.head, new THREE.SphereGeometry(0.045, 24, 16), skin, 0, -0.058, 0.032);
    chin.scale.set(1.15, 0.9, 1);
    add(this.head, new THREE.ConeGeometry(0.012, 0.03, 8), skin, 0, -0.005, 0.1).rotation.x = Math.PI / 2;
    const lips = add(this.head, new THREE.TorusGeometry(0.014, 0.0042, 8, 16, Math.PI), new THREE.MeshStandardMaterial({ color: '#c98a86', roughness: 0.35 }), 0, -0.045, 0.083);
    lips.rotation.z = Math.PI; // lower arc: a soft smile
    lips.scale.set(1.2, 0.45, 1);
    const white = new THREE.MeshPhysicalMaterial({ color: '#f4f1ea', roughness: 0.1, clearcoat: 1 });
    const iris = new THREE.MeshPhysicalMaterial({ color: '#1f6e5e', roughness: 0.1, clearcoat: 1, emissive: '#0a2a22', emissiveIntensity: 0.5 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(s * 0.036, 0.012, 0.078);
      add(eye, new THREE.SphereGeometry(0.017, 16, 12), white);
      add(eye, new THREE.SphereGeometry(0.0105, 16, 12), iris, 0, 0, 0.009);
      add(eye, new THREE.SphereGeometry(0.005, 10, 8), new THREE.MeshBasicMaterial({ color: '#050505' }), 0, 0, 0.016);
      this.head.add(eye);
      this.eyes.push(eye);
      const brow = add(this.head, new THREE.CapsuleGeometry(0.004, 0.025, 4, 8), new THREE.MeshStandardMaterial({ color: '#5a3220' }), s * 0.037, 0.04, 0.088);
      brow.rotation.z = Math.PI / 2 - s * 0.12;
    }
    // Hair cap and circlet.
    const cap = add(this.head, new THREE.SphereGeometry(0.108, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), new THREE.MeshStandardMaterial({ color: '#6e3a22', roughness: 0.55 }), 0, 0.012, -0.012);
    cap.scale.set(0.92, 1.08, 1.04);
    cap.rotation.x = -0.8;
    const circlet = add(this.head, new THREE.TorusGeometry(0.096, 0.004, 8, 40), gold, 0, 0.045, -0.005);
    circlet.rotation.x = Math.PI / 2 - 0.3;
    add(this.head, new THREE.SphereGeometry(0.011, 12, 10), nacre, 0, 0.075, 0.08);

    // Arms.
    const makeArm = (side: 'L' | 'R') => {
      const s = side === 'L' ? 1 : -1;
      const sh = new THREE.Group();
      sh.position.set(s * 0.165, 0.5, 0);
      this.body.add(sh);
      add(sh, new THREE.SphereGeometry(0.042, 16, 12), skin);
      add(sh, new THREE.CapsuleGeometry(0.034, 0.22, 6, 12), skin, 0, -0.14, 0);
      const el = new THREE.Group();
      el.position.y = -0.28;
      sh.add(el);
      add(el, new THREE.SphereGeometry(0.031, 12, 10), skin);
      add(el, new THREE.CapsuleGeometry(0.028, 0.2, 6, 12), skin, 0, -0.12, 0);
      const hand = add(el, new THREE.SphereGeometry(0.03, 14, 10), skin, 0, -0.26, 0.005);
      hand.scale.set(0.7, 1.35, 0.45);
      const bracelet = add(el, new THREE.TorusGeometry(0.03, 0.004, 6, 20), gold, 0, -0.22, 0);
      bracelet.rotation.x = Math.PI / 2;
      if (side === 'R') { this.rightHand.position.set(0, -0.29, 0.03); el.add(this.rightHand); }
      return { sh: { obj: sh, x: 0, z: 0 }, el: { obj: el, x: 0, z: 0 } };
    };
    const L = makeArm('L'), R = makeArm('R');
    this.shoulder = { L: L.sh, R: R.sh };
    this.elbow = { L: L.el, R: R.el };

    // Tail: nested segments so rotations accumulate down the spine.
    let parent: THREE.Object3D = this.body;
    const tailColors = [new THREE.Color('#1f9a9a'), new THREE.Color('#1c6fa0'), new THREE.Color('#3b2f8f')];
    for (let i = 0; i < TAIL_SEGMENTS; i++) {
      const u = i / TAIL_SEGMENTS, u2 = (i + 1) / TAIL_SEGMENTS;
      const rad = (v: number) => 0.05 + 0.125 * Math.pow(1 - v, 0.75) * (v < 0.15 ? 0.92 + v * 0.55 : 1);
      const seg = new THREE.Group();
      seg.position.y = i === 0 ? -0.1 : -SEG_LEN;
      parent.add(seg);
      const col = u < 0.5 ? tailColors[0].clone().lerp(tailColors[1], u * 2) : tailColors[1].clone().lerp(tailColors[2], (u - 0.5) * 2);
      const mat = scaleMat('#' + col.getHexString());
      const cyl = new THREE.CylinderGeometry(rad(u), rad(u2), SEG_LEN, 24, 1, true);
      cyl.translate(0, -SEG_LEN / 2, 0);
      cyl.scale(1, 1, 0.78);
      add(seg, cyl, mat);
      const joint = new THREE.SphereGeometry(rad(u), 24, 12);
      joint.scale(1, 0.6, 0.78);
      add(seg, joint, mat);
      this.tail.push(seg);
      parent = seg;
    }
    // Fluke.
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.02);
    shape.bezierCurveTo(0.18, -0.02, 0.38, -0.2, 0.42, -0.5);
    shape.bezierCurveTo(0.28, -0.4, 0.12, -0.32, 0, -0.26);
    shape.bezierCurveTo(-0.12, -0.32, -0.28, -0.4, -0.42, -0.5);
    shape.bezierCurveTo(-0.38, -0.2, -0.18, -0.02, 0, 0.02);
    const flukeGeo = new THREE.ShapeGeometry(shape, 24);
    const fp = flukeGeo.attributes.position as THREE.BufferAttribute, fuv = flukeGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      fuv.setXY(i, fp.getX(i) / 0.84 + 0.5, 1 + fp.getY(i) / 0.52);
      fp.setZ(i, Math.sin(fp.getX(i) * 6) * 0.01);
    }
    const fluke = new THREE.Mesh(flukeGeo, fin);
    fluke.position.y = -SEG_LEN * 0.6;
    fluke.castShadow = true;
    parent.add(fluke);

    // Hair strands.
    const nStrands = 16, nodes = 11;
    const hairGeo = new THREE.CapsuleGeometry(1, 1, 3, 6);
    this.hair = new THREE.InstancedMesh(hairGeo, hairMat, nStrands * nodes);
    this.hair.frustumCulled = false;
    this.hair.castShadow = true;
    const copper = new THREE.Color('#7a3d22'), teal = new THREE.Color('#2e8f8f');
    for (let s = 0; s < nStrands; s++) {
      const th = (-0.62 + (s / (nStrands - 1)) * 1.24) * Math.PI; // -112°..112° from the back
      const anchor = new THREE.Vector3(Math.sin(th) * 0.092, 0.045 - Math.abs(th) * 0.022 + (s % 3) * 0.012, -Math.cos(th) * 0.088 - 0.01);
      const pts: THREE.Vector3[] = [], prev: THREE.Vector3[] = [];
      for (let k = 0; k < nodes; k++) { pts.push(new THREE.Vector3()); prev.push(new THREE.Vector3()); }
      this.strands.push({ anchor, pts, prev });
      for (let k = 0; k < nodes; k++) this.hair.setColorAt(s * nodes + k, copper.clone().lerp(teal, Math.pow(k / (nodes - 1), 1.5)));
    }
  }

  /** Put the hair in the scene (it simulates in world space). */
  attachHairTo(scene: THREE.Scene) {
    scene.add(this.hair);
    this.root.updateMatrixWorld(true);
    for (const s of this.strands) {
      const a = this.head.localToWorld(s.anchor.clone());
      s.pts.forEach((p, k) => { p.copy(a).y -= k * 0.06; s.prev[k].copy(p); });
    }
  }

  get position() { return this.root.position; }

  /** Chest-height point the camera orbits. */
  focusPoint(out = new THREE.Vector3()) {
    return this.chest.localToWorld(out.set(0, 0.35, 0));
  }
  headPoint(out = new THREE.Vector3()) {
    return this.head.localToWorld(out.set(0, 0, 0));
  }

  moveTo(target: THREE.Vector3 | (() => THREE.Vector3), arrive = 1) {
    this.moveTarget = typeof target === 'function' ? target : () => target;
    this.arriveDist = arrive;
    this.arrived = false;
    this.pinTo = null;
  }
  stop() {
    this.moveTarget = null;
    this.arrived = true;
  }

  setGesture(g: Gesture) {
    this.gesture = g;
    this.gestureT = 0;
  }

  update(dt: number, cameraPos: THREE.Vector3) {
    this.time += dt;
    const t = this.time;
    this.gestureT += dt;
    const pos = this.root.position;

    // ── Locomotion ───────────────────────────────────────────────────────
    if (this.pinTo) {
      pos.lerp(this.pinTo, 1 - Math.exp(-3 * dt));
      this.velocity.multiplyScalar(Math.exp(-4 * dt));
    } else {
      const desired = new THREE.Vector3();
      if (this.moveTarget) {
        const tgt = this.moveTarget();
        const to = tgt.clone().sub(pos);
        const dist = to.length();
        if (dist < this.arriveDist) {
          this.moveTarget = null;
          this.arrived = true;
        } else {
          desired.copy(to).normalize().multiplyScalar(this.maxSpeed * this.speedMul * THREE.MathUtils.clamp(dist / 2.5, 0.3, 1));
        }
      }
      for (const c of this.colliders) {
        const d = pos.clone().sub(c.center);
        const gap = d.length() - c.radius;
        if (gap < 1.4) desired.addScaledVector(d.normalize(), (1.4 - gap) * 2.2);
      }
      this.velocity.lerp(desired, 1 - Math.exp(-(this.moveTarget ? 2.2 : 1.8) * dt));
      pos.addScaledVector(this.velocity, dt);
      const floor = heightAt(pos.x, pos.z) + 0.95;
      if (pos.y < floor) { pos.y = damp(pos.y, floor, 8, dt); this.velocity.y = Math.max(this.velocity.y, 0); }
      pos.y = Math.min(pos.y, 24);
    }
    const speed = this.velocity.length();

    // ── Heading and banking ─────────────────────────────────────────────
    let targetYaw = this.yaw;
    const horiz = Math.hypot(this.velocity.x, this.velocity.z);
    if (horiz > 0.35) targetYaw = Math.atan2(this.velocity.x, this.velocity.z);
    else if (this.faceTarget) targetYaw = Math.atan2(this.faceTarget.x - pos.x, this.faceTarget.z - pos.z);
    const prevYaw = this.yaw;
    this.yaw = dampAngle(this.yaw, targetYaw, horiz > 0.35 ? 2.5 : 3.5, dt);
    this.yawRate = damp(this.yawRate, (this.yaw - prevYaw) / Math.max(dt, 1e-4), 4, dt);
    this.root.rotation.y = this.yaw + this.extraYaw;

    // ── Body pose blends ─────────────────────────────────────────────────
    const swimming = this.mode !== 'rest' && speed > 0.3;
    this.swimBlend = damp(this.swimBlend, swimming ? THREE.MathUtils.clamp((speed - 0.3) / 1.3, 0, 1) : 0, 3, dt);
    this.restBlend = damp(this.restBlend, this.mode === 'rest' ? 1 : 0, 1.8, dt);
    this.danceBlend = damp(this.danceBlend, this.mode === 'dance' ? 1 : 0, 3, dt);
    const climb = THREE.MathUtils.clamp(this.velocity.y / Math.max(speed, 0.6), -0.8, 0.8);
    const bob = Math.sin(t * 1.1) * 0.045 * (1 - this.restBlend);
    this.pose.position.y = bob;
    this.pose.rotation.x = this.swimBlend * (1.3 - climb * 0.7) + this.restBlend * 0.15;
    this.pose.rotation.z = THREE.MathUtils.clamp(-this.yawRate * 0.35, -0.5, 0.5) * this.swimBlend
      + this.restBlend * 1.35
      + this.danceBlend * Math.sin(t * 3.2) * 0.22;
    // Breathing.
    const breath = 1 + Math.sin(t * (this.mode === 'rest' ? 1.2 : 1.9)) * 0.012;
    this.chest.scale.set(breath, 1, breath);

    // ── Tail propulsion ─────────────────────────────────────────────────
    const freq = THREE.MathUtils.lerp(0.35, 0.7 + speed * 0.55, this.swimBlend) * (1 - this.restBlend * 0.7);
    this.tailPhase += freq * dt * Math.PI * 2;
    const amp = THREE.MathUtils.lerp(0.05, 0.13, this.swimBlend) * (1 - this.restBlend * 0.8);
    for (let i = 0; i < this.tail.length; i++) {
      const u = i / this.tail.length;
      const wave = Math.sin(this.tailPhase - i * 0.55) * amp * (0.3 + u * 0.9);
      const idleCurve = (1 - this.swimBlend) * (1 - this.restBlend) * (i < 6 ? 0.035 : -0.02);
      const seg = this.tail[i];
      seg.rotation.x = damp(seg.rotation.x, wave + idleCurve + this.restBlend * 0.19, 10, dt);
      seg.rotation.z = damp(seg.rotation.z, this.danceBlend * Math.sin(t * 3.2 - i * 0.4) * 0.06 + this.restBlend * 0.03, 8, dt);
    }

    // ── Arms (targets by mode, overridden by gesture) ───────────────────
    const tg = { Lsx: 0, Lsz: 0.35, Lex: -0.35, Rsx: 0, Rsz: -0.35, Rex: -0.35 };
    const scull = Math.sin(t * 1.7);
    tg.Lsx = scull * 0.22; tg.Rsx = -scull * 0.22;
    tg.Lex = -0.45 + Math.sin(t * 1.7 + 1) * 0.2; tg.Rex = -0.45 + Math.sin(t * 1.7 + 1.3) * 0.2;
    if (this.swimBlend > 0.4) Object.assign(tg, { Lsx: 0.3, Lsz: 0.12, Lex: -0.1, Rsx: 0.3, Rsz: -0.12, Rex: -0.1 });
    if (this.mode === 'rest') Object.assign(tg, { Lsx: -0.9, Lsz: 0.1, Lex: -1.9, Rsx: -0.6, Rsz: -0.2, Rex: -1.5 });
    if (this.mode === 'dance') {
      const f = Math.sin(t * 3.2);
      Object.assign(tg, { Lsx: -0.2, Lsz: 2.5 + f * 0.25, Lex: -0.4 - f * 0.3, Rsx: -0.2, Rsz: -2.5 + f * 0.25, Rex: -0.4 + f * 0.3 });
    }
    if (this.mode === 'eat') {
      const chew = Math.sin(t * 7) * 0.08;
      Object.assign(tg, { Lsx: -0.95, Lsz: -0.3, Lex: -1.75 + chew, Rsx: -0.95, Rsz: 0.3, Rex: -1.75 + chew });
    }
    const gt = this.gestureT;
    switch (this.gesture) {
      case 'wave': Object.assign(tg, { Rsx: -0.25, Rsz: -2.45 + Math.sin(gt * 9) * 0.28, Rex: -0.5 }); break;
      case 'reach': Object.assign(tg, { Rsx: -1.35, Rsz: -0.12, Rex: -0.05 }); break;
      case 'hold': Object.assign(tg, { Rsx: -1.15, Rsz: 0.15, Rex: -1.0 }); break;
      case 'cup': Object.assign(tg, { Lsx: -0.95, Lsz: -0.15, Lex: -0.7, Rsx: -0.95, Rsz: 0.15, Rex: -0.7 }); break;
    }
    const k = 9;
    const apply = (j: Joint, x: number, z: number) => {
      j.x = damp(j.x, x, k, dt); j.z = damp(j.z, z, k, dt);
      j.obj.rotation.x = j.x; j.obj.rotation.z = j.z;
    };
    apply(this.shoulder.L, tg.Lsx, tg.Lsz);
    apply(this.shoulder.R, tg.Rsx, tg.Rsz);
    apply(this.elbow.L, tg.Lex, 0);
    apply(this.elbow.R, tg.Rex, 0);

    // ── Head look, gestures and blinking ────────────────────────────────
    const look = this.lookTarget ?? (pos.distanceTo(cameraPos) < 10 && this.swimBlend < 0.5 ? cameraPos : null);
    let yawT = 0, pitchT = 0;
    if (look) {
      const hp = this.headPoint();
      const d = look.clone().sub(hp);
      const bodyYaw = this.root.rotation.y;
      let rel = Math.atan2(d.x, d.z) - bodyYaw;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      yawT = THREE.MathUtils.clamp(rel, -1.0, 1.0) * (1 - this.restBlend);
      pitchT = THREE.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.5, 0.45) * (1 - this.restBlend);
    }
    if (this.gesture === 'shake') yawT += Math.sin(gt * 13) * 0.4 * Math.max(0, 1 - gt / 1.4);
    if (this.gesture === 'nod') pitchT += Math.sin(gt * 10) * 0.2 * Math.max(0, 1 - gt / 1.2);
    if (this.gesture === 'scan') yawT = Math.sin(gt * 1.3) * 0.9;
    pitchT -= this.swimBlend * 0.9;
    if (this.mode === 'eat') pitchT += 0.15;
    this.headYaw = damp(this.headYaw, yawT, 6, dt);
    this.headPitch = damp(this.headPitch, pitchT, 6, dt);
    this.neck.rotation.set(this.headPitch * 0.4, this.headYaw * 0.4, 0);
    this.head.rotation.set(this.headPitch * 0.6, this.headYaw * 0.6, this.restBlend * 0.2);

    this.blinkT -= dt;
    if (this.blinkT <= 0) {
      this.blink = 0.15;
      this.blinkT = 2 + Math.random() * 4 + (Math.random() < 0.15 ? -1.8 : 0);
    }
    this.blink = Math.max(0, this.blink - dt);
    const closed = this.restBlend > 0.6 ? 1 : this.blink > 0 ? Math.sin((this.blink / 0.15) * Math.PI) : 0;
    for (const e of this.eyes) e.scale.y = 1 - closed * 0.92;

    this.freckleMat.emissiveIntensity = 0.3 + (this.happiness / 100) * 2.6;
    this.root.updateMatrixWorld(true);
    this.updateHair(dt, t);
  }

  private updateHair(dt: number, t: number) {
    // Substep at ≤1/60 s and slide the anchors along the head's path, so slow
    // frames don't teleport the roots and whip the strands.
    const n = Math.min(8, Math.max(1, Math.ceil(dt * 60)));
    const h = dt / n;
    const targets = this.strands.map((s) => this.head.localToWorld(s.anchor.clone()));
    for (let i = 1; i <= n; i++) {
      this.strands.forEach((s, si) => s.pts[0].lerpVectors(s.prev[0], targets[si], i / n));
      this.stepHair(h, t);
    }
    this.strands.forEach((s, si) => s.prev[0].copy(targets[si]));
    this.writeHairInstances();
  }

  /** Hair node positions relative to the head, for QA. */
  hairDebug() { return this.strands.map((s) => s.pts.map((p) => this.head.worldToLocal(p.clone()).toArray().map((v) => +v.toFixed(2)))); }

  private stepHair(h: number, t: number) {
    const headC = this.head.localToWorld(new THREE.Vector3(0, 0.0, 0));
    const chestC = this.chest.localToWorld(new THREE.Vector3(0, 0.38, -0.02));
    const segLen = 0.055;
    this.strands.forEach((s, si) => {
      const pts = s.pts, prev = s.prev;
      for (let k = 1; k < pts.length; k++) {
        const p = pts[k];
        const vel = p.clone().sub(prev[k]).multiplyScalar(0.96).clampLength(0, 0.05);
        prev[k].copy(p);
        const cur = new THREE.Vector3(
          noise3(p.x * 0.8, p.y * 0.8, t * 0.4 + si) * 0.9,
          -3.2,
          noise3(p.z * 0.8 + 9, p.y * 0.8, t * 0.4) * 0.9 - 0.8,
        );
        p.add(vel).addScaledVector(cur, h * h);
      }
      for (let it = 0; it < 4; it++) {
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          const d = b.clone().sub(a);
          const len = d.length() || 1e-6;
          b.copy(a).addScaledVector(d, segLen / len);
          for (const [c, r] of [[headC, 0.115], [chestC, 0.17]] as const) {
            const off = b.clone().sub(c);
            const l = off.length();
            if (l < r) b.copy(c).addScaledVector(off, r / Math.max(l, 1e-5));
          }
        }
      }
    });
  }

  private writeHairInstances() {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const segLen = 0.055;
    this.strands.forEach((s, si) => {
      const pts = s.pts;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[Math.min(k + 1, pts.length - 1)];
        const dir = k < pts.length - 1 ? b.clone().sub(a).normalize() : a.clone().sub(pts[k - 1]).normalize();
        q.setFromUnitVectors(up, dir);
        const r = 0.02 * (1 - (k / pts.length) * 0.55);
        m4.compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(r, segLen * 0.3, r * 0.75));
        this.hair.setMatrixAt(si * pts.length + k, m4);
      }
    });
    this.hair.instanceMatrix.needsUpdate = true;
  }
}
