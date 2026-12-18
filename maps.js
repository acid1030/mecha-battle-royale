// Arena geometry, classic 2D wall maps, dynamic 3D cosmic asteroid/celestial maps, and collision math

export const ARENA_WIDTH = 1100;
export const ARENA_HEIGHT = 600;
export const GRID_SIZE = 50;

export const FACTIONS = [
  {
    id: 0,
    key: 'red',
    aiName: 'Claude Fable 5.2',
    mechTag: 'CRIMSON-01',
    color: '#ff5252',
    rgb: [1.0, 0.32, 0.32],
    bright: '#ff9b9b',
    core: '#fff0f0',
    glow: 'rgba(255, 82, 82, 0.55)',
    personality: 'flanker',
  },
  {
    id: 1,
    key: 'green',
    aiName: 'GPT-6.3 Astra',
    mechTag: 'VIPER-02',
    color: '#2fe689',
    rgb: [0.18, 0.9, 0.54],
    bright: '#8cf7be',
    core: '#ecfff5',
    glow: 'rgba(47, 230, 137, 0.55)',
    personality: 'dodger',
  },
  {
    id: 2,
    key: 'blue',
    aiName: 'Claude Opus 5.5',
    mechTag: 'VALKYRIE-03',
    color: '#4ea8ff',
    rgb: [0.31, 0.66, 1.0],
    bright: '#9fd2ff',
    core: '#eef7ff',
    glow: 'rgba(78, 168, 255, 0.55)',
    personality: 'sniper',
  },
  {
    id: 3,
    key: 'yellow',
    aiName: 'Gemini 4 Carbon',
    mechTag: 'SOLAR-04',
    color: '#f5c842',
    rgb: [0.96, 0.78, 0.26],
    bright: '#fce38a',
    core: '#fffbe8',
    glow: 'rgba(245, 200, 66, 0.55)',
    personality: 'trickster',
  },
];

