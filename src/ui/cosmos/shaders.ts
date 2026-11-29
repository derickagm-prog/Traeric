/** GLSL for the universe view. Kept simple so it runs on software WebGL. */

/**
 * The node lattice. One texel of uData per node:
 * R free energy, G signal value, B 1 if the signal is the creator's, A 1 on a processing core.
 */
export const LATTICE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const LATTICE_FRAG = /* glsl */ `
uniform sampler2D uData;
uniform float uSize;
uniform float uShowEnergy;
uniform float uShowSignals;
uniform vec3 uEnergyLow;
uniform vec3 uEnergyHigh;
uniform vec3 uCore;
uniform vec3 uSignal;
uniform vec3 uCreator;
varying vec2 vUv;

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize; // node y grows along +z
  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5;
  vec4 d = texture2D(uData, (cell + 0.5) / uSize);

  // Nodes per pixel: how much lattice detail can be resolved at this distance.
  float px = max(fwidth(p.x), fwidth(p.y));
  float detail = 1.0 - smoothstep(0.12, 0.45, px);
  float aa = px * 1.2 + 0.004;

  float box = max(abs(f.x), abs(f.y));
  float pad = mix(1.0, 1.0 - smoothstep(0.34 - aa, 0.34 + aa, box), detail);

  // Links between neighbouring nodes (the 4-neighbourhood organisms move and act along).
  float lineD = min(abs(f.x), abs(f.y));
  float trace = (1.0 - smoothstep(0.0, 0.02 + aa, lineD)) * detail;

  float e = d.r * uShowEnergy;
  float t = pow(e, 0.5);
  vec3 energy = mix(uEnergyLow * 0.25, uEnergyLow, smoothstep(0.0, 0.25, t));
  energy = mix(energy, uEnergyHigh, smoothstep(0.2, 0.85, t));
  energy = mix(energy, vec3(1.0), smoothstep(0.85, 1.0, t) * 0.6);
  energy *= 0.08 + 0.92 * t;

  vec3 col = vec3(0.010, 0.016, 0.034);            // the substrate
  col += vec3(0.020, 0.045, 0.085) * trace;         // lattice links
  col += vec3(0.012, 0.022, 0.045) * pad * detail;  // empty node pad
  col += energy * pad;

  // Signal stored on the node: a frame around the pad (a wash when far away).
  float hasSig = step(0.5 / 255.0, d.g) * uShowSignals;
  if (hasSig > 0.0) {
    vec3 sc = mix(uSignal, uCreator, step(0.5, d.b));
    float frame = smoothstep(0.36 - aa, 0.36 + aa, box) * (1.0 - smoothstep(0.45 - aa, 0.45 + aa, box));
    float amt = mix(0.55, frame, detail) * (0.55 + 0.45 * d.g);
    col = mix(col, sc, amt * 0.9);
  }

  // Processing core: a bright ring on its node.
  if (d.a > 0.5) {
    float r = length(f);
    float ring = smoothstep(0.26 - aa, 0.26 + aa, r) * (1.0 - smoothstep(0.40 - aa, 0.40 + aa, r));
    float dotc = 1.0 - smoothstep(0.08 - aa, 0.08 + aa, r);
    col += uCore * mix(0.9, ring + dotc, detail);
  }

  gl_FragColor = vec4(col, 1.0);
}`;

/** Organisms: one box per organism. Footprint = genome length, height and brightness = energy. */
export const ORG_VERT = /* glsl */ `
uniform float uSize;
uniform float uMix;
attribute vec2 aPrev;
attribute vec2 aCur;
attribute vec3 aColor;
attribute vec2 aDims; // width, height
varying vec3 vColor;
void main() {
  vec2 n = mix(aPrev, aCur, uMix) + 0.5 - uSize * 0.5;
  vec3 pos = vec3(position.x * aDims.x + n.x, position.y * aDims.y, position.z * aDims.x + n.y);
  float shade = normal.y > 0.5 ? 1.25 : (abs(normal.x) > 0.5 ? 0.62 : 0.82);
  vColor = aColor * shade * (0.45 + 0.55 * position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`;

