// Tactical AI controller: bullet-hell dodging, dynamic asteroid/planet avoidance, direct + 1-bounce bank shots

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  hasLineOfSight,
  raycastArena,
  normalizeAngle,
} from './maps.js?v=5';

const DIFFICULTY_PRESETS = {
  easy: {
    dodgeWeight: 1.5,
    aimJitter: 0.24,
    fireRateScale: 1.45,
    useBankShots: false,
    leadFactor: 0.35,
  },
  normal: {
    dodgeWeight: 3.2,
    aimJitter: 0.085,
    fireRateScale: 1.0,
    useBankShots: true,
    leadFactor: 0.74,
  },
  hard: {
    dodgeWeight: 4.6,
    aimJitter: 0.032,
    fireRateScale: 0.85,
    useBankShots: true,
    leadFactor: 0.92,
  },
};

export function createAIState(seed = 0) {
  return {
    strafeDir: seed % 2 === 0 ? 1 : -1,
    strafeTimer: 1.2 + Math.random() * 1.5,
    wanderAngle: Math.random() * Math.PI * 2,
    wanderTimer: 0.6 + Math.random() * 1.2,
    cachedAimAngle: null,
    bankCheckCooldown: Math.random() * 0.2,
  };
}

export function computeAIControls(tank, state, dt, difficulty = 'normal') {
  const basePreset = DIFFICULTY_PRESETS[difficulty] || DIFFICULTY_PRESETS.normal;
  const esc = state.escalation || { tier: 1, bulletSpeed: state.config.bulletSpeed };
  const tierBonus = Math.max(0, esc.tier - 1);
  // Dynamically escalate AI sharpness, dodging, and aggression every 20s tier!
  const preset = {
    dodgeWeight: basePreset.dodgeWeight + tierBonus * 0.55,
    aimJitter: Math.max(0.015, basePreset.aimJitter * Math.pow(0.82, tierBonus)),
    fireRateScale: Math.max(0.68, basePreset.fireRateScale * Math.pow(0.92, tierBonus)),
    useBankShots: basePreset.useBankShots || esc.tier >= 2,
    leadFactor: Math.min(0.98, basePreset.leadFactor + tierBonus * 0.08),
  };
  const ai = tank.ai;
  const walls = state.activeWalls;
  const celestials = state.activeCelestials;

  ai.strafeTimer -= dt;
  if (ai.strafeTimer <= 0) {
    ai.strafeDir *= -1;
    ai.strafeTimer = 1.4 + Math.random() * 2.1;
  }

  ai.wanderTimer -= dt;
  if (ai.wanderTimer <= 0) {
    ai.wanderAngle += (Math.random() - 0.5) * 1.6;
    ai.wanderTimer = 0.8 + Math.random() * 1.4;
  }

  // 1. Find best enemy target
  const enemies = state.tanks.filter((t) => t.alive && t.id !== tank.id);
  if (enemies.length === 0) {
    return { moveX: 0, moveY: 0, aimAngle: tank.turretAngle, fire: false };
  }

  let target = enemies[0];
  let bestScore = Infinity;
  for (const e of enemies) {
    const dist = Math.hypot(e.x - tank.x, e.y - tank.y);
    const los = hasLineOfSight(tank.x, tank.y, e.x, e.y, walls, 5, celestials);
    const score = dist * (los ? 0.72 : 1.0);
    if (score < bestScore) {
      bestScore = score;
      target = e;
    }
  }

  // 2. Movement steering: Bullet Dodge + Wall/Asteroid Avoidance + Tactical Orbit
  let steerX = 0;
  let steerY = 0;
  let maxUrgency = 0;

  // 2a. Bullet evasion
  for (const b of state.bullets) {
    if (!state.selfHit && b.ownerId === tank.id) continue;
    if (state.selfHit && b.ownerId === tank.id && b.bounces === 0 && b.age < 0.25) continue;

    const rx = tank.x - b.x;
    const ry = tank.y - b.y;
    const dist = Math.hypot(rx, ry);
    if (dist > 340) continue;

    const bSpeed = Math.hypot(b.vx, b.vy) || 1;
    const bdx = b.vx / bSpeed;
    const bdy = b.vy / bSpeed;

    const proj = rx * bdx + ry * bdy;
    if (proj > -18 && proj < 300) {
      const closestX = b.x + bdx * Math.max(0, proj);
      const closestY = b.y + bdy * Math.max(0, proj);
      const perpX = tank.x - closestX;
      const perpY = tank.y - closestY;
      const perpDist = Math.hypot(perpX, perpY);

      const dangerRadius = 64;
      if (perpDist < dangerRadius) {
        const timeToHit = Math.max(0.05, proj / bSpeed);
        const urgency = ((dangerRadius - perpDist) / dangerRadius) / (timeToHit + 0.14);
        maxUrgency = Math.max(maxUrgency, urgency);

        let ex;
        let ey;
        if (perpDist > 2) {
          ex = perpX / perpDist;
          ey = perpY / perpDist;
        } else {
          ex = -bdy * ai.strafeDir;
          ey = bdx * ai.strafeDir;
        }

        const awayX = rx / (dist + 1);
        const awayY = ry / (dist + 1);

        steerX += (ex * 0.85 + awayX * 0.25) * urgency * preset.dodgeWeight;
        steerY += (ey * 0.85 + awayY * 0.25) * urgency * preset.dodgeWeight;
      }
    }
  }

  // 2b. Arena boundary repulsion
  const edgeMargin = 78;
  if (tank.x < edgeMargin) steerX += ((edgeMargin - tank.x) / edgeMargin) * 2.4;
  if (tank.x > ARENA_WIDTH - edgeMargin) steerX -= ((tank.x - (ARENA_WIDTH - edgeMargin)) / edgeMargin) * 2.4;
  if (tank.y < edgeMargin) steerY += ((edgeMargin - tank.y) / edgeMargin) * 2.4;
  if (tank.y > ARENA_HEIGHT - edgeMargin) steerY -= ((tank.y - (ARENA_HEIGHT - edgeMargin)) / edgeMargin) * 2.4;

  // 2c. Static wall repulsion
  const wallMargin = 46;
  for (const w of walls) {
    const cx = Math.max(w.x, Math.min(tank.x, w.x + w.w));
    const cy = Math.max(w.y, Math.min(tank.y, w.y + w.h));
    const dx = tank.x - cx;
    const dy = tank.y - cy;
    const d = Math.hypot(dx, dy);
    if (d < wallMargin && d > 0.01) {
      const f = ((wallMargin - d) / wallMargin) * 2.6;
      steerX += (dx / d) * f;
      steerY += (dy / d) * f;
    }
  }

  // 2d. Dynamic celestial & moving asteroid avoidance (with slight lookahead)
  for (const c of celestials) {
    const predCx = c.x + c.vx * 0.22;
    const predCy = c.y + c.vy * 0.22;
    const dx = tank.x - predCx;
    const dy = tank.y - predCy;
    const d = Math.hypot(dx, dy);
    const safeR = c.radius + 54;
    if (d < safeR && d > 0.01) {
      const f = ((safeR - d) / safeR) * 3.4;
      const nx = dx / d;
      const ny = dy / d;
      // Push outward + slight tangent glide so mechs gracefully sling around planets
      steerX += (nx * 0.85 - ny * 0.35 * ai.strafeDir) * f;
      steerY += (ny * 0.85 + nx * 0.35 * ai.strafeDir) * f;
    }
  }

  // 2e. Separation from other mechs/tanks
  for (const other of enemies) {
    const dx = tank.x - other.x;
    const dy = tank.y - other.y;
    const d = Math.hypot(dx, dy);
    if (d < 130 && d > 0.01) {
      const f = ((130 - d) / 130) * 1.8;
      steerX += (dx / d) * f;
      steerY += (dy / d) * f;
    }
  }

  // 2f. Tactical positioning around target
  const toTx = target.x - tank.x;
  const toTy = target.y - tank.y;
  const distToTarget = Math.hypot(toTx, toTy) || 1;
  const dirTx = toTx / distToTarget;
  const dirTy = toTy / distToTarget;

  const preferredDist =
    tank.faction.personality === 'flanker' ? 210 :
    tank.faction.personality === 'sniper' ? 390 :
    tank.faction.personality === 'dodger' ? 310 : 280;

  const tacticalWeight = maxUrgency > 2.2 ? 0.35 : 1.0;

  let approach = 0;
  if (distToTarget > preferredDist + 55) approach = 0.85;
  else if (distToTarget < preferredDist - 55) approach = -0.75;

  const strafeX = -dirTy * ai.strafeDir;
  const strafeY = dirTx * ai.strafeDir;

  steerX += (dirTx * approach + strafeX * 0.72 + Math.cos(ai.wanderAngle) * 0.25) * tacticalWeight;
  steerY += (dirTy * approach + strafeY * 0.72 + Math.sin(ai.wanderAngle) * 0.25) * tacticalWeight;

  // 2g. Power-up pursuit: steer toward nearby supply drops when not urgently dodging a lethal shot
  if (state.pickups && state.pickups.length > 0 && maxUrgency < 2.1) {
    let bestPickup = null;
    let bestDist = 380;
    for (const p of state.pickups) {
      const pd = Math.hypot(p.x - tank.x, p.y - tank.y);
      if (pd < bestDist) {
        bestDist = pd;
        bestPickup = p;
      }
    }
    if (bestPickup && bestDist > 6) {
      const pull = (1.95 - (bestDist / 380) * 0.85) * tacticalWeight;
      steerX += ((bestPickup.x - tank.x) / bestDist) * pull;
      steerY += ((bestPickup.y - tank.y) / bestDist) * pull;
    }
  }

  const steerLen = Math.hypot(steerX, steerY);
  const moveX = steerLen > 0.08 ? steerX / steerLen : 0;
  const moveY = steerLen > 0.08 ? steerY / steerLen : 0;

  // 3. Aiming & Firing (direct lead shot OR 1-bounce bank shot, scaled with current overdrive bulletSpeed)
  const bulletSpeed = esc.bulletSpeed || state.config.bulletSpeed;
  const leadTime = Math.min(0.65, distToTarget / bulletSpeed) * preset.leadFactor;
  const predX = Math.max(24, Math.min(ARENA_WIDTH - 24, target.x + target.vx * leadTime));
  const predY = Math.max(24, Math.min(ARENA_HEIGHT - 24, target.y + target.vy * leadTime));

  const directLos = hasLineOfSight(tank.x, tank.y, predX, predY, walls, 5, celestials);
  let aimAngle = Math.atan2(predY - tank.y, predX - tank.x);
  let shouldFire = false;

  if (directLos) {
    shouldFire = true;
  } else if (preset.useBankShots) {
    ai.bankCheckCooldown -= dt;
    if (ai.bankCheckCooldown <= 0) {
      ai.bankCheckCooldown = Math.max(0.07, 0.14 - tierBonus * 0.015);
      ai.cachedAimAngle = findBankShotAngle(tank, predX, predY, walls, celestials, state.selfHit);
    }
    if (ai.cachedAimAngle !== null) {
      aimAngle = ai.cachedAimAngle;
      shouldFire = true;
    } else {
      const openingAngle = findSuppressiveAngle(tank, target, walls, celestials);
      if (openingAngle !== null) {
        aimAngle = openingAngle;
        shouldFire = Math.random() < Math.min(0.62, 0.34 + tierBonus * 0.07);
      }
    }
  } else {
    shouldFire = Math.random() < 0.14;
  }

  if (shouldFire && state.selfHit) {
    const wallCheck = raycastArena(tank.x, tank.y, Math.cos(aimAngle), Math.sin(aimAngle), 58, walls, 4, celestials);
    if (wallCheck) {
      shouldFire = false;
    }
  }

  if (shouldFire && tank.fireCooldown <= 0) {
    aimAngle += (Math.random() - 0.5) * preset.aimJitter;
  }

  const aimDiff = Math.abs(normalizeAngle(aimAngle - tank.turretAngle));
  const fireReady = shouldFire && aimDiff < 0.38 && tank.aiFireGate <= 0;

  if (fireReady) {
    tank.aiFireGate = (0.04 + Math.random() * 0.14) * preset.fireRateScale;
  }

  return {
    moveX,
    moveY,
    aimAngle,
    fire: fireReady,
    fireCooldownScale: preset.fireRateScale,
  };
}

