import * as THREE from 'three';
import { createTerrain, heightAt } from './terrain';
import { createBubbleStreams, createGodRays, createMarineSnow, createSkyDome, createSurface, WATER_COLOR } from './atmosphere';
import { createFlora } from './flora';
import { createLandmarks, GROTTO_CENTER, Landmarks, PALACE_CENTER, REST_CENTER } from './landmarks';
import { FishSchools } from './fish';
import { sharedUniforms } from './underwaterMaterial';

export type AreaId = 'sanctuary' | 'coral' | 'palace' | 'treasure' | 'rest';
export interface Area {
  id: AreaId;
  label: string;
  /** Where Aura swims to when exploring this area. */
  point: THREE.Vector3;
  /** Radius used to decide which area someone is in. */
  radius: number;
}

export const CORAL_CENTER = new THREE.Vector3(-26, 0, 12);
export const SURFACE_Y = 28;

export class World {
  scene: THREE.Scene;
  terrain: THREE.Mesh;
  landmarks: Landmarks;
  fish: FishSchools;
  colliders: THREE.Sphere[] = [];
  /** Meshes the camera must not pass through. */
  cameraBlockers: THREE.Object3D[] = [];
  areas: Area[];
  sun: THREE.DirectionalLight;

  constructor(scene: THREE.Scene, quality: 'high' | 'low') {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(WATER_COLOR, 0.03);
    scene.background = WATER_COLOR.clone();
    scene.add(createSkyDome());
    scene.add(createSurface(SURFACE_Y));

    const hemi = new THREE.HemisphereLight('#6fd6e6', '#0b2a30', 1.1);
    scene.add(hemi);
    this.sun = new THREE.DirectionalLight('#d8f4ff', 2.4);
    this.sun.position.set(12, 40, 8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -22; sc.right = sc.top = 22; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);

    this.terrain = createTerrain();
    scene.add(this.terrain);

    const flora = createFlora(CORAL_CENTER, quality);
    scene.add(flora.group);
    this.landmarks = createLandmarks();
    scene.add(this.landmarks.group);
    this.colliders.push(...flora.colliders, ...this.landmarks.colliders);
    scene.traverse((o) => { if (o.userData.cameraBlocker) this.cameraBlockers.push(o); });

    this.fish = new FishSchools(quality);
    scene.add(this.fish.mesh);
    scene.add(createGodRays(SURFACE_Y));
    scene.add(createMarineSnow(quality === 'high' ? 3500 : 1500));
    scene.add(createBubbleStreams(this.landmarks.vents, SURFACE_Y));

    const above = (v: THREE.Vector3, h: number) => v.clone().setY(heightAt(v.x, v.z) + h);
    this.areas = [
      { id: 'sanctuary', label: 'Sanctuary', point: above(new THREE.Vector3(0, 0, 2), 3), radius: 14 },
      { id: 'coral', label: 'Coral Garden', point: above(CORAL_CENTER, 3.2), radius: 18 },
      { id: 'palace', label: 'Nacre Palace', point: above(PALACE_CENTER.clone().add(new THREE.Vector3(0, 0, 21)), 4), radius: 22 },
      { id: 'treasure', label: 'Treasure Grotto', point: above(GROTTO_CENTER.clone().add(new THREE.Vector3(0, 0, 4)), 2.4), radius: 10 },
      { id: 'rest', label: 'Resting Chamber', point: above(REST_CENTER.clone().add(new THREE.Vector3(0, 0, -3)), 3), radius: 10 },
    ];
  }

  area(id: AreaId): Area {
    return this.areas.find((a) => a.id === id)!;
  }

  areaAt(p: THREE.Vector3): Area | null {
    let best: Area | null = null, bestD = Infinity;
    for (const a of this.areas) {
      const d = Math.hypot(p.x - a.point.x, p.z - a.point.z) / a.radius;
      if (d < 1 && d < bestD) { best = a; bestD = d; }
    }
    return best;
  }

  /** Keep the shadow frustum centred on what matters (Aura). */
  focusShadow(p: THREE.Vector3) {
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).add(new THREE.Vector3(12, 40, 8));
  }

  update(dt: number, t: number) {
    sharedUniforms.uTime.value = t;
    this.fish.update(dt, t);
    this.landmarks.update(dt, t);
  }
}