export const ORG_FRAG = /* glsl */ `
varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor, 1.0); }`;

/** Light an organism casts on the lattice under it (same instance buffers as the boxes). */
export const HALO_VERT = /* glsl */ `
uniform float uSize;
uniform float uMix;
attribute vec2 aPrev;
attribute vec2 aCur;
attribute vec3 aColor;
attribute vec2 aDims;
varying vec3 vColor;
varying vec2 vP;
void main() {
  vec2 n = mix(aPrev, aCur, uMix) + 0.5 - uSize * 0.5;
  float s = 1.1 + aDims.x * 1.6;
  vP = position.xz * 2.0;
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * s + n.x, 0.03, position.z * s + n.y, 1.0);
}`;

export const HALO_FRAG = /* glsl */ `
varying vec3 vColor;
varying vec2 vP;
void main() {
  float a = max(0.0, 1.0 - length(vP));
  gl_FragColor = vec4(vColor * a * a * 0.42, 1.0);
}`;

/** Processing-core pylons. */
export const PYLON_VERT = /* glsl */ `
uniform float uSize;
uniform float uMinWidth;
attribute vec2 aPos;
varying float vH;
void main() {
  vec2 n = aPos + 0.5 - uSize * 0.5;
  vH = position.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * uMinWidth + n.x, position.y * 5.0, position.z * uMinWidth + n.y, 1.0);
}`;

export const PYLON_FRAG = /* glsl */ `
uniform vec3 uCore;
varying float vH;
void main() {
  float a = (1.0 - vH);
  gl_FragColor = vec4(uCore * (0.22 + 0.6 * a * a + 0.4 * step(0.94, vH)), 1.0);
}`;

/** Pulse traces between two nodes. */
export const LINE_VERT = /* glsl */ `
uniform float uTime;
uniform float uLife;
attribute vec3 aColor;
attribute float aBirth;
varying vec3 vColor;
void main() {
  float k = clamp(1.0 - (uTime - aBirth) / uLife, 0.0, 1.0);
  vColor = aColor * k;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const LINE_FRAG = /* glsl */ `
varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor, 1.0); }`;

/** Pulse flashes on a node. aKind: 0 disc (arrival), 1 expanding ring (emission), 2 collapsing ring (death). */
export const FLASH_VERT = /* glsl */ `
uniform float uTime;
uniform float uLife;
uniform float uSize;
attribute vec2 aPos;
attribute vec3 aColor;
attribute float aBirth;
attribute float aKind;
varying vec3 vColor;
varying vec2 vP;
varying float vAge;
varying float vKind;
void main() {
  vAge = clamp((uTime - aBirth) / uLife, 0.0, 1.0);
  vKind = aKind;
  vColor = aColor;
  vP = position.xz * 2.0;
  vec2 n = aPos + 0.5 - uSize * 0.5;
  float s = aKind < 0.5 ? 1.7 : (aKind < 1.5 ? 2.2 : 1.5);
  float hide = vAge >= 1.0 ? 0.0 : 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * s * hide + n.x, 0.06, position.z * s * hide + n.y, 1.0);
}`;

export const FLASH_FRAG = /* glsl */ `
varying vec3 vColor;
varying vec2 vP;
varying float vAge;
varying float vKind;
void main() {
  float r = length(vP);
  float a;
  if (vKind < 0.5) {
    a = max(0.0, 1.0 - r);
    a = a * a * 0.8;
  } else {
    float rr = vKind < 1.5 ? 0.25 + 0.7 * vAge : 0.95 - 0.7 * vAge;
    a = max(0.0, 1.0 - abs(r - rr) / 0.16) * (vKind < 1.5 ? 0.8 : 0.5);
  }
  gl_FragColor = vec4(vColor * a * (1.0 - vAge), 1.0);
}`;