// Classic 2D static wall maps (used in 2D Classic Tank mode)
export const MAPS = {
  classic: {
    name: '星环陨石带',
    classicName: '经典还原',
    spawns: [
      { x: 96, y: 112, angle: 0.42 },
      { x: 96, y: 492, angle: -0.42 },
      { x: 1004, y: 112, angle: Math.PI - 0.42 },
      { x: 1004, y: 492, angle: -Math.PI + 0.42 },
    ],
    walls: [
      { x: 282, y: 148, w: 34, h: 256 },
      { x: 576, y: 142, w: 142, h: 26 },
      { x: 422, y: 266, w: 250, h: 74 },
      { x: 382, y: 444, w: 142, h: 26 },
      { x: 774, y: 312, w: 34, h: 204 },
    ],
    // Dynamic celestial & asteroid layout for 3D Space Mecha mode
    celestials: [
      {
        id: 'central-saturn',
        kind: 'ringed-planet',
        cx: 550,
        cy: 300,
        orbitRx: 0,
        orbitRy: 0,
        orbitSpeed: 0,
        phase: 0,
        radius: 56,
        ringInner: 74,
        ringOuter: 104,
        color: [0.34, 0.52, 0.78],
        accent: [0.68, 0.84, 1.0],
        rotSpeed: [0.12, 0.35, 0.05],
        tilt: 0.38,
        seed: 11,
      },
      {
        id: 'orbit-ast-1',
        kind: 'asteroid',
        cx: 550,
        cy: 300,
        orbitRx: 215,
        orbitRy: 142,
        orbitSpeed: 0.34,
        phase: 0.4,
        radius: 30,
        color: [0.46, 0.43, 0.42],
        accent: [0.95, 0.56, 0.25],
        rotSpeed: [0.7, 0.95, 0.45],
        tilt: 0.2,
        seed: 23,
      },
      {
        id: 'orbit-ast-2',
        kind: 'asteroid',
        cx: 550,
        cy: 300,
        orbitRx: 215,
        orbitRy: 142,
        orbitSpeed: 0.34,
        phase: Math.PI + 0.4,
        radius: 32,
        color: [0.42, 0.46, 0.52],
        accent: [0.35, 0.82, 0.98],
        rotSpeed: [-0.6, 0.8, 0.55],
        tilt: -0.3,
        seed: 37,
      },
      {
        id: 'left-moon',
        kind: 'asteroid',
        cx: 265,
        cy: 270,
        orbitRx: 28,
        orbitRy: 95,
        orbitSpeed: 0.46,
        phase: 1.1,
        radius: 26,
        color: [0.52, 0.44, 0.38],
        accent: [1.0, 0.42, 0.35],
        rotSpeed: [0.85, -0.5, 0.4],
        tilt: 0.15,
        seed: 51,
      },
      {
        id: 'right-moon',
        kind: 'asteroid',
        cx: 835,
        cy: 330,
        orbitRx: 28,
        orbitRy: 95,
        orbitSpeed: -0.46,
        phase: 2.5,
        radius: 26,
        color: [0.4, 0.48, 0.46],
        accent: [0.32, 0.94, 0.65],
        rotSpeed: [-0.75, 0.65, -0.35],
        tilt: -0.22,
        seed: 67,
      },
      {
        id: 'top-ice',
        kind: 'ice-comet',
        cx: 650,
        cy: 120,
        orbitRx: 90,
        orbitRy: 18,
        orbitSpeed: 0.52,
        phase: 0.2,
        radius: 22,
        color: [0.46, 0.72, 0.92],
        accent: [0.76, 0.94, 1.0],
        rotSpeed: [1.1, 0.8, -0.6],
        tilt: 0.4,
        seed: 83,
      },
      {
        id: 'bottom-ice',
        kind: 'ice-comet',
        cx: 450,
        cy: 480,
        orbitRx: 90,
        orbitRy: 18,
        orbitSpeed: -0.52,
        phase: 3.1,
        radius: 22,
        color: [0.68, 0.52, 0.86],
        accent: [0.88, 0.72, 1.0],
        rotSpeed: [-0.9, 1.0, 0.5],
        tilt: -0.35,
        seed: 97,
      },
    ],
  },

  crossfire: {
    name: '双星引力场',
    classicName: '十字要塞',
    spawns: [
      { x: 94, y: 98, angle: 0.5 },
      { x: 94, y: 502, angle: -0.5 },
      { x: 1006, y: 98, angle: Math.PI - 0.5 },
      { x: 1006, y: 502, angle: -Math.PI + 0.5 },
    ],
    walls: [
      { x: 230, y: 140, w: 120, h: 30 },
      { x: 750, y: 140, w: 120, h: 30 },
      { x: 230, y: 430, w: 120, h: 30 },
      { x: 750, y: 430, w: 120, h: 30 },
      { x: 530, y: 185, w: 40, h: 80 },
      { x: 530, y: 335, w: 40, h: 80 },
      { x: 405, y: 280, w: 90, h: 40 },
      { x: 605, y: 280, w: 90, h: 40 },
    ],
    celestials: [
      // Binary stars orbiting the center!
      {
        id: 'star-alpha',
        kind: 'star',
        cx: 550,
        cy: 300,
        orbitRx: 112,
        orbitRy: 74,
        orbitSpeed: 0.55,
        phase: 0,
        radius: 36,
        color: [1.0, 0.62, 0.2],
        accent: [1.0, 0.92, 0.58],
        rotSpeed: [0.2, 0.7, 0.1],
        tilt: 0.1,
        seed: 101,
      },
      {
        id: 'star-beta',
        kind: 'star',
        cx: 550,
        cy: 300,
        orbitRx: 112,
        orbitRy: 74,
        orbitSpeed: 0.55,
        phase: Math.PI,
        radius: 34,
        color: [0.28, 0.72, 1.0],
        accent: [0.78, 0.95, 1.0],
        rotSpeed: [-0.15, 0.85, -0.1],
        tilt: -0.15,
        seed: 109,
      },
      // Four outer drifting asteroids
      {
        id: 'quad-1',
        kind: 'asteroid',
        cx: 275,
        cy: 175,
        orbitRx: 42,
        orbitRy: 32,
        orbitSpeed: 0.6,
        phase: 0.2,
        radius: 27,
        color: [0.46, 0.44, 0.48],
        accent: [0.95, 0.45, 0.45],
        rotSpeed: [0.9, 0.6, 0.4],
        tilt: 0.3,
        seed: 113,
      },
      {
        id: 'quad-2',
        kind: 'asteroid',
        cx: 825,
        cy: 175,
        orbitRx: 42,
        orbitRy: 32,
        orbitSpeed: -0.6,
        phase: 1.7,
        radius: 27,
        color: [0.44, 0.48, 0.52],
        accent: [0.45, 0.78, 1.0],
        rotSpeed: [-0.8, 0.7, 0.5],
        tilt: -0.25,
        seed: 127,
      },
      {
        id: 'quad-3',
        kind: 'asteroid',
        cx: 275,
        cy: 425,
        orbitRx: 42,
        orbitRy: 32,
        orbitSpeed: -0.6,
        phase: 3.1,
        radius: 27,
        color: [0.44, 0.5, 0.45],
        accent: [0.32, 0.92, 0.62],
        rotSpeed: [0.7, -0.8, 0.3],
        tilt: 0.2,
        seed: 131,
      },
      {
        id: 'quad-4',
        kind: 'asteroid',
        cx: 825,
        cy: 425,
        orbitRx: 42,
        orbitRy: 32,
        orbitSpeed: 0.6,
        phase: 4.6,
        radius: 27,
        color: [0.52, 0.48, 0.4],
        accent: [0.98, 0.82, 0.34],
        rotSpeed: [-0.75, -0.6, 0.65],
        tilt: -0.2,
        seed: 139,
      },
    ],
  },

  corridor: {
    name: '彗星迷阵',
    classicName: '弹射迷宫',
    spawns: [
      { x: 92, y: 104, angle: 0.35 },
      { x: 92, y: 496, angle: -0.35 },
      { x: 1008, y: 104, angle: Math.PI - 0.35 },
      { x: 1008, y: 496, angle: -Math.PI + 0.35 },
    ],
    walls: [
      { x: 225, y: 0, w: 30, h: 195 },
      { x: 225, y: 365, w: 30, h: 235 },
      { x: 430, y: 155, w: 30, h: 290 },
      { x: 640, y: 155, w: 30, h: 290 },
      { x: 845, y: 0, w: 30, h: 235 },
      { x: 845, y: 405, w: 30, h: 195 },
      { x: 460, y: 285, w: 180, h: 30 },
    ],
    celestials: [
      {
        id: 'core-planet',
        kind: 'ringed-planet',
        cx: 550,
        cy: 300,
        orbitRx: 0,
        orbitRy: 0,
        orbitSpeed: 0,
        phase: 0,
        radius: 44,
        ringInner: 58,
        ringOuter: 80,
        color: [0.58, 0.34, 0.72],
        accent: [0.92, 0.64, 1.0],
        rotSpeed: [0.1, 0.42, 0.08],
        tilt: -0.42,
        seed: 149,
      },
      // Two counter-rotating rings of fast-drifting asteroids!
      ...[0, 1, 2, 3].map((i) => ({
        id: `inner-meteor-${i}`,
        kind: 'asteroid',
        cx: 550,
        cy: 300,
        orbitRx: 175,
        orbitRy: 125,
        orbitSpeed: 0.62,
        phase: (i * Math.PI) / 2,
        radius: 23,
        color: [0.48, 0.45, 0.44],
        accent: [1.0, 0.62, 0.28],
        rotSpeed: [1.1, 0.75, -0.5],
        tilt: 0.25 * (i % 2 ? 1 : -1),
        seed: 160 + i * 13,
      })),
      ...[0, 1, 2, 3].map((i) => ({
        id: `outer-comet-${i}`,
        kind: 'ice-comet',
        cx: 550,
        cy: 300,
        orbitRx: 345,
        orbitRy: 205,
        orbitSpeed: -0.36,
        phase: (i * Math.PI) / 2 + 0.5,
        radius: 26,
        color: [0.36, 0.64, 0.86],
        accent: [0.7, 0.94, 1.0],
        rotSpeed: [-0.85, 1.05, 0.6],
        tilt: -0.3 * (i % 2 ? 1 : -1),
        seed: 220 + i * 17,
      })),
    ],
  },
};

