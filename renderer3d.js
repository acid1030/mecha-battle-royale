// Zero-dependency WebGL1 3D Space Mecha Renderer
// Features: procedural nebula skybox, 3D starfield, articulated 3D mechs with thrusters & twin railguns,
// tumbling faceted asteroids, ringed planets, pulsing stars, 3D glowing ricochet laser ribbons, and raycast mouse aiming.

import { ARENA_WIDTH, ARENA_HEIGHT, GRID_SIZE, clamp, raycastArena } from './maps.js?v=5';

// ==================== COMPACT MAT4 & VEC3 MATH ====================
function mat4Identity(out = new Float32Array(16)) {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  return out;
}

function mat4Multiply(a, b, out = new Float32Array(16)) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  for (let i = 0; i < 4; i++) {
    const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
    out[i * 4]     = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
  }
  return out;
}

function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function mat4Invert(a) {
  const out = new Float32Array(16);
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return mat4Identity(out);
  det = 1.0 / det;

  out[0]  = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1]  = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2]  = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3]  = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4]  = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5]  = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6]  = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7]  = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8]  = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9]  = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

function mat4TRS(tx, ty, tz, rx, ry, rz, sx, sy, sz) {
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);

  // R = Ry * Rx * Rz
  const r00 = cy * cz + syr * sxr * szr;
  const r01 = cz * syr * sxr - cy * szr;
  const r02 = cx * syr;
  const r10 = cx * szr;
  const r11 = cx * cz;
  const r12 = -sxr;
  const r20 = cy * sxr * szr - cz * syr;
  const r21 = cy * cz * sxr + syr * szr;
  const r22 = cy * cx;

  const out = new Float32Array(16);
  out[0] = r00 * sx; out[1] = r10 * sx; out[2] = r20 * sx; out[3] = 0;
  out[4] = r01 * sy; out[5] = r11 * sy; out[6] = r21 * sy; out[7] = 0;
  out[8] = r02 * sz; out[9] = r12 * sz; out[10] = r22 * sz; out[11] = 0;
  out[12] = tx;      out[13] = ty;      out[14] = tz;      out[15] = 1;
  return out;
}

// ==================== PROCEDURAL MESH BUILDERS ====================
function createBoxData() {
  const pos = [];
  const norm = [];
  const faces = [
    { n: [0, 0, 1],  v: [[-0.5,-0.5,0.5], [0.5,-0.5,0.5], [0.5,0.5,0.5], [-0.5,0.5,0.5]] },
    { n: [0, 0, -1], v: [[0.5,-0.5,-0.5], [-0.5,-0.5,-0.5], [-0.5,0.5,-0.5], [0.5,0.5,-0.5]] },
    { n: [0, 1, 0],  v: [[-0.5,0.5,0.5], [0.5,0.5,0.5], [0.5,0.5,-0.5], [-0.5,0.5,-0.5]] },
    { n: [0, -1, 0], v: [[-0.5,-0.5,-0.5], [0.5,-0.5,-0.5], [0.5,-0.5,0.5], [-0.5,-0.5,0.5]] },
    { n: [1, 0, 0],  v: [[0.5,-0.5,0.5], [0.5,-0.5,-0.5], [0.5,0.5,-0.5], [0.5,0.5,0.5]] },
    { n: [-1, 0, 0], v: [[-0.5,-0.5,-0.5], [-0.5,-0.5,0.5], [-0.5,0.5,0.5], [-0.5,0.5,-0.5]] },
  ];
  for (const f of faces) {
    const idx = [0, 1, 2, 0, 2, 3];
    for (const i of idx) {
      pos.push(...f.v[i]);
      norm.push(...f.n);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), count: pos.length / 3 };
}

function createSphereData(latBands = 18, lonBands = 26) {
  const pos = [];
  const norm = [];
  const verts = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let lon = 0; lon <= lonBands; lon++) {
      const phi = (lon * 2 * Math.PI) / lonBands;
      const x = Math.cos(phi) * sinT;
      const y = cosT;
      const z = Math.sin(phi) * sinT;
      verts.push([x, y, z]);
    }
  }

  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      const tri = [first, second, first + 1, second, second + 1, first + 1];
      for (const idx of tri) {
        const v = verts[idx];
        pos.push(v[0], v[1], v[2]);
        norm.push(v[0], v[1], v[2]);
      }
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), count: pos.length / 3 };
}

function createConeData(segments = 12) {
  const pos = [];
  const norm = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = Math.cos(a0) * 0.5, z0 = Math.sin(a0) * 0.5;
    const x1 = Math.cos(a1) * 0.5, z1 = Math.sin(a1) * 0.5;
    const nMid = (a0 + a1) * 0.5;
    const nx = Math.cos(nMid), nz = Math.sin(nMid);

    // Side triangle (tip at y = 0.5, base at y = -0.5)
    pos.push(0, 0.5, 0, x1, -0.5, z1, x0, -0.5, z0);
    norm.push(nx, 0.35, nz, nx, 0.35, nz, nx, 0.35, nz);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), count: pos.length / 3 };
}

function createRingDiskData(innerR = 1.3, outerR = 1.9, segments = 48) {
  const pos = [];
  const norm = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    const p0 = [c0 * innerR, 0, s0 * innerR];
    const p1 = [c0 * outerR, 0, s0 * outerR];
    const p2 = [c1 * outerR, 0, s1 * outerR];
    const p3 = [c1 * innerR, 0, s1 * innerR];

    // Top face
    pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    for (let k = 0; k < 6; k++) norm.push(0, 1, 0);
    // Bottom face
    pos.push(...p0, ...p2, ...p1, ...p0, ...p3, ...p2);
    for (let k = 0; k < 6; k++) norm.push(0, -1, 0);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), count: pos.length / 3 };
}

// Deterministic jagged faceted asteroid (subdivided icosahedron + rocky displacement)
function createAsteroidData(seed = 1) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  });

  let faces = [
    [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
    [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
    [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
    [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1],
  ];

  // Subdivide once (80 triangles -> crisp rocky facets)
  const midCache = new Map();
  function midpoint(i1, i2) {
    const key = i1 < i2 ? `${i1}_${i2}` : `${i2}_${i1}`;
    if (midCache.has(key)) return midCache.get(key);
    const a = verts[i1], b = verts[i2];
    const m = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
    const l = Math.hypot(m[0], m[1], m[2]);
    const idx = verts.length;
    verts.push([m[0] / l, m[1] / l, m[2] / l]);
    midCache.set(key, idx);
    return idx;
  }

  const nextFaces = [];
  for (const [a, b, c] of faces) {
    const ab = midpoint(a, b);
    const bc = midpoint(b, c);
    const ca = midpoint(c, a);
    nextFaces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
  }
  faces = nextFaces;

  // Rocky organic displacement using layered trig harmonics
  const s1 = seed * 1.37;
  const s2 = seed * 2.91;
  verts = verts.map(([x, y, z]) => {
    const n1 = Math.sin(x * 3.1 + s1) * Math.cos(y * 2.7 - s2) * Math.sin(z * 3.3 + s1 * 0.5);
    const n2 = Math.sin((x + y) * 5.2 + s2) * Math.cos((y - z) * 4.8 + s1) * 0.45;
    const crater = Math.max(0, Math.sin(x * 4.4 - z * 3.9 + s2)) * 0.14;
    const r = 0.88 + n1 * 0.16 + n2 * 0.1 - crater;
    // Slight squash on Y so asteroids read naturally at orbital angle
    return [x * r, y * r * 0.84, z * r];
  });

  // Flat normals per triangle for crisp chiseled sci-fi asteroid look
  const pos = [];
  const norm = [];
  for (const [ia, ib, ic] of faces) {
    const a = verts[ia], b = verts[ib], c = verts[ic];
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    pos.push(...a, ...b, ...c);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), count: pos.length / 3 };
}

// ==================== SHADERS ====================
const NEBULA_VS = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.999, 1.0);
  }