function findBankShotAngle(tank, tx, ty, walls, celestials, selfHit) {
  const mirrors = [
    { x: tx, y: -ty },
    { x: tx, y: ARENA_HEIGHT * 2 - ty },
    { x: -tx, y: ty },
    { x: ARENA_WIDTH * 2 - tx, y: ty },
  ];

  for (const w of walls) {
    mirrors.push(
      { x: 2 * w.x - tx, y: ty },
      { x: 2 * (w.x + w.w) - tx, y: ty },
      { x: tx, y: 2 * w.y - ty },
      { x: tx, y: 2 * (w.y + w.h) - ty }
    );
  }

  let bestAngle = null;
  let bestDist = 1150;

  // Test border & wall mirror bank shots
  for (const m of mirrors) {
    const dx = m.x - tank.x;
    const dy = m.y - tank.y;
    const totalDist = Math.hypot(dx, dy);
    if (totalDist < 60 || totalDist > bestDist) continue;

    const dirX = dx / totalDist;
    const dirY = dy / totalDist;
    const hit1 = raycastArena(tank.x, tank.y, dirX, dirY, totalDist, walls, 4, celestials);
    if (!hit1) continue;
    if (selfHit && hit1.t < 58) continue;

    const dot = dirX * hit1.nx + dirY * hit1.ny;
    const rdx = dirX - 2 * dot * hit1.nx;
    const rdy = dirY - 2 * dot * hit1.ny;

    const remDist = Math.hypot(tx - hit1.x, ty - hit1.y);
    if (remDist < 15) continue;

    const dotTarget = ((tx - hit1.x) / remDist) * rdx + ((ty - hit1.y) / remDist) * rdy;
    if (dotTarget < 0.985) continue;

    const hit2 = raycastArena(
      hit1.x + hit1.nx * 2,
      hit1.y + hit1.ny * 2,
      rdx,
      rdy,
      remDist - 10,
      walls,
      4,
      celestials
    );
    if (!hit2) {
      bestDist = totalDist;
      bestAngle = Math.atan2(dirY, dirX);
    }
  }

  // Also test angled ricochets off nearby asteroids / celestial bodies
  if (bestAngle === null && celestials.length > 0) {
    const baseAngle = Math.atan2(ty - tank.y, tx - tank.x);
    for (let i = -5; i <= 5; i++) {
      if (i === 0) continue;
      const a = baseAngle + i * 0.24;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const hit1 = raycastArena(tank.x, tank.y, dx, dy, 520, walls, 4, celestials);
      if (!hit1 || (selfHit && hit1.t < 58)) continue;

      const dot = dx * hit1.nx + dy * hit1.ny;
      const rdx = dx - 2 * dot * hit1.nx;
      const rdy = dy - 2 * dot * hit1.ny;

      const remDist = Math.hypot(tx - hit1.x, ty - hit1.y);
      if (remDist > 520 || remDist < 20) continue;
      const dotTarget = ((tx - hit1.x) / remDist) * rdx + ((ty - hit1.y) / remDist) * rdy;
      if (dotTarget > 0.96) {
        const hit2 = raycastArena(hit1.x + hit1.nx * 2, hit1.y + hit1.ny * 2, rdx, rdy, remDist - 12, walls, 4, celestials);
        if (!hit2) return a;
      }
    }
  }

  return bestAngle;
}

function findSuppressiveAngle(tank, target, walls, celestials) {
  const base = Math.atan2(target.y - tank.y, target.x - tank.x);
  const offsets = [0.45, -0.45, 0.8, -0.8, 1.15, -1.15];
  for (const off of offsets) {
    const a = base + off;
    const hit = raycastArena(tank.x, tank.y, Math.cos(a), Math.sin(a), 190, walls, 5, celestials);
    if (!hit) return a;
  }
  return null;
}
