import * as THREE from 'three';
import { mulberry32 } from '../util';
import { sharedUniforms } from './underwaterMaterial';

export const WATER_COLOR = new THREE.Color('#0a3a48');

/** Gradient dome: dark below, teal at the horizon, bright toward the surface. */
export function createSkyDome(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `varying vec3 vDir;
      void main(){
        float y = vDir.y;
        vec3 deep = vec3(0.008, 0.05, 0.07);
        vec3 hor = vec3(0.04, 0.22, 0.27);
        vec3 up = vec3(0.22, 0.62, 0.68);
        vec3 c = y < 0.0 ? mix(hor, deep, smoothstep(0.0, -0.5, y)) : mix(hor, up, pow(smoothstep(0.0, 1.0, y), 1.6));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

/** Underside of the water surface with Snell's-window brightening and ripples. */
export function createSurface(y: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: sharedUniforms.uTime },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; varying vec3 vW;
      float h(vec2 p){ return sin(p.x)*sin(p.y); }
      void main(){
        vec2 p = vW.xz * 0.12;
        float r = h(p + vec2(uTime*0.4, uTime*0.3)) + 0.5*h(p*2.3 - vec2(uTime*0.5, -uTime*0.2)) + 0.25*h(p*5.1 + uTime*0.7);
        vec3 toCam = cameraPosition - vW;
        float d = length(toCam);
        float straightUp = abs(toCam.y) / d; // 1 = looking straight up
        float window = smoothstep(0.55, 0.95, straightUp);
        vec3 base = mix(vec3(0.07, 0.32, 0.38), vec3(0.75, 0.97, 1.0), window);
        base += r * 0.08 * (0.4 + window);
        float a = mix(0.55, 0.95, window) * exp(-d * 0.006);
        gl_FragColor = vec4(base * (1.0 + window * 0.8), a);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(700, 700, 1, 1), mat);
  m.rotation.x = Math.PI / 2;
  m.position.y = y;
  m.renderOrder = -5;
  return m;
}

/** Volumetric-looking sun shafts: additive cones with soft edges and shimmer. */
export function createGodRays(surfaceY: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'godrays';
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: sharedUniforms.uTime },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 v = normalize(cameraPosition - vW);
        float edge = pow(1.0 - abs(dot(v, vN)), 2.5);
        float core = 1.0 - edge;
        float shimmer = 0.6 + 0.4 * sin(vUv.x * 40.0 + uTime * 0.7) * sin(vUv.x * 17.0 - uTime * 0.45);
        float vert = pow(vUv.y, 1.3) * smoothstep(0.0, 0.25, vUv.y);
        float near = smoothstep(2.0, 14.0, length(cameraPosition - vW));
        float a = core * vert * shimmer * near * 0.09;
        gl_FragColor = vec4(vec3(0.75, 0.95, 1.0) * a, 1.0);
      }`,
  });
  const rnd = mulberry32(77);
  for (let i = 0; i < 14; i++) {
    const h = surfaceY + 2;
    const geo = new THREE.CylinderGeometry(1.2 + rnd() * 2.5, 3 + rnd() * 5, h, 24, 1, true);
    geo.translate(0, h / 2, 0);
    const m = new THREE.Mesh(geo, mat);
    const a = rnd() * Math.PI * 2, r = 4 + rnd() * 55;
    m.position.set(Math.cos(a) * r, -1, Math.sin(a) * r);
    m.rotation.set((rnd() - 0.5) * 0.25 + 0.12, 0, (rnd() - 0.5) * 0.25 - 0.1);
    m.renderOrder = 5;
    g.add(m);
  }
  return g;
}

function softDotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Marine snow that wraps around the camera, so it is everywhere at fixed cost. */
export function createMarineSnow(count: number): THREE.Points {
  const rnd = mulberry32(5);
  const box = 50;
  const p = new Float32Array(count * 3), s = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    p.set([(rnd() - 0.5) * box, (rnd() - 0.5) * box, (rnd() - 0.5) * box], i * 3);
    s[i] = 0.5 + rnd() * 1.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(s, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: sharedUniforms.uTime, uBox: { value: box }, uMap: { value: softDotTexture() } },
    vertexShader: `uniform float uTime; uniform float uBox; attribute float aSize; varying float vA;
      void main(){
        vec3 p = position + vec3(sin(uTime*0.1 + position.y)*0.6, -uTime*0.12, cos(uTime*0.08 + position.x)*0.6);
        p = mod(p - cameraPosition + uBox*0.5, uBox) - uBox*0.5 + cameraPosition;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(uBox*0.5, uBox*0.2, d) * smoothstep(0.3, 1.5, d);
        gl_PointSize = aSize * 22.0 / d;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA;
      void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA * 0.55; gl_FragColor = vec4(vec3(0.8,0.95,0.95), a); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

function bubbleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  x.strokeStyle = 'rgba(255,255,255,0.9)';
  x.lineWidth = 3;
  x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.15)';
  x.fill();
  x.fillStyle = 'rgba(255,255,255,0.95)';
  x.beginPath(); x.arc(22, 22, 6, 0, Math.PI * 2); x.fill();
  return new THREE.CanvasTexture(c);
}

/** Rising bubble streams from vents in the seabed. */
export function createBubbleStreams(vents: THREE.Vector3[], surfaceY: number): THREE.Points {
  const per = 36;
  const count = vents.length * per;
  const rnd = mulberry32(9);
  const base = new Float32Array(count * 3), seed = new Float32Array(count * 2);
  vents.forEach((v, vi) => {
    for (let i = 0; i < per; i++) {
      const k = vi * per + i;
      base.set([v.x, v.y, v.z], k * 3);
      seed.set([rnd(), 0.6 + rnd() * 0.8], k * 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: sharedUniforms.uTime, uTop: { value: surfaceY }, uMap: { value: bubbleTexture() } },
    vertexShader: `uniform float uTime; uniform float uTop; attribute vec2 aSeed; varying float vA;
      void main(){
        float h = uTop - position.y;
        float t = mod(uTime * aSeed.y * 1.6 + aSeed.x * h, h);
        vec3 p = position + vec3(sin(t*2.1 + aSeed.x*20.0)*0.15*(1.0+t*0.05), t, cos(t*1.7 + aSeed.x*13.0)*0.15*(1.0+t*0.05));
        vec4 mv = viewMatrix * vec4(p,1.0);
        vA = smoothstep(0.0, 0.5, t) * smoothstep(h, h - 2.0, t);
        gl_PointSize = (0.05 + aSeed.x * 0.09) * (1.0 + t * 0.02) * 600.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA;
      void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vec3(0.85,1.0,1.0), t.a * vA * 0.8); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}