`;

const NEBULA_FS = `
  precision mediump float;
  varying vec2 vUv;
  uniform float uTime;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.06 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(1.9, 1.05);
    float t = uTime * 0.015;

    float n1 = fbm(p * 2.1 + vec2(t, -t * 0.6));
    float n2 = fbm(p * 3.4 - vec2(t * 0.8, t * 0.5) + n1 * 0.9);

    vec3 deep = vec3(0.018, 0.028, 0.058);
    vec3 indigo = vec3(0.07, 0.06, 0.19);
    vec3 cyan = vec3(0.03, 0.18, 0.28);
    vec3 magenta = vec3(0.22, 0.06, 0.24);

    vec3 col = deep;
    col = mix(col, indigo, smoothstep(0.28, 0.78, n1) * 0.85);
    col = mix(col, cyan, smoothstep(0.42, 0.86, n2) * 0.65);
    col += magenta * pow(max(0.0, n1 * n2 - 0.12), 1.8) * 1.4;

    // Distant cosmic horizon glow near top of screen
    float horizon = exp(-pow((uv.y - 0.82) * 3.0, 2.0)) * 0.22;
    col += vec3(0.12, 0.24, 0.45) * horizon;

    // Subtle radial vignette
    float vig = 1.0 - dot(p * 0.52, p * 0.52);
    col *= clamp(vig + 0.15, 0.45, 1.05);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const STAR_VS = `
  attribute vec3 aPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  uniform mat4 uViewProj;
  uniform float uTime;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vColor = aColor;
    vTwinkle = 0.68 + 0.32 * sin(uTime * 2.2 + aPhase);
    gl_Position = uViewProj * vec4(aPos, 1.0);
    gl_PointSize = aSize * (0.85 + 0.25 * vTwinkle);
  }
`;

const STAR_FS = `
  precision mediump float;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 1.8);
    gl_FragColor = vec4(vColor * (1.25 * vTwinkle), glow * vTwinkle);
  }
`;

const MESH_VS = `
  attribute vec3 aPos;
  attribute vec3 aNorm;
  uniform mat4 uModel;
  uniform mat4 uViewProj;
  varying vec3 vWorldPos;
  varying vec3 vNorm;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = aPos;
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNorm = normalize(mat3(uModel) * aNorm);
    gl_Position = uViewProj * wp;
  }
`;

const MESH_FS = `
  precision mediump float;
  varying vec3 vWorldPos;
  varying vec3 vNorm;
  varying vec3 vLocalPos;

  uniform vec3 uCamPos;
  uniform vec3 uColor;
  uniform vec3 uAccent;
  uniform vec3 uEmissive;
  uniform float uAlpha;
  uniform float uRimStrength;
  uniform float uPatternMode; // 0: standard, 1: banded planet, 2: asteroid veins, 3: glowing star, 4: planetary ring

  void main() {
    vec3 N = normalize(vNorm);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L1 = normalize(vec3(0.45, 0.82, 0.35));
    vec3 L2 = normalize(vec3(-0.7, 0.35, -0.6));

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0) * 0.38;
    vec3 H = normalize(L1 + V);
    float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.42;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);

    vec3 baseCol = uColor;
    vec3 em = uEmissive;

    if (uPatternMode > 0.5 && uPatternMode < 1.5) {
      // Banded gas giant planet
      float band = 0.5 + 0.5 * sin(vLocalPos.y * 14.0 + sin(vLocalPos.x * 5.0) * 0.8);
      baseCol = mix(uColor * 0.72, uAccent, band * 0.55);
    } else if (uPatternMode > 1.5 && uPatternMode < 2.5) {
      // Asteroid mineral strata & glowing ore crevices
      float ridge = abs(sin(vLocalPos.x * 7.5 + vLocalPos.z * 6.2) * cos(vLocalPos.y * 8.0));
      float vein = smoothstep(0.84, 0.97, ridge);
      baseCol = mix(uColor * 0.85, uColor * 1.15, ridge);
      em += uAccent * vein * 0.55;
    } else if (uPatternMode > 2.5 && uPatternMode < 3.5) {
      // Radiant Star surface
      float plasma = 0.5 + 0.5 * sin(vLocalPos.x * 9.0 + vLocalPos.y * 7.0) * cos(vLocalPos.z * 8.5);
      baseCol = mix(uColor, uAccent, plasma);
      em += mix(uColor, uAccent, plasma) * 0.95;
    } else if (uPatternMode > 3.5) {
      // Concentric translucent planetary rings
      float r = length(vLocalPos.xz);
      float stripe = 0.55 + 0.45 * sin(r * 28.0);
      vec3 ringCol = mix(uColor, uAccent, stripe);
      float ringAlpha = uAlpha * (0.45 + 0.55 * stripe);
      gl_FragColor = vec4(ringCol + uEmissive, ringAlpha);
      return;
    }

    vec3 lit = baseCol * (0.28 + diff1 * 0.86 + diff2) + vec3(spec) * 0.7;
    lit += uAccent * fresnel * uRimStrength;
    lit += em;

    gl_FragColor = vec4(lit, uAlpha);
  }
`;

const UNLIT_VS = `
  attribute vec3 aPos;
  attribute vec4 aColor;
  uniform mat4 uViewProj;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }
`;

const UNLIT_FS = `
  precision mediump float;
  varying vec4 vColor;
  void main() {
    gl_FragColor = vColor;
  }
`;

