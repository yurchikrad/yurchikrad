import * as THREE from 'three';

/** Shared uniforms for every underwater material (time, light depth). */
export const sharedUniforms = {
  uTime: { value: 0 },
  uSurfaceY: { value: 28 },
  uCausticStrength: { value: 1.0 },
};

const causticChunk = /* glsl */ `
varying vec3 vCw;
varying vec3 vCn;
uniform float uTime;
uniform float uSurfaceY;
uniform float uCausticStrength;
#define TAU 6.28318530718
float causticLayer(vec2 uv, float t) {
  vec2 p = mod(uv * TAU, TAU) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
float caustics(vec3 wp, vec3 wn) {
  float up = clamp(wn.y * 0.8 + 0.35, 0.0, 1.0);
  float depthFade = clamp(1.0 - (uSurfaceY - wp.y) / 40.0, 0.15, 1.0);
  vec2 uv = wp.xz / 9.0 + wp.y * 0.02;
  float c = causticLayer(uv, uTime * 0.35) * 0.65 + causticLayer(uv * 1.7 + 0.31, uTime * 0.29) * 0.35;
  return min(c, 2.5) * up * depthFade * uCausticStrength;
}
`;

export interface UnderwaterOptions {
  /** Vertex sway for plants: displacement grows with local height (position.y). */
  sway?: { amount: number; frequency: number };
  /** Disable caustic lighting (e.g. for emissive-only objects). */
  caustics?: boolean;
}

/**
 * Patches a standard/physical material with projected animated caustics and
 * optional plant sway. The caustic term multiplies albedo, like real light.
 */
export function underwater<T extends THREE.MeshStandardMaterial>(mat: T, opts: UnderwaterOptions = {}): T {
  const useCaustics = opts.caustics !== false;
  const sway = opts.sway;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${causticChunk}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${sway ? `{
  vec4 swRoot = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
  swRoot = instanceMatrix * swRoot;
  #endif
  float ph = swRoot.x * 0.37 + swRoot.z * 0.23;
  float h = max(position.y, 0.0);
  float k = h * h * ${sway.amount.toFixed(4)};
  transformed.x += sin(uTime * ${sway.frequency.toFixed(3)} + ph + h * 0.35) * k;
  transformed.z += cos(uTime * ${(sway.frequency * 0.77).toFixed(3)} + ph * 1.3 + h * 0.28) * k * 0.7;
}` : ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  vec4 cw = vec4(transformed, 1.0);
  vec3 cn = objectNormal;
  #ifdef USE_INSTANCING
  cw = instanceMatrix * cw;
  cn = mat3(instanceMatrix) * cn;
  #endif
  vCw = (modelMatrix * cw).xyz;
  vCn = normalize(mat3(modelMatrix) * cn);
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${causticChunk}`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
${useCaustics ? `reflectedLight.directDiffuse += diffuseColor.rgb * caustics(vCw, vCn) * vec3(0.75, 0.95, 1.0) * 1.4;` : ''}`,
      );
  };
  mat.customProgramCacheKey = () => `uw:${useCaustics}:${sway ? sway.amount + '/' + sway.frequency : 'n'}`;
  return mat;
}
