import * as THREE from 'three';

export interface Pickable {
  id: string;
  object: THREE.Object3D;
  label: () => string;
  onClick: (hit: THREE.Intersection) => void;
  enabled?: () => boolean;
  /** Radius of the hover ring; defaults to the object's bounding sphere. */
  ringRadius?: number;
}

function ringTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.strokeStyle = 'rgba(160,255,245,1)';
  x.shadowColor = 'rgba(127,245,232,1)';
  x.shadowBlur = 12;
  x.lineWidth = 5;
  x.beginPath(); x.arc(64, 64, 48, 0, Math.PI * 2); x.stroke();
  return new THREE.CanvasTexture(c);
}

/** Hover highlight and click handling for objects in the world (docs/05). */
export class Picker {
  private items: Pickable[] = [];
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private hasPointer = false;
  private dirty = false;
  hovered: Pickable | null = null;
  private ring: THREE.Sprite;
  private t = 0;
  /** Fallback when the click lands on the seabed. */
  onGround: (p: THREE.Vector3) => void = () => {};
  ground: THREE.Object3D | null = null;

  constructor(private camera: THREE.Camera, private dom: HTMLElement, scene: THREE.Scene, private tooltip: HTMLElement) {
    this.ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(), transparent: true, depthTest: false, blending: THREE.AdditiveBlending }));
    this.ring.visible = false;
    this.ring.renderOrder = 100;
    scene.add(this.ring);
    dom.addEventListener('pointermove', (e) => {
      this.setNdc(e);
      this.hasPointer = true;
      this.dirty = true;
      this.tooltip.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 12}px)`;
    });
    dom.addEventListener('pointerleave', () => { this.hasPointer = false; this.dirty = true; });
  }

  add(p: Pickable) {
    p.object.userData.pickId = p.id;
    this.items.push(p);
  }

  private setNdc(e: PointerEvent | MouseEvent) {
    const r = this.dom.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private hit(): { item: Pickable; hit: THREE.Intersection } | null {
    this.ray.setFromCamera(this.ndc, this.camera);
    const active = this.items.filter((i) => i.object.visible && (i.enabled?.() ?? true));
    const hits = this.ray.intersectObjects(active.map((i) => i.object), true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.pickId) o = o.parent;
      const item = o && active.find((i) => i.id === o!.userData.pickId);
      if (item) return { item, hit: h };
    }
    return null;
  }

  /** Returns true if the tap was handled. */
  click(e: PointerEvent | MouseEvent): boolean {
    this.setNdc(e);
    const h = this.hit();
    if (h) { h.item.onClick(h.hit); return true; }
    if (this.ground) {
      const g = this.ray.intersectObject(this.ground, false)[0];
      if (g && g.distance < 45) { this.onGround(g.point); return true; }
    }
    return false;
  }

  update(dt: number) {
    this.t += dt;
    if (this.dirty) {
      this.dirty = false;
      const h = this.hasPointer ? this.hit() : null;
      this.hovered = h?.item ?? null;
      this.dom.style.cursor = this.hovered ? 'pointer' : 'grab';
      this.tooltip.textContent = this.hovered?.label() ?? '';
      this.tooltip.classList.toggle('show', !!this.hovered);
    }
    if (this.hovered && this.hovered.object.visible) {
      const sphere = new THREE.Box3().setFromObject(this.hovered.object).getBoundingSphere(new THREE.Sphere());
      const r = this.hovered.ringRadius ?? Math.max(0.25, sphere.radius);
      this.ring.position.copy(sphere.center);
      this.ring.scale.setScalar(r * 2.4 * (1 + Math.sin(this.t * 5) * 0.06));
      this.ring.visible = true;
      this.dirty = true; // objects move; keep hover fresh
    } else {
      this.ring.visible = false;
    }
  }
}