// ==================== WEBGL RENDERER CLASS ====================
export class SpaceRenderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });

    if (!this.gl) {
      this.supported = false;
      return;
    }
    this.supported = true;

    const gl = this.gl;
    this.nebulaProg = this.createProgram(NEBULA_VS, NEBULA_FS);
    this.starProg = this.createProgram(STAR_VS, STAR_FS);
    this.meshProg = this.createProgram(MESH_VS, MESH_FS);
    this.unlitProg = this.createProgram(UNLIT_VS, UNLIT_FS);

    // Fullscreen quad for nebula backdrop
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    // Core procedural meshes
    this.boxMesh = this.uploadMesh(createBoxData());
    this.sphereMesh = this.uploadMesh(createSphereData(18, 26));
    this.coneMesh = this.uploadMesh(createConeData(12));
    this.ringMesh = this.uploadMesh(createRingDiskData(1.26, 1.92, 48));
    this.asteroidMeshes = new Map();

    // Dynamic geometry buffer for glowing ribbons, rings, grid, orbits, aim sight
    this.dynBuf = gl.createBuffer();

    // 3D Starfield (950 stars around the arena)
    this.initStarfield(950);

    // Camera state
    this.camPos = [0, 750, 650];
    this.camTarget = [0, -10, 14];
    this.viewProj = mat4Identity();
    this.invViewProj = mat4Identity();
    this.time = 0;

    // Border impact flash timers (left, right, top, bottom)
    this.borderFlash = [0, 0, 0, 0];
    this.enabledAttribs = new Set();
  }

  setAttrib(loc, buf, size, stride = 0, offset = 0) {
    if (loc < 0) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
    this.enabledAttribs.add(loc);
  }

  clearAttribsExcept(keepList) {
    const gl = this.gl;
    for (const loc of Array.from(this.enabledAttribs)) {
      if (!keepList.includes(loc)) {
        gl.disableVertexAttribArray(loc);
        this.enabledAttribs.delete(loc);
      }
    }
  }

  compileShader(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('WebGL shader error:', gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  createProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const prog = gl.createProgram();
    gl.attachShader(prog, this.compileShader(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, this.compileShader(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('WebGL link error:', gl.getProgramInfoLog(prog));
    }
    return prog;
  }

  uploadMesh(data) {
    const gl = this.gl;
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.pos, gl.STATIC_DRAW);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.norm, gl.STATIC_DRAW);

    return { posBuf, normBuf, count: data.count };
  }

  getAsteroidMesh(seed) {
    if (!this.asteroidMeshes.has(seed)) {
      this.asteroidMeshes.set(seed, this.uploadMesh(createAsteroidData(seed)));
    }
    return this.asteroidMeshes.get(seed);
  }

  initStarfield(count) {
    const gl = this.gl;
    const pos = [];
    const col = [];
    const size = [];
    const phase = [];

    const palette = [
      [0.82, 0.9, 1.0],
      [1.0, 0.96, 0.88],
      [0.64, 0.84, 1.0],
      [1.0, 0.82, 0.62],
      [0.86, 0.72, 1.0],
    ];

    for (let i = 0; i < count; i++) {
      const r = 950 + Math.random() * 1450;
      const theta = Math.random() * Math.PI * 2;
      const y = -520 + Math.random() * 1150;
      pos.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      const c = palette[i % palette.length];
      col.push(c[0], c[1], c[2]);
      size.push(1.4 + Math.pow(Math.random(), 2.2) * 3.8);
      phase.push(Math.random() * Math.PI * 2);
    }

    this.starCount = count;
    this.starPosBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);

    this.starColBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starColBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(col), gl.STATIC_DRAW);

    this.starSizeBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starSizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(size), gl.STATIC_DRAW);

    this.starPhaseBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starPhaseBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(phase), gl.STATIC_DRAW);
  }

  resize(width, height) {
    if (!this.supported) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.gl.viewport(0, 0, width, height);
  }

  // Convert normalized [0..1] canvas coordinates into arena (x, y) via exact 3D ray-plane intersection
  screenToArena(normX, normY) {
    if (!this.supported) return { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };

    const ndcX = normX * 2 - 1;
    const ndcY = 1 - normY * 2;

    const pNear = this.unproject(ndcX, ndcY, -1);
    const pFar = this.unproject(ndcX, ndcY, 1);

    const dirX = pFar[0] - pNear[0];
    const dirY = pFar[1] - pNear[1];
    const dirZ = pFar[2] - pNear[2];

    // Intersect plane y = 18 (mech cannon plane)
    const planeY = 18;
    if (Math.abs(dirY) < 1e-5) {
      return { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };
    }
    const t = (planeY - pNear[1]) / dirY;
    const wx = pNear[0] + dirX * t;
    const wz = pNear[2] + dirZ * t;

    return {
      x: clamp(wx + ARENA_WIDTH * 0.5, 0, ARENA_WIDTH),
      y: clamp(wz + ARENA_HEIGHT * 0.5, 0, ARENA_HEIGHT),
    };
  }

  unproject(nx, ny, nz) {
    const m = this.invViewProj;
    const x = m[0] * nx + m[4] * ny + m[8] * nz + m[12];
    const y = m[1] * nx + m[5] * ny + m[9] * nz + m[13];
    const z = m[2] * nx + m[6] * ny + m[10] * nz + m[14];
    const w = m[3] * nx + m[7] * ny + m[11] * nz + m[15] || 1;
    return [x / w, y / w, z / w];
  }

  toWorldX(ax) { return ax - ARENA_WIDTH * 0.5; }
  toWorldZ(ay) { return ay - ARENA_HEIGHT * 0.5; }

  // Project 3D world point (arena x, arena y, height y) into normalized [0..1] screen coords
  worldToScreen(ax, ay, wy = 34) {
    if (!this.supported) return { x: ax / ARENA_WIDTH, y: ay / ARENA_HEIGHT, visible: true };
    const wx = this.toWorldX(ax);
    const wz = this.toWorldZ(ay);
    const m = this.viewProj;
    const cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
    const cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
    const cz = m[2] * wx + m[6] * wy + m[10] * wz + m[14];
    const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
    if (cw <= 0.001) return { x: -1, y: -1, visible: false };
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    const visible = ndcZ >= -1 && ndcZ <= 1 && ndcX >= -1.1 && ndcX <= 1.1 && ndcY >= -1.1 && ndcY <= 1.1;
    return {
      x: (ndcX + 1) * 0.5,
      y: (1 - ndcY) * 0.5,
      visible,
    };
  }

  updateCamera(state, dt) {
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = mat4Perspective((43 * Math.PI) / 180, aspect, 10, 4200);

    let desiredPos;
    let desiredTarget;

    if (state.viewMode === '3d-chase') {
      // Track human player or first surviving mech
      const focusTank =
        state.tanks.find((t) => t.alive && t.controller === 'p1') ||
        state.tanks.find((t) => t.alive) ||
        { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };

      const fx = this.toWorldX(focusTank.x);
      const fz = this.toWorldZ(focusTank.y);
      desiredPos = [fx * 0.62, 345, fz * 0.68 + 415];
      desiredTarget = [fx * 0.82, 18, fz * 0.85 - 24];
    } else {
      // Tactical 3D Orbital Space View (shows entire 1100x600 sector cleanly)
      const swayX = Math.sin(this.time * 0.25) * 14;
      const swayY = Math.cos(this.time * 0.2) * 8;
      desiredPos = [swayX, 725 + swayY, 635];
      desiredTarget = [0, -14, 16];
    }

    const smooth = Math.min(1, dt * 6.5);
    for (let i = 0; i < 3; i++) {
      this.camPos[i] += (desiredPos[i] - this.camPos[i]) * smooth;
      this.camTarget[i] += (desiredTarget[i] - this.camTarget[i]) * smooth;
    }

    // Screen shake offset
    const eye = [...this.camPos];
    const tgt = [...this.camTarget];
    if (state.shakeTime > 0) {
      const mag = state.shakeIntensity * (state.shakeTime / 0.28) * 1.4;
      const sx = (Math.random() - 0.5) * mag * 2;
      const sy = (Math.random() - 0.5) * mag * 2;
      eye[0] += sx; eye[1] += sy;
      tgt[0] += sx * 0.6; tgt[1] += sy * 0.6;
    }

    const view = mat4LookAt(eye, tgt, [0, 1, 0]);
    this.viewProj = mat4Multiply(proj, view);
    this.invViewProj = mat4Invert(this.viewProj);
    this.renderCamPos = eye;
  }

  render(state, dt) {
    if (!this.supported) return;
    const gl = this.gl;
    this.time += dt;
    this.updateCamera(state, dt);

    gl.clearColor(0.02, 0.03, 0.06, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Deep space nebula backdrop
    this.drawNebula();

    // 2. Twinkling 3D starfield
    this.drawStars();

    // 3. Space battlefield holographic grid, border rails & orbital paths
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    this.drawSpaceDeckAndOrbits(state);
    this.drawAimSight3D(state);

    // 4. Solid lit 3D world: distant planets, dynamic asteroids/celestials, articulated mechs, power-up crystals
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.drawDistantBackdropBodies();
    this.drawCelestials(state);
    this.drawMechs(state);
    this.drawPickups3D(state);
    this.drawExplosionShards(state);

    // 5. Translucent planetary rings, mech shields, deck halos, 3D laser ribbons, plasma orbs & shockwaves
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.drawPlanetaryRings(state);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    this.drawMechGroundAuras(state);
    this.drawMechShields3D(state);
    this.drawPickupBeacons3D(state);
    this.drawBullets3D(state);
    this.drawRingsAndFlashes3D(state);

    gl.depthMask(true);
  }

  drawNebula() {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.nebulaProg);
    const locPos = gl.getAttribLocation(this.nebulaProg, 'aPos');
    this.clearAttribsExcept([locPos]);
    this.setAttrib(locPos, this.quadBuf, 2);
    gl.uniform1f(gl.getUniformLocation(this.nebulaProg, 'uTime'), this.time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  drawStars() {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(this.starProg);

    const lPos = gl.getAttribLocation(this.starProg, 'aPos');
    const lCol = gl.getAttribLocation(this.starProg, 'aColor');
    const lSize = gl.getAttribLocation(this.starProg, 'aSize');
    const lPhase = gl.getAttribLocation(this.starProg, 'aPhase');
    this.clearAttribsExcept([lPos, lCol, lSize, lPhase]);
    this.setAttrib(lPos, this.starPosBuf, 3);
    this.setAttrib(lCol, this.starColBuf, 3);
    this.setAttrib(lSize, this.starSizeBuf, 1);
    this.setAttrib(lPhase, this.starPhaseBuf, 1);

    gl.uniformMatrix4fv(gl.getUniformLocation(this.starProg, 'uViewProj'), false, this.viewProj);
    gl.uniform1f(gl.getUniformLocation(this.starProg, 'uTime'), this.time);
    gl.drawArrays(gl.POINTS, 0, this.starCount);
  }

  drawMesh(mesh, modelMat, opts) {
    const gl = this.gl;
    gl.useProgram(this.meshProg);

    const locPos = gl.getAttribLocation(this.meshProg, 'aPos');
    const locNorm = gl.getAttribLocation(this.meshProg, 'aNorm');
    this.clearAttribsExcept([locPos, locNorm]);
    this.setAttrib(locPos, mesh.posBuf, 3);
    this.setAttrib(locNorm, mesh.normBuf, 3);

    gl.uniformMatrix4fv(gl.getUniformLocation(this.meshProg, 'uModel'), false, modelMat);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.meshProg, 'uViewProj'), false, this.viewProj);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uCamPos'), this.renderCamPos);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uColor'), opts.color);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uAccent'), opts.accent || opts.color);
    gl.uniform3fv(gl.getUniformLocation(this.meshProg, 'uEmissive'), opts.emissive || [0, 0, 0]);
    gl.uniform1f(gl.getUniformLocation(this.meshProg, 'uAlpha'), opts.alpha ?? 1.0);
    gl.uniform1f(gl.getUniformLocation(this.meshProg, 'uRimStrength'), opts.rim ?? 0.55);
    gl.uniform1f(gl.getUniformLocation(this.meshProg, 'uPatternMode'), opts.pattern ?? 0);

    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  drawUnlit(verts, mode) {
    if (verts.length === 0) return;
    const gl = this.gl;
    gl.useProgram(this.unlitProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);

    const stride = 7 * 4;
    const locPos = gl.getAttribLocation(this.unlitProg, 'aPos');
    const locCol = gl.getAttribLocation(this.unlitProg, 'aColor');
    this.clearAttribsExcept([locPos, locCol]);
    this.setAttrib(locPos, this.dynBuf, 3, stride, 0);
    this.setAttrib(locCol, this.dynBuf, 4, stride, 3 * 4);

    gl.uniformMatrix4fv(gl.getUniformLocation(this.unlitProg, 'uViewProj'), false, this.viewProj);
    gl.drawArrays(mode, 0, verts.length / 7);
  }

  drawDistantBackdropBodies() {
    // Giant distant cosmic moon far beyond upper-left horizon for depth
    const m1 = mat4TRS(-760, 140, -960, 0.2, this.time * 0.04, 0.1, 165, 165, 165);
    this.drawMesh(this.sphereMesh, m1, {
      color: [0.16, 0.24, 0.42],
      accent: [0.38, 0.68, 1.0],
      emissive: [0.02, 0.04, 0.08],
      rim: 0.9,
      pattern: 1,
    });

    // Distant warm dwarf sun far beyond upper-right horizon
    const m2 = mat4TRS(820, 210, -1080, 0, this.time * 0.08, 0, 74, 74, 74);
    this.drawMesh(this.sphereMesh, m2, {
      color: [0.95, 0.5, 0.22],
      accent: [1.0, 0.86, 0.54],
      emissive: [0.6, 0.26, 0.08],
      rim: 1.0,
      pattern: 3,
    });
  }

  drawSpaceDeckAndOrbits(state) {
    const hw = ARENA_WIDTH * 0.5;
    const hh = ARENA_HEIGHT * 0.5;
    const lines = [];
    const pushLine = (x1, y1, z1, x2, y2, z2, r, g, b, a) => {
      lines.push(x1, y1, z1, r, g, b, a, x2, y2, z2, r, g, b, a);
    };

    // Subtle holographic space sector grid
    for (let x = -hw + GRID_SIZE; x < hw; x += GRID_SIZE) {
      pushLine(x, 0, -hh, x, 0, hh, 0.28, 0.58, 0.92, 0.12);
    }
    for (let z = -hh + GRID_SIZE; z < hh; z += GRID_SIZE) {
      pushLine(-hw, 0, z, hw, 0, z, 0.28, 0.58, 0.92, 0.12);
    }

    // Glowing arena containment boundary (dual stacked energy rails)
    const borderHeights = [0.5, 14];
    borderHeights.forEach((bh, idx) => {
      const alpha = idx === 0 ? 0.55 : 0.22;
      pushLine(-hw, bh, -hh, hw, bh, -hh, 0.32, 0.78, 1.0, alpha);
      pushLine(hw, bh, -hh, hw, bh, hh, 0.32, 0.78, 1.0, alpha);
      pushLine(hw, bh, hh, -hw, bh, hh, 0.32, 0.78, 1.0, alpha);
      pushLine(-hw, bh, hh, -hw, bh, -hh, 0.32, 0.78, 1.0, alpha);
    });

    // Corner energy pylons
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    for (const [cx, cz] of corners) {
      pushLine(cx, 0, cz, cx, 32, cz, 0.45, 0.88, 1.0, 0.65);
    }

    // Elliptical holographic orbital paths for moving asteroids/stars
    for (const c of state.activeCelestials) {
      if (c.orbitRx <= 1 && c.orbitRy <= 1) continue;
      const segs = 48;
      const ocx = this.toWorldX(c.cx);
      const ocz = this.toWorldZ(c.cy);
      for (let i = 0; i < segs; i += 2) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        pushLine(
          ocx + Math.cos(a0) * c.orbitRx, 0.5, ocz + Math.sin(a0) * c.orbitRy,
          ocx + Math.cos(a1) * c.orbitRx, 0.5, ocz + Math.sin(a1) * c.orbitRy,
          c.accent[0], c.accent[1], c.accent[2], 0.18
        );
      }
    }

    this.drawUnlit(lines, this.gl.LINES);
  }

  drawCelestials(state) {
    for (const c of state.activeCelestials) {
      const wx = this.toWorldX(c.x);
      const wz = this.toWorldZ(c.y);
      const wy = c.kind === 'ringed-planet' ? 28 : c.kind === 'star' ? 26 : 22;
      const flash = c.hitFlash || 0;

      if (c.kind === 'ringed-planet') {
        const m = mat4TRS(wx, wy, wz, c.tilt, c.ry, 0, c.radius, c.radius, c.radius);
        this.drawMesh(this.sphereMesh, m, {
          color: c.color,
          accent: c.accent,
          emissive: [flash * 0.45, flash * 0.55, flash * 0.7],
          rim: 0.95,
          pattern: 1,
        });
      } else if (c.kind === 'star') {
        const pulse = 1 + Math.sin(this.time * 4 + c.seed) * 0.035;
        const r = c.radius * pulse;
        const m = mat4TRS(wx, wy, wz, c.rx * 0.3, c.ry, 0, r, r, r);
        this.drawMesh(this.sphereMesh, m, {
          color: c.color,
          accent: c.accent,
          emissive: [c.color[0] * 0.45 + flash * 0.5, c.color[1] * 0.45 + flash * 0.5, c.color[2] * 0.45 + flash * 0.5],
          rim: 1.1,
          pattern: 3,
        });
      } else {
        // Tumbling jagged 3D asteroid or icy comet
        const mesh = this.getAsteroidMesh(c.seed);
        const m = mat4TRS(wx, wy, wz, c.rx, c.ry, c.rz, c.radius * 1.06, c.radius * 1.06, c.radius * 1.06);
        this.drawMesh(mesh, m, {
          color: c.color,
          accent: c.accent,
          emissive: [
            c.accent[0] * (0.06 + flash * 0.7),
            c.accent[1] * (0.06 + flash * 0.7),
            c.accent[2] * (0.06 + flash * 0.7),
          ],
          rim: c.kind === 'ice-comet' ? 1.1 : 0.65,
          pattern: 2,
        });
      }
    }
  }

  drawPlanetaryRings(state) {
    for (const c of state.activeCelestials) {
      if (c.kind !== 'ringed-planet') continue;
      const wx = this.toWorldX(c.x);
      const wz = this.toWorldZ(c.y);
      const m = mat4TRS(wx, 28, wz, c.tilt + 0.16, this.time * 0.18, 0.22, c.radius, 1, c.radius);
      this.drawMesh(this.ringMesh, m, {
        color: c.color,
        accent: c.accent,
        emissive: [c.accent[0] * 0.18, c.accent[1] * 0.18, c.accent[2] * 0.18],
        alpha: 0.56,
        pattern: 4,
      });
    }
  }

  // Articulated 3D Humanoid Mechs!
  drawMechs(state) {
    for (const tank of state.tanks) {
      if (!tank.alive) continue;

      const wx = this.toWorldX(tank.x);
      const wz = this.toWorldZ(tank.y);
      const speed = Math.hypot(tank.vx, tank.vy);
      const movingFactor = clamp(speed / 215, 0, 1);
      const hoverBob = Math.sin(this.time * 6.5 + tank.id * 1.7) * 1.8 + movingFactor * 2.5;

      // Map 2D arena angle (atan2(dy, dx)) -> 3D Y rotation where local +Z is forward
      const hullYaw = Math.atan2(Math.cos(tank.hullAngle), Math.sin(tank.hullAngle));
      const torsoYaw = Math.atan2(Math.cos(tank.turretAngle), Math.sin(tank.turretAngle));

      const fCol = tank.hitFlash > 0 ? [1, 1, 1] : tank.faction.rgb;
      const darkMetal = [0.15, 0.2, 0.27];
      const lightMetal = [0.68, 0.76, 0.85];
      const glowEm = [fCol[0] * 0.85, fCol[1] * 0.85, fCol[2] * 0.85];

      // Helper to compose parent transform (pos + yaw) * local part transform
      const drawPart = (parentMat, mesh, lx, ly, lz, rx, ry, rz, sx, sy, sz, opts) => {
        const local = mat4TRS(lx, ly, lz, rx, ry, rz, sx, sy, sz);
        const world = mat4Multiply(parentMat, local);
        this.drawMesh(mesh, world, opts);
      };

      // ---- LOWER BODY (Legs + Pelvis) ----
      const lowerRoot = mat4TRS(wx, hoverBob, wz, movingFactor * 0.16, hullYaw, 0, 1, 1, 1);
      const stride = Math.sin(tank.trackOffset * 1.45) * 0.42 * movingFactor;

      // Left & Right Legs + Armored Boots
      drawPart(lowerRoot, this.boxMesh, -6.5, 9.5, Math.sin(stride) * 3.5, -stride, 0, 0, 5.2, 14, 6.2, {
        color: darkMetal, accent: fCol, rim: 0.4,
      });
      drawPart(lowerRoot, this.boxMesh, 6.5, 9.5, -Math.sin(stride) * 3.5, stride, 0, 0, 5.2, 14, 6.2, {
        color: darkMetal, accent: fCol, rim: 0.4,
      });
      // Knee armor plates (neon faction accent)
      drawPart(lowerRoot, this.boxMesh, -6.5, 10.5, 3.3 + Math.sin(stride) * 3.5, -stride, 0, 0, 4.4, 4.5, 2.2, {
        color: fCol, accent: [1, 1, 1], rim: 0.65,
      });
      drawPart(lowerRoot, this.boxMesh, 6.5, 10.5, 3.3 - Math.sin(stride) * 3.5, stride, 0, 0, 4.4, 4.5, 2.2, {
        color: fCol, accent: [1, 1, 1], rim: 0.65,
      });
      // Pelvis / Waist core
      drawPart(lowerRoot, this.boxMesh, 0, 16.5, 0, 0, 0, 0, 14, 5.5, 11, {
        color: darkMetal, accent: fCol, rim: 0.4,
      });

      // ---- UPPER BODY (Torso, Pauldrons, Visor Head, Jetpack, Twin Railguns) ----
      const upperRoot = mat4TRS(wx, 21 + hoverBob, wz, 0.06, torsoYaw, 0, 1, 1, 1);

      // Broad armored mech torso
      drawPart(upperRoot, this.boxMesh, 0, 3.5, 0, 0, 0, 0, 18.5, 13, 13.5, {
        color: fCol, accent: [1, 1, 1], rim: 0.72,
      });
      // Glowing chest energy reactor
      drawPart(upperRoot, this.boxMesh, 0, 4.2, 6.8, 0, 0, 0, 6.8, 5.2, 1.8, {
        color: [1, 1, 1], accent: fCol, emissive: glowEm, rim: 0.9,
      });

      // Angular Shoulder Pauldrons (left & right)
      drawPart(upperRoot, this.boxMesh, -13.5, 8.2, -0.5, 0, 0, 0.24, 8.5, 8.5, 12.5, {
        color: fCol, accent: [1, 1, 1], rim: 0.75,
      });
      drawPart(upperRoot, this.boxMesh, 13.5, 8.2, -0.5, 0, 0, -0.24, 8.5, 8.5, 12.5, {
        color: fCol, accent: [1, 1, 1], rim: 0.75,
      });

      // Mecha Head + Glowing Cyber Visor + V-Fin Antenna
      drawPart(upperRoot, this.boxMesh, 0, 13.5, 0.8, 0, 0, 0, 9.5, 7.2, 9.5, {
        color: darkMetal, accent: fCol, rim: 0.65,
      });
      drawPart(upperRoot, this.boxMesh, 0, 13.8, 5.4, 0, 0, 0, 8.2, 2.6, 1.4, {
        color: [1, 1, 1], accent: fCol, emissive: [fCol[0] * 1.1, fCol[1] * 1.1, fCol[2] * 1.1], rim: 1.0,
      });
      drawPart(upperRoot, this.boxMesh, -4.4, 17.2, 2.2, 0.15, 0, 0.45, 1.4, 5.5, 1.4, {
        color: lightMetal, accent: fCol, emissive: [fCol[0] * 0.35, fCol[1] * 0.35, fCol[2] * 0.35],
      });
      drawPart(upperRoot, this.boxMesh, 4.4, 17.2, 2.2, 0.15, 0, -0.45, 1.4, 5.5, 1.4, {
        color: lightMetal, accent: fCol, emissive: [fCol[0] * 0.35, fCol[1] * 0.35, fCol[2] * 0.35],
      });

      // Jetpack Thruster Pods + Animated Plasma Exhaust Flames
      drawPart(upperRoot, this.boxMesh, -5.5, 4.5, -8.5, -0.18, 0, 0, 6.2, 10.5, 5.8, {
        color: darkMetal, accent: fCol, rim: 0.45,
      });
      drawPart(upperRoot, this.boxMesh, 5.5, 4.5, -8.5, -0.18, 0, 0, 6.2, 10.5, 5.8, {
        color: darkMetal, accent: fCol, rim: 0.45,
      });
      const jetLen = (tank.buffs?.overclock > 0 ? 15 : 8) + movingFactor * 12 + Math.sin(this.time * 38 + tank.id) * 2.5;
      const jetEm = tank.buffs?.overclock > 0 ? [1.0, 0.85, 0.25] : glowEm;
      drawPart(upperRoot, this.coneMesh, -5.5, 2.0, -11.5 - jetLen * 0.35, -Math.PI * 0.56, 0, 0, 4.4, jetLen, 4.4, {
        color: [0.85, 0.96, 1.0], accent: fCol, emissive: jetEm, rim: 1.0,
      });
      drawPart(upperRoot, this.coneMesh, 5.5, 2.0, -11.5 - jetLen * 0.35, -Math.PI * 0.56, 0, 0, 4.4, jetLen, 4.4, {
        color: [0.85, 0.96, 1.0], accent: fCol, emissive: jetEm, rim: 1.0,
      });

      // Twin Arm-Mounted Energy Railguns (with firing recoil!)
      const recoilZ = -tank.recoil * 5.0;
      for (const side of [-1, 1]) {
        const ax = side * 14.2;
        // Forearm housing
        drawPart(upperRoot, this.boxMesh, ax, 1.5, 4 + recoilZ, 0, 0, 0, 5.0, 5.2, 12.5, {
          color: darkMetal, accent: fCol, rim: 0.5,
        });
        // Extended railgun barrel
        drawPart(upperRoot, this.boxMesh, ax, 1.8, 13.5 + recoilZ, 0, 0, 0, 3.0, 3.2, 13.0, {
          color: lightMetal, accent: fCol, rim: 0.55,
        });
        // Glowing railgun emitter tip
        drawPart(upperRoot, this.boxMesh, ax, 1.8, 19.6 + recoilZ, 0, 0, 0, 3.6, 3.6, 3.5, {
          color: [1, 1, 1], accent: fCol, emissive: glowEm, rim: 1.0,
        });
      }
    }
  }

  drawMechGroundAuras(state) {
    const verts = [];
    const pushRing = (cx, cz, y, rInner, rOuter, col, alpha, segs = 28, arcFrac = 1) => {
      const steps = Math.max(2, Math.floor(segs * arcFrac));
      for (let i = 0; i < steps; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p0 = [cx + c0 * rInner, y, cz + s0 * rInner];
        const p1 = [cx + c0 * rOuter, y, cz + s0 * rOuter];
        const p2 = [cx + c1 * rOuter, y, cz + s1 * rOuter];
        const p3 = [cx + c1 * rInner, y, cz + s1 * rInner];
        verts.push(
          ...p0, col[0], col[1], col[2], alpha,
          ...p1, col[0], col[1], col[2], alpha * 0.25,
          ...p2, col[0], col[1], col[2], alpha * 0.25,
          ...p0, col[0], col[1], col[2], alpha,
          ...p2, col[0], col[1], col[2], alpha * 0.25,
          ...p3, col[0], col[1], col[2], alpha
        );
      }
    };

    for (const tank of state.tanks) {
      if (!tank.alive) continue;
      const wx = this.toWorldX(tank.x);
      const wz = this.toWorldZ(tank.y);
      const col = tank.faction.rgb;

      // Soft neon faction glow under mech
      pushRing(wx, wz, 0.8, 12, 34, col, 0.42, 24);
      // Crisp tactical footprint ring (highlights exact hurtbox)
      pushRing(wx, wz, 1.2, 16.5, 19.5, col, tank.controller !== 'ai' ? 0.85 : 0.55, 24);

      // Segmented HP arc ring around the mech on the 3D deck (clear at a glance!)
      if (tank.maxHp > 1) {
        const frac = clamp(tank.hp / tank.maxHp, 0, 1);
        const hpCol = frac > 0.5 ? [0.42, 0.96, 0.72] : frac > 0.25 ? [1.0, 0.82, 0.28] : [1.0, 0.34, 0.34];
        pushRing(wx, wz, 1.35, 22.8, 26.2, [0.4, 0.5, 0.65], 0.18, 30, 1);
        if (frac > 0) {
          pushRing(wx, wz, 1.55, 22.8, 26.4, hpCol, 0.85, 30, frac);
        }
      }
    }

    // Subtle glowing halos under asteroids & planets so their 2D footprint is crystal-clear in 3D
    for (const c of state.activeCelestials) {
      const wx = this.toWorldX(c.x);
      const wz = this.toWorldZ(c.y);
      pushRing(wx, wz, 0.6, c.radius - 2, c.radius + 3, c.accent, 0.26 + (c.hitFlash || 0) * 0.55, 32);
    }

    this.drawUnlit(verts, this.gl.TRIANGLES);
  }

  // 3D Floating Power-Up Cores (distinct sci-fi geometry per power-up type)
  drawPickups3D(state) {
    if (!state.pickups || state.pickups.length === 0) return;
    for (const p of state.pickups) {
      // Flicker softly in final 3 seconds before despawn
      if (p.ttl < 3 && Math.floor(this.time * 10) % 2 === 0) continue;

      const wx = this.toWorldX(p.x);
      const wz = this.toWorldZ(p.y);
      const bob = 20 + Math.sin(this.time * 3.8 + p.bobPhase) * 4.5;
      const spin = this.time * 2.2 + p.bobPhase;
      const col = p.def.rgb;
      const em = [col[0] * 0.72, col[1] * 0.72, col[2] * 0.72];

      if (p.type === 'shield') {
        const m = mat4TRS(wx, bob, wz, 0.4, spin, 0.4, 11.5, 11.5, 11.5);
        this.drawMesh(this.sphereMesh, m, { color: [0.85, 0.98, 1], accent: col, emissive: em, rim: 1.2 });
      } else if (p.type === 'twin') {
        const root = mat4TRS(wx, bob, wz, 0.35, spin, 0.15, 1, 1, 1);
        const l1 = mat4Multiply(root, mat4TRS(-5.2, 0, 0, 0, 0, 0, 4.2, 16, 4.2));
        const l2 = mat4Multiply(root, mat4TRS(5.2, 0, 0, 0, 0, 0, 4.2, 16, 4.2));
        this.drawMesh(this.boxMesh, l1, { color: col, accent: [1, 1, 1], emissive: em, rim: 1.0 });
        this.drawMesh(this.boxMesh, l2, { color: col, accent: [1, 1, 1], emissive: em, rim: 1.0 });
      } else if (p.type === 'burst') {
        const root = mat4TRS(wx, bob, wz, 0.3, spin, 0, 1, 1, 1);
        const c1 = mat4Multiply(root, mat4TRS(0, 5.2, 0, 0.7, 0, 0.7, 9, 9, 9));
        const c2 = mat4Multiply(root, mat4TRS(0, -5.2, 0, 0.7, 0.6, 0.7, 9, 9, 9));
        this.drawMesh(this.boxMesh, c1, { color: col, accent: [1, 0.95, 0.8], emissive: em, rim: 1.0 });
        this.drawMesh(this.boxMesh, c2, { color: [1, 0.85, 0.55], accent: col, emissive: em, rim: 1.0 });
      } else if (p.type === 'overclock') {
        const m = mat4TRS(wx, bob, wz, Math.PI * 0.25, spin * 1.4, Math.PI * 0.25, 12.5, 12.5, 12.5);
        this.drawMesh(this.boxMesh, m, { color: col, accent: [1, 1, 1], emissive: em, rim: 1.1 });
      } else if (p.type === 'nova') {
        const m = mat4TRS(wx, bob, wz, spin * 0.6, spin, 0, 11.2, 11.2, 11.2);
        this.drawMesh(this.sphereMesh, m, { color: [1, 0.85, 1], accent: col, emissive: em, rim: 1.2, pattern: 3 });
      } else {
        // EMP crystal
        const m = mat4TRS(wx, bob, wz, 0, spin, Math.PI * 0.25, 11, 15, 11);
        this.drawMesh(this.boxMesh, m, { color: col, accent: [1, 1, 1], emissive: em, rim: 1.1 });
      }
    }
  }

  // Glowing holographic floor ring + vertical light beam under each pickup
  drawPickupBeacons3D(state) {
    if (!state.pickups || state.pickups.length === 0) return;
    const verts = [];
    const lines = [];

    for (const p of state.pickups) {
      if (p.ttl < 3 && Math.floor(this.time * 10) % 2 === 0) continue;
      const wx = this.toWorldX(p.x);
      const wz = this.toWorldZ(p.y);
      const col = p.def.rgb;
      const pulse = 1 + Math.sin(this.time * 5 + p.bobPhase) * 0.14;
      const rIn = 14 * pulse;
      const rOut = 22 * pulse;
      const segs = 24;

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p0 = [wx + c0 * rIn, 1.2, wz + s0 * rIn];
        const p1 = [wx + c0 * rOut, 1.2, wz + s0 * rOut];
        const p2 = [wx + c1 * rOut, 1.2, wz + s1 * rOut];
        const p3 = [wx + c1 * rIn, 1.2, wz + s1 * rIn];
        verts.push(
          ...p0, col[0], col[1], col[2], 0.72,
          ...p1, col[0], col[1], col[2], 0.12,
          ...p2, col[0], col[1], col[2], 0.12,
          ...p0, col[0], col[1], col[2], 0.72,
          ...p2, col[0], col[1], col[2], 0.12,
          ...p3, col[0], col[1], col[2], 0.72
        );
      }

      // Subtle vertical beacon beam
      lines.push(wx, 1, wz, col[0], col[1], col[2], 0.65, wx, 52, wz, col[0], col[1], col[2], 0.0);
    }

    this.drawUnlit(verts, this.gl.TRIANGLES);
    this.drawUnlit(lines, this.gl.LINES);
  }

  // Translucent 3D protective energy sphere around shielded mechs
  drawMechShields3D(state) {
    for (const tank of state.tanks) {
      if (!tank.alive || !tank.buffs || tank.buffs.shield <= 0) continue;
      // Blink rapidly in final 2 seconds as expiry warning
      if (tank.buffs.shield < 2.0 && Math.floor(this.time * 12) % 2 === 0) continue;

      const wx = this.toWorldX(tank.x);
      const wz = this.toWorldZ(tank.y);
      const pulse = 1 + Math.sin(this.time * 7 + tank.id) * 0.04;
      const r = 27.5 * pulse;
      const m = mat4TRS(wx, 22, wz, 0, this.time * 1.1, 0, r, r, r);
      this.drawMesh(this.sphereMesh, m, {
        color: [0.16, 0.76, 0.96],
        accent: [0.65, 0.98, 1.0],
        emissive: [0.06, 0.28, 0.42],
        alpha: 0.28,
        rim: 1.5,
      });
    }
  }

  drawAimSight3D(state) {
    if (state.phase !== 'playing' && state.phase !== 'countdown') return;
    const p1 = state.tanks.find((t) => t.alive && t.controller === 'p1');
    if (!p1) return;

    const dx = Math.cos(p1.turretAngle);
    const dy = Math.sin(p1.turretAngle);
    const sx = p1.x + dx * (state.config.tankRadius + 10);
    const sy = p1.y + dy * (state.config.tankRadius + 10);

    const hit1 = raycastArena(sx, sy, dx, dy, 380, state.activeWalls, state.config.bulletRadius, state.activeCelestials);
    const ex = hit1 ? hit1.x : sx + dx * 380;
    const ey = hit1 ? hit1.y : sy + dy * 380;

    const lines = [];
    const y = 21;
    const pushSeg = (ax, az, bx, bz, a) => {
      lines.push(ax, y, az, 1, 0.45, 0.45, a, bx, y, bz, 1, 0.45, 0.45, a * 0.45);
    };

    pushSeg(this.toWorldX(sx), this.toWorldZ(sy), this.toWorldX(ex), this.toWorldZ(ey), 0.55);

    if (hit1) {
      const dot = dx * hit1.nx + dy * hit1.ny;
      const rdx = dx - 2 * dot * hit1.nx;
      const rdy = dy - 2 * dot * hit1.ny;
      const hit2 = raycastArena(
        hit1.x + hit1.nx * 1.5,
        hit1.y + hit1.ny * 1.5,
        rdx,
        rdy,
        130,
        state.activeWalls,
        state.config.bulletRadius,
        state.activeCelestials
      );
      const bx = hit2 ? hit2.x : hit1.x + rdx * 130;
      const by = hit2 ? hit2.y : hit1.y + rdy * 130;
      pushSeg(this.toWorldX(hit1.x), this.toWorldZ(hit1.y), this.toWorldX(bx), this.toWorldZ(by), 0.42);
    }

    this.drawUnlit(lines, this.gl.LINES);
  }

  // 3D Glowing Ricochet Laser Ribbons + Bright Plasma Orbs
  drawBullets3D(state) {
    const ribbonVerts = [];
    const yLaser = 21;

    for (const b of state.bullets) {
      const pts = b.trail;
      const col = b.faction.rgb;

      if (pts.length >= 2) {
        let totalLen = 0;
        const lens = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
          lens.push(l);
          totalLen += l;
        }

        if (totalLen > 0.5) {
          let acc = 0;
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const l = lens[i];
            if (l < 0.2) continue;

            const f0 = acc / totalLen;
            const f1 = (acc + l) / totalLen;
            acc += l;

            const wx0 = this.toWorldX(p0.x), wz0 = this.toWorldZ(p0.y);
            const wx1 = this.toWorldX(p1.x), wz1 = this.toWorldZ(p1.y);
            const dx = (wx1 - wx0) / l;
            const dz = (wz1 - wz0) / l;
            const px = -dz;
            const pz = dx;

            // Outer glowing horizontal + vertical crossed ribbon for full 3D visibility
            const w0 = 0.8 + f0 * 3.8;
            const w1 = 0.8 + f1 * 3.8;
            const a0 = Math.pow(f0, 1.35) * 0.88;
            const a1 = Math.pow(f1, 1.35) * 0.96;

            // Horizontal ribbon
            ribbonVerts.push(
              wx0 - px * w0, yLaser, wz0 - pz * w0, col[0], col[1], col[2], a0,
              wx0 + px * w0, yLaser, wz0 + pz * w0, col[0], col[1], col[2], a0,
              wx1 + px * w1, yLaser, wz1 + pz * w1, col[0], col[1], col[2], a1,
              wx0 - px * w0, yLaser, wz0 - pz * w0, col[0], col[1], col[2], a0,
              wx1 + px * w1, yLaser, wz1 + pz * w1, col[0], col[1], col[2], a1,
              wx1 - px * w1, yLaser, wz1 - pz * w1, col[0], col[1], col[2], a1
            );

            // Vertical ribbon (gives rich 3D thickness from angled camera)
            const h0 = w0 * 0.75;
            const h1 = w1 * 0.75;
            ribbonVerts.push(
              wx0, yLaser - h0, wz0, 1, 1, 1, a0 * 0.55,
              wx0, yLaser + h0, wz0, 1, 1, 1, a0 * 0.55,
              wx1, yLaser + h1, wz1, 1, 1, 1, a1 * 0.75,
              wx0, yLaser - h0, wz0, 1, 1, 1, a0 * 0.55,
              wx1, yLaser + h1, wz1, 1, 1, 1, a1 * 0.75,
              wx1, yLaser - h1, wz1, 1, 1, 1, a1 * 0.75
            );
          }
        }
      }

      // Glowing plasma head orb (larger radiant core for Cluster Nova projectiles!)
      const hx = this.toWorldX(b.x);
      const hz = this.toWorldZ(b.y);
      const scale = b.isCluster ? 1.55 : b.isMini ? 0.78 : 1.0;
      const orbCol = b.isCluster ? [1.0, 0.92, 0.52] : col;
      const mCore = mat4TRS(hx, yLaser, hz, 0, 0, 0, 5.2 * scale, 5.2 * scale, 5.2 * scale);
      this.drawMesh(this.sphereMesh, mCore, {
        color: [1, 1, 1],
        accent: orbCol,
        emissive: [1, 1, 1],
        alpha: 0.96,
        rim: 0.85,
      });
      const mHalo = mat4TRS(hx, yLaser, hz, 0, 0, 0, 11.5 * scale, 11.5 * scale, 11.5 * scale);
      this.drawMesh(this.sphereMesh, mHalo, {
        color: orbCol,
        accent: col,
        emissive: orbCol,
        alpha: b.isCluster ? 0.48 : 0.34,
        rim: 0.5,
      });
    }

    this.drawUnlit(ribbonVerts, this.gl.TRIANGLES);
  }

  drawExplosionShards(state) {
    // Render active sparks/explosion debris as luminous 3D flying shards
    for (const p of state.particles) {
      const ratio = clamp(p.life / p.maxLife, 0, 1);
      const wx = this.toWorldX(p.x);
      const wz = this.toWorldZ(p.y);
      const wy = 18 + Math.sin(ratio * Math.PI) * 18 + (p.vy * 0.04);
      const sz = p.size * (0.8 + ratio * 1.4);
      const rgb = hexToRgb(p.color);
      const m = mat4TRS(wx, Math.max(3, wy), wz, this.time * 8 + p.x, this.time * 6 + p.y, 0, sz, sz, sz);
      this.drawMesh(this.boxMesh, m, {
        color: rgb,
        accent: [1, 1, 1],
        emissive: [rgb[0] * 0.85, rgb[1] * 0.85, rgb[2] * 0.85],
        rim: 0.6,
      });
    }
  }

  drawRingsAndFlashes3D(state) {
    const verts = [];
    for (const r of state.rings) {
      const wx = this.toWorldX(r.x);
      const wz = this.toWorldZ(r.y);
      const rgb = hexToRgb(r.color);
      const segs = 28;
      const inner = Math.max(0.5, r.radius - r.lineWidth * 1.3);
      const outer = r.radius + r.lineWidth * 1.3;
      const alpha = clamp(r.alpha, 0, 1);
      const y = 20;

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p0 = [wx + c0 * inner, y, wz + s0 * inner];
        const p1 = [wx + c0 * outer, y, wz + s0 * outer];
        const p2 = [wx + c1 * outer, y, wz + s1 * outer];
        const p3 = [wx + c1 * inner, y, wz + s1 * inner];
        verts.push(
          ...p0, rgb[0], rgb[1], rgb[2], alpha,
          ...p1, rgb[0], rgb[1], rgb[2], alpha * 0.2,
          ...p2, rgb[0], rgb[1], rgb[2], alpha * 0.2,
          ...p0, rgb[0], rgb[1], rgb[2], alpha,
          ...p2, rgb[0], rgb[1], rgb[2], alpha * 0.2,
          ...p3, rgb[0], rgb[1], rgb[2], alpha
        );
      }
    }

    // Muzzle flash spheres
    for (const f of state.muzzleFlashes) {
      const ratio = clamp(f.life / f.maxLife, 0, 1);
      const wx = this.toWorldX(f.x);
      const wz = this.toWorldZ(f.y);
      const rgb = hexToRgb(f.color);
      const r = 12 * ratio + 3;
      const m = mat4TRS(wx, 21, wz, 0, 0, 0, r, r, r);
      this.drawMesh(this.sphereMesh, m, {
        color: [1, 1, 1],
        accent: rgb,
        emissive: [1, 1, 1],
        alpha: ratio * 0.85,
      });
    }

    this.drawUnlit(verts, this.gl.TRIANGLES);
  }
}

const colorCache = new Map();
function hexToRgb(hex) {
  if (colorCache.has(hex)) return colorCache.get(hex);
  if (!hex || hex[0] !== '#' || hex.length < 7) return [1, 1, 1];
  const rgb = [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
  colorCache.set(hex, rgb);
  return rgb;
}