export function createCelestialInstances(mapId) {
  const defs = MAPS[mapId].celestials;
  return defs.map((d) => {
    const x = d.cx + Math.cos(d.phase) * d.orbitRx;
    const y = d.cy + Math.sin(d.phase) * d.orbitRy;
    return {
      ...d,
      x,
      y,
      vx: 0,
      vy: 0,
      rx: Math.random() * Math.PI * 2,
      ry: Math.random() * Math.PI * 2,
      rz: Math.random() * Math.PI * 2,
      hitFlash: 0,
    };
  });
}

export function updateCelestials(celestials, time, dt) {
  for (const c of celestials) {
    const angle = c.phase + time * c.orbitSpeed;
    const nextX = c.cx + Math.cos(angle) * c.orbitRx;
    const nextY = c.cy + Math.sin(angle) * c.orbitRy;
    if (dt > 1e-5) {
      c.vx = (nextX - c.x) / dt;
      c.vy = (nextY - c.y) / dt;
    }
    c.x = nextX;
    c.y = nextY;
    c.rx += c.rotSpeed[0] * dt;
    c.ry += c.rotSpeed[1] * dt;
    c.rz += c.rotSpeed[2] * dt;
    c.hitFlash = Math.max(0, c.hitFlash - dt * 3.8);
  }
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function moveTowardsAngle(current, target, maxDelta) {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

// Resolve circle against arena bounds, AABB walls, and dynamic circular celestial bodies
export function resolveCircleObstacles(pos, radius, walls, celestials = []) {
  pos.x = clamp(pos.x, radius + 2, ARENA_WIDTH - radius - 2);
  pos.y = clamp(pos.y, radius + 2, ARENA_HEIGHT - radius - 2);

  for (let pass = 0; pass < 3; pass++) {
    for (const w of walls) {
      const nearestX = clamp(pos.x, w.x, w.x + w.w);
      const nearestY = clamp(pos.y, w.y, w.y + w.h);
      const dx = pos.x - nearestX;
      const dy = pos.y - nearestY;
      const distSq = dx * dx + dy * dy;

      if (distSq < radius * radius) {
        if (distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.y += (dy / dist) * overlap;
        } else {
          const left = pos.x - w.x;
          const right = w.x + w.w - pos.x;
          const top = pos.y - w.y;
          const bottom = w.y + w.h - pos.y;
          const minSide = Math.min(left, right, top, bottom);
          if (minSide === left) pos.x = w.x - radius;
          else if (minSide === right) pos.x = w.x + w.w + radius;
          else if (minSide === top) pos.y = w.y - radius;
          else pos.y = w.y + w.h + radius;
        }
      }
    }

    for (const c of celestials) {
      const dx = pos.x - c.x;
      const dy = pos.y - c.y;
      const minD = radius + c.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq < minD * minD) {
        const dist = Math.sqrt(distSq) || 0.001;
        const overlap = minD - dist;
        pos.x += (dx / dist) * overlap;
        pos.y += (dy / dist) * overlap;
      }
    }

    pos.x = clamp(pos.x, radius + 2, ARENA_WIDTH - radius - 2);
    pos.y = clamp(pos.y, radius + 2, ARENA_HEIGHT - radius - 2);
  }
}

// Backwards-compatible alias
export function resolveCircleWalls(pos, radius, walls, celestials = []) {
  return resolveCircleObstacles(pos, radius, walls, celestials);
}

// Ray vs arena bounds, AABB walls, AND circular celestial bodies
export function raycastArena(ox, oy, dx, dy, maxDist, walls, padding = 0, celestials = []) {
  let bestT = maxDist;
  let hitNx = 0;
  let hitNy = 0;
  let hit = false;
  let hitBody = null;

  // Arena bounds
  const minX = padding;
  const maxX = ARENA_WIDTH - padding;
  const minY = padding;
  const maxY = ARENA_HEIGHT - padding;

  if (dx < -1e-6) {
    const t = (minX - ox) / dx;
    if (t >= 0 && t < bestT) { bestT = t; hitNx = 1; hitNy = 0; hit = true; hitBody = null; }
  } else if (dx > 1e-6) {
    const t = (maxX - ox) / dx;
    if (t >= 0 && t < bestT) { bestT = t; hitNx = -1; hitNy = 0; hit = true; hitBody = null; }
  }

  if (dy < -1e-6) {
    const t = (minY - oy) / dy;
    if (t >= 0 && t < bestT) { bestT = t; hitNx = 0; hitNy = 1; hit = true; hitBody = null; }
  } else if (dy > 1e-6) {
    const t = (maxY - oy) / dy;
    if (t >= 0 && t < bestT) { bestT = t; hitNx = 0; hitNy = -1; hit = true; hitBody = null; }
  }

  // Wall AABBs
  for (const w of walls) {
    const x1 = w.x - padding;
    const y1 = w.y - padding;
    const x2 = w.x + w.w + padding;
    const y2 = w.y + w.h + padding;

    let tmin = -Infinity;
    let tmax = Infinity;
    let nx = 0;
    let ny = 0;

    if (Math.abs(dx) < 1e-7) {
      if (ox < x1 || ox > x2) continue;
    } else {
      const tx1 = (x1 - ox) / dx;
      const tx2 = (x2 - ox) / dx;
      const tEnter = Math.min(tx1, tx2);
      const tExit = Math.max(tx1, tx2);
      if (tEnter > tmin) {
        tmin = tEnter;
        nx = dx > 0 ? -1 : 1;
        ny = 0;
      }
      tmax = Math.min(tmax, tExit);
    }

    if (Math.abs(dy) < 1e-7) {
      if (oy < y1 || oy > y2) continue;
    } else {
      const ty1 = (y1 - oy) / dy;
      const ty2 = (y2 - oy) / dy;
      const tEnter = Math.min(ty1, ty2);
      const tExit = Math.max(ty1, ty2);
      if (tEnter > tmin) {
        tmin = tEnter;
        nx = 0;
        ny = dy > 0 ? -1 : 1;
      }
      tmax = Math.min(tmax, tExit);
    }

    if (tmax >= Math.max(0, tmin) && tmin >= 0 && tmin < bestT) {
      bestT = tmin;
      hitNx = nx;
      hitNy = ny;
      hit = true;
      hitBody = null;
    }
  }

  // Dynamic circular celestial bodies & asteroids
  for (const c of celestials) {
    const r = c.radius + padding;
    const fx = ox - c.x;
    const fy = oy - c.y;
    const b = 2 * (fx * dx + fy * dy);
    const cv = fx * fx + fy * fy - r * r;

    // If ray originates inside an asteroid (e.g., asteroid drifted onto bullet), bounce outward immediately
    if (cv < 0) {
      const dist = Math.hypot(fx, fy) || 1;
      const nx = fx / dist;
      const ny = fy / dist;
      if (dx * nx + dy * ny < 0 && 0 < bestT) {
        bestT = 0;
        hitNx = nx;
        hitNy = ny;
        hit = true;
        hitBody = c;
      }
      continue;
    }

    const disc = b * b - 4 * cv;
    if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) * 0.5;
    if (t >= 0 && t < bestT) {
      const hx = ox + dx * t;
      const hy = oy + dy * t;
      const len = Math.hypot(hx - c.x, hy - c.y) || 1;
      bestT = t;
      hitNx = (hx - c.x) / len;
      hitNy = (hy - c.y) / len;
      hit = true;
      hitBody = c;
    }
  }

  if (!hit) return null;
  return {
    t: bestT,
    x: ox + dx * bestT,
    y: oy + dy * bestT,
    nx: hitNx,
    ny: hitNy,
    body: hitBody,
  };
}

export function hasLineOfSight(x1, y1, x2, y2, walls, padding = 4, celestials = []) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return true;
  const hit = raycastArena(x1, y1, dx / dist, dy / dist, dist - 2, walls, padding, celestials);
  return hit === null;
}
