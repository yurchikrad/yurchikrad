import * as THREE from 'three';

/** Deterministic PRNG so the world layout is the same on every load. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const perm = new Uint8Array(512);
{
  const r = mulberry32(1337);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
function grad(h: number, x: number, y: number) {
  const u = h & 1 ? x : -x;
  const v = h & 2 ? y : -y;
  return (h & 4 ? u + v : u - v) * 0.7071;
}
/** 2D Perlin noise in roughly [-1, 1]. */
export function noise2(x: number, y: number) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
  x -= Math.floor(x); y -= Math.floor(y);
  const u = fade(x), v = fade(y);
  const a = perm[X] + Y, b = perm[X + 1] + Y;
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(grad(perm[a], x, y), grad(perm[b], x - 1, y), u),
    THREE.MathUtils.lerp(grad(perm[a + 1], x, y - 1), grad(perm[b + 1], x - 1, y - 1), u),
    v,
  ) * 1.4;
}
export function fbm2(x: number, y: number, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f, y * f); f *= 2; a *= 0.5; }
  return s;
}
export function noise3(x: number, y: number, z: number) {
  return (noise2(x + z * 1.7, y - z * 0.9) + noise2(y * 1.3 - z, x + z * 0.6)) * 0.5;
}

export const damp = (a: number, b: number, lambda: number, dt: number) =>
  THREE.MathUtils.lerp(a, b, 1 - Math.exp(-lambda * dt));

export function dampAngle(a: number, b: number, lambda: number, dt: number) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-lambda * dt));
}

export const smoothstep = THREE.MathUtils.smoothstep;
