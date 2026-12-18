// Mecha & Tank Battle Royale — Core simulation, dynamic asteroids/celestials, 3D WebGL + 2D Canvas dual renderer

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  GRID_SIZE,
  FACTIONS,
  MAPS,
  createCelestialInstances,
  updateCelestials,
  clamp,
  normalizeAngle,
  moveTowardsAngle,
  resolveCircleObstacles,
  raycastArena,
} from './maps.js?v=5';
import { createAIState, computeAIControls } from './ai.js?v=5';
import { sound } from './audio.js?v=5';
import { SpaceRenderer3D } from './renderer3d.js?v=5';

const GAME_CONFIG = {
  tankRadius: 16,
  tankSpeed: 222,
  turretTurnRate: 12.0,
  hullTurnRate: 10.8,
  bulletSpeed: 380,
  bulletRadius: 4.5,
  bulletMaxBounces: 5,
  bulletLifetime: 6.4,
  bulletTrailLength: 138,
  fireCooldown: 0.48,
  maxActiveBulletsPerTank: 7,
  escalationInterval: 20, // Speed, weapon tier & difficulty upgrade every 20s
};

const TIER_WEAPONS = [
  { name: '标准轨道炮', unlock: '标准单发弹射轨道炮' },
  { name: '双联速射炮', unlock: '解锁【双联平行速射】· 天体提速 · AI 强化' },
  { name: '三向散射炮', unlock: '解锁【三向扇形弹幕】· 反弹+1 · AI 强化' },
  { name: '分裂超新星', unlock: '解锁【超新星分裂弹】· 撞击分裂 3 束子光束' },
  { name: '五连终极超载', unlock: '解锁【五连扇形超载 + 频繁分裂弹】· 极限提速' },
];

// 6 Cosmic Supply Drop Power-Ups (2 random distinct items spawn every 20 seconds!)
const POWERUP_DEFS = {
  shield: {
    type: 'shield',
    icon: '🛡️',
    name: '10s 防护盾',
    short: '护盾',
    duration: 10,
    color: '#38e8ff',
    rgb: [0.22, 0.91, 1.0],
  },
  twin: {
    type: 'twin',
    icon: '⚡',
    name: '双排齐射',
    short: '双排',
    duration: 12,
    color: '#2fe689',
    rgb: [0.18, 0.9, 0.54],
  },
  burst: {
    type: 'burst',
    icon: '🔥',
    name: '二连发突击',
    short: '二连发',
    duration: 12,
    color: '#ff8c38',
    rgb: [1.0, 0.55, 0.22],
  },
  overclock: {
    type: 'overclock',
    icon: '🚀',
    name: '曲速超频',
    short: '曲速',
    duration: 10,
    color: '#ffe047',
    rgb: [1.0, 0.88, 0.28],
  },
  nova: {
    type: 'nova',
    icon: '💥',
    name: '分裂超新星',
    short: '超新星',
    duration: 12,
    color: '#f45bff',
    rgb: [0.96, 0.36, 1.0],
  },
  emp: {
    type: 'emp',
    icon: '🌀',
    name: '电磁清弹波',
    short: '清弹波',
    duration: 0, // Instant pulse + knockback + repair
    color: '#9e7bff',
    rgb: [0.62, 0.48, 1.0],
  },
};
const POWERUP_TYPES = Object.keys(POWERUP_DEFS);
let nextPickupUid = 1;

function computeEscalation(matchTime) {
  const interval = GAME_CONFIG.escalationInterval;
  const tier = Math.floor(matchTime / interval) + 1;
  const step = tier - 1;
  const weaponMeta = TIER_WEAPONS[Math.min(step, TIER_WEAPONS.length - 1)];
  const extraTier = step >= TIER_WEAPONS.length;

  const speedLabel = 1 + step * 0.15;
  return {
    tier,
    step,
    weaponName: weaponMeta.name,
    unlockText: extraTier
      ? `极限超载 LV.${tier} · 全属性持续飙升 · 弹幕极限密度`
      : weaponMeta.unlock,
    speedLabel,
    tankSpeed: GAME_CONFIG.tankSpeed * Math.min(1.9, 1 + step * 0.12),
    bulletSpeed: GAME_CONFIG.bulletSpeed * Math.min(2.3, 1 + step * 0.16),
    fireCooldown: Math.max(0.20, GAME_CONFIG.fireCooldown * Math.pow(0.88, step)),
    cosmosSpeed: Math.min(2.8, 1 + step * 0.22),
    maxBounces: GAME_CONFIG.bulletMaxBounces + Math.min(3, Math.floor(step / 2)),
    maxBulletsPerTank: GAME_CONFIG.maxActiveBulletsPerTank + Math.min(18, step * 4),
    progress: (matchTime % interval) / interval,
  };
}

// ==================== STATE ====================
const state = {
  phase: 'menu',       // 'menu' | 'countdown' | 'playing' | 'paused' | 'ending' | 'ended'
  viewMode: '3d-orbit', // '3d-orbit' | '3d-chase' | '2d'
  spaceTheme: true,    // true = dynamic asteroids/planets + mechs; false = classic 2D walls + tanks
  mode: '1p',          // '1p' | '2p' | 'ai'
  mapId: 'classic',
  maxHp: 5,
  difficulty: 'normal',
  selfHit: false,
  aiSpeed: 1,

  activeWalls: [],
  activeCelestials: [],
  tanks: [],
  bullets: [],
  pickups: [],
  particles: [],
  rings: [],
  muzzleFlashes: [],

  matchTime: 0,
  cosmosTime: 0,
  escalation: computeEscalation(0),
  tierBannerTimer: 0,
  pickupToastTimer: 0,
  lastSupplyWave: 0,
  countdown: 0,
  lastCountNum: 0,
  eliminationOrder: [],
  winner: null,
  shakeTime: 0,
  shakeIntensity: 0,

  config: GAME_CONFIG,
};

// ==================== INPUT ====================
const keys = new Set();
const mouse = {
  normX: 0.5,
  normY: 0.5,
  x: ARENA_WIDTH / 2,
  y: ARENA_HEIGHT / 2,
  down: false,
  active: false,
};

// ==================== DOM REFS ====================
const canvas3d = document.getElementById('game-canvas-3d');
const canvas2d = document.getElementById('game-canvas');
const ctx2d = canvas2d.getContext('2d');
const renderer3d = new SpaceRenderer3D(canvas3d);

// Fallback gracefully to 2D if WebGL is unavailable
if (!renderer3d.supported) {
  state.viewMode = '2d';
  state.spaceTheme = false;
}

const startOverlay = document.getElementById('start-overlay');
const winnerOverlay = document.getElementById('winner-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const countdownBanner = document.getElementById('countdown-banner');
const tierBanner = document.getElementById('tier-banner');
const tierBannerKicker = document.getElementById('tier-banner-kicker');
const tierBannerTitle = document.getElementById('tier-banner-title');
const tierMeter = document.getElementById('tier-meter');
const tierLvEl = document.getElementById('tier-lv');
const tierWeaponEl = document.getElementById('tier-weapon');
const tierSpdEl = document.getElementById('tier-spd');
const tierBarFillEl = document.getElementById('tier-bar-fill');
const pickupLabelsEl = document.getElementById('pickup-labels');
const pickupToastEl = document.getElementById('pickup-toast');

const winnerPill = document.getElementById('winner-pill');
const winnerIcon = document.getElementById('winner-icon');
const winnerNameEl = document.getElementById('winner-name');
const winnerStatsEl = document.getElementById('winner-stats');
const matchTimerEl = document.getElementById('match-timer');
const controlsHintEl = document.getElementById('controls-hint');

const emblemTopEl = document.getElementById('emblem-top');
const footerSubtitleEl = document.getElementById('footer-subtitle');
const cardKickerEl = document.getElementById('card-kicker');
const startTitleEl = document.getElementById('start-title');
const cardDescEl = document.getElementById('card-desc');
const mapLabelEl = document.getElementById('map-label');
const mapOptClassic = document.getElementById('map-opt-classic');
const mapOptCrossfire = document.getElementById('map-opt-crossfire');
const mapOptCorridor = document.getElementById('map-opt-corridor');

const btnStart = document.getElementById('btn-start');
const btnRematch = document.getElementById('btn-rematch');
const btnSettings = document.getElementById('btn-settings');
const btnResume = document.getElementById('btn-resume');
const btnPauseRestart = document.getElementById('btn-pause-restart');
const btnPauseMenu = document.getElementById('btn-pause-menu');
const btnView = document.getElementById('btn-view');
const btnSpeed = document.getElementById('btn-speed');
const btnSound = document.getElementById('btn-sound');
const btnPause = document.getElementById('btn-pause');
const btnQuickRestart = document.getElementById('btn-quick-restart');
const btnMenu = document.getElementById('btn-menu');

// ==================== CANVAS DPR SCALING ====================
function resizeCanvases() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(ARENA_WIDTH * dpr);
  const h = Math.round(ARENA_HEIGHT * dpr);

  canvas2d.width = w;
  canvas2d.height = h;
  ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (renderer3d.supported) {
    renderer3d.resize(w, h);
  }
}
resizeCanvases();
window.addEventListener('resize', resizeCanvases);

function syncCanvasVisibility() {
  const use3d = state.viewMode !== '2d' && renderer3d.supported;
  canvas3d.classList.toggle('is-hidden', !use3d);
  canvas2d.classList.toggle('is-hidden', use3d);

  if (state.viewMode === '3d-orbit') btnView.textContent = '视角: 3D战术';
  else if (state.viewMode === '3d-chase') btnView.textContent = '视角: 3D追尾';
  else btnView.textContent = '视角: 2D俯视';
}

function syncThemeCopy() {
  if (state.spaceTheme) {
    emblemTopEl.textContent = 'MECHA';
    footerSubtitleEl.textContent = 'COSMIC MECHA 3D';
    cardKickerEl.textContent = '3D COSMIC MECHA ARENA';
    startTitleEl.textContent = 'MECHA BATTLE ROYALE';
    cardDescEl.textContent =
      '驾驶武装机甲在深空星域激战！等离子光束会在动态公转的陨石与行星间多次曲折弹射，闪避弹幕、利用天体反弹角击溃对手！';
    mapLabelEl.textContent = '星域地图';
    mapOptClassic.textContent = MAPS.classic.name;
    mapOptCrossfire.textContent = MAPS.crossfire.name;
    mapOptCorridor.textContent = MAPS.corridor.name;
    btnStart.textContent = '启动机甲出击';
  } else {
    emblemTopEl.textContent = 'BATTLE';
    footerSubtitleEl.textContent = 'TANK BATTLE 2D';
    cardKickerEl.textContent = 'NEON RICOCHET ARENA';
    startTitleEl.textContent = 'TANK BATTLE ROYALE';
    cardDescEl.textContent =
      '经典 2D 霓虹弹射坦克模式！子弹可在墙壁间多次反弹，织出几何激光网，成为最后存活的坦克！';
    mapLabelEl.textContent = '竞技场地图';
    mapOptClassic.textContent = MAPS.classic.classicName;
    mapOptCrossfire.textContent = MAPS.crossfire.classicName;
    mapOptCorridor.textContent = MAPS.corridor.classicName;
    btnStart.textContent = '开始对战';
  }
}

function updateControlsHint() {
  const unitVerb = state.spaceTheme ? '推进移动' : '移动';
  const weapon = state.spaceTheme ? '轨道炮' : '射击';
  if (state.mode === '1p') {
    controlsHintEl.innerHTML =
      `<span><kbd>WASD</kbd> / <kbd>方向键</kbd> ${unitVerb}</span>` +
      `<span><kbd>鼠标</kbd> ${state.viewMode !== '2d' ? '3D 瞄准' : '瞄准'}</span>` +
      `<span><kbd>左键</kbd> / <kbd>Space</kbd> ${weapon}</span>` +
      `<span><kbd>V</kbd> 切视角 · <kbd>R</kbd> 重开</span>`;
  } else if (state.mode === '2p') {
    controlsHintEl.innerHTML =
      '<span><strong>红方 1P:</strong> <kbd>WASD</kbd> + <kbd>Space</kbd> / <kbd>F</kbd></span>' +
      '<span><strong>绿方 2P:</strong> <kbd>方向键</kbd> + <kbd>Enter</kbd> / <kbd>M</kbd></span>' +
      '<span><kbd>V</kbd> 实时切 3D/2D 视角</span>';
  } else {
    controlsHintEl.innerHTML =
      `<span>4 台智能 AI ${state.spaceTheme ? '宇宙机甲' : '坦克'}全自动混战观战！</span>` +
      '<span>支持 <kbd>V</kbd> 切换 3D 战术/追尾视角与 <kbd>2.0x</kbd> 倍速</span>';
  }
}

// ==================== SEGMENTED CONTROLS ====================
function bindSegmented(containerId, onChange) {
  const el = document.getElementById(containerId);
  el.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    el.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    onChange(btn.dataset.value);
  });
}

bindSegmented('view-selector', (val) => {
  if (val !== '2d' && !renderer3d.supported) return;
  state.viewMode = val;
  state.spaceTheme = val !== '2d';
  syncCanvasVisibility();
  syncThemeCopy();
  updateControlsHint();
  if (state.phase === 'menu') {
    setupDemoPreview();
  }
});

bindSegmented('mode-selector', (val) => {
  state.mode = val;
  updateControlsHint();
  if (state.phase === 'menu') {
    setupDemoPreview();
  }
});

bindSegmented('map-selector', (val) => {
  state.mapId = val;
  if (state.phase === 'menu') {
    setupDemoPreview();
  }
});

bindSegmented('hp-selector', (val) => {
  state.maxHp = Number(val);
});

bindSegmented('diff-selector', (val) => {
  state.difficulty = val;
});

bindSegmented('selfhit-selector', (val) => {
  state.selfHit = val === 'on';
});

// ==================== MATCH LIFECYCLE ====================
function buildArenaAndUnits() {
  const map = MAPS[state.mapId];

  if (state.spaceTheme) {
    state.activeWalls = [];
    state.activeCelestials = createCelestialInstances(state.mapId);
    updateCelestials(state.activeCelestials, state.cosmosTime, 0);
  } else {
    state.activeWalls = map.walls;
    state.activeCelestials = [];
  }

  state.tanks = FACTIONS.map((faction, idx) => {
    const sp = map.spawns[idx];
    let controller = 'ai';
    let label = faction.aiName;

    if (state.mode === '1p' && idx === 0) {
      controller = 'p1';
      label = state.spaceTheme ? 'YOU · 绯红机甲' : 'YOU (玩家)';
    } else if (state.mode === '2p' && idx === 0) {
      controller = 'p1-kb';
      label = state.spaceTheme ? 'P1 · 绯红机甲' : 'P1 · 红方';
    } else if (state.mode === '2p' && idx === 1) {
      controller = 'p2-kb';
      label = state.spaceTheme ? 'P2 · 翠影机甲' : 'P2 · 绿方';
    }

    return {
      id: idx,
      faction,
      label,
      controller,
      x: sp.x,
      y: sp.y,
      vx: 0,
      vy: 0,
      hullAngle: sp.angle,
      turretAngle: sp.angle,
      hp: state.maxHp,
      maxHp: state.maxHp,
      alive: true,
      rank: null,
      fireCooldown: controller === 'ai' && state.mode !== 'ai' ? 0.78 + idx * 0.08 : 0.22 + idx * 0.05,
      aiFireGate: controller === 'ai' && state.mode !== 'ai' ? 0.45 : 0.15,
      recoil: 0,
      hitFlash: 0,
      invulnTimer: 0,
      trackOffset: 0,
      kills: 0,
      shots: 0,
      volleys: 0,
      ricochetKills: 0,
      pendingBurstTimer: 0,
      buffs: {
        shield: 0,
        twin: 0,
        burst: 0,
        overclock: 0,
        nova: 0,
      },
      ai: createAIState(idx),
    };
  });
}

function setupDemoPreview() {
  buildArenaAndUnits();
  state.bullets = [];
  state.pickups = [];
  state.particles = [];
  state.rings = [];
  state.muzzleFlashes = [];
  state.matchTime = 0;
  state.escalation = computeEscalation(0);
  state.tierBannerTimer = 0;
  state.pickupToastTimer = 0;
  state.lastSupplyWave = 0;
  tierBanner.classList.add('is-hidden');
  pickupToastEl.classList.add('is-hidden');
  pickupLabelsEl.innerHTML = '';
  state.winner = null;
  state.eliminationOrder = [];
  syncCanvasVisibility();
  syncThemeCopy();
  syncHudAll();
  updateTimerDisplay();
  updateEscalationHud();
}

function startMatch() {
  sound.ensureContext();
  buildArenaAndUnits();
  state.bullets = [];
  state.pickups = [];
  state.particles = [];
  state.rings = [];
  state.muzzleFlashes = [];
  state.matchTime = 0;
  state.escalation = computeEscalation(0);
  state.tierBannerTimer = 0;
  state.pickupToastTimer = 0;
  state.lastSupplyWave = 0;
  tierBanner.classList.add('is-hidden');
  pickupToastEl.classList.add('is-hidden');
  pickupLabelsEl.innerHTML = '';
  state.eliminationOrder = [];
  state.winner = null;
  state.shakeTime = 0;
  state.phase = 'countdown';
  state.countdown = 1.65;
  state.lastCountNum = 4;

  startOverlay.classList.add('is-hidden');
  winnerOverlay.classList.add('is-hidden');
  pauseOverlay.classList.add('is-hidden');
  btnSpeed.hidden = state.mode !== 'ai';
  btnPause.textContent = '暂停';

  syncCanvasVisibility();
  syncHudAll();
  updateTimerDisplay();
  updateEscalationHud();

  for (const t of state.tanks) {
    state.rings.push({
      x: t.x,
      y: t.y,
      radius: 10,
      maxRadius: 58,
      color: t.faction.color,
      alpha: 0.85,
      lineWidth: 2.5,
    });
  }
}

function cycleViewMode() {
  if (!renderer3d.supported) return;
  const order = state.spaceTheme ? ['3d-orbit', '3d-chase', '2d'] : ['2d', '3d-orbit', '3d-chase'];
  const idx = (order.indexOf(state.viewMode) + 1) % order.length;
  state.viewMode = order[idx];

  // If currently on menu, also update theme & active radio button
  if (state.phase === 'menu') {
    state.spaceTheme = state.viewMode !== '2d';
    document.querySelectorAll('#view-selector .seg-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.value === state.viewMode);
    });
    setupDemoPreview();
  } else {
    // Mid-match: switch camera smoothly without resetting obstacles
    syncCanvasVisibility();
    // If toggling from 2D classic into 3D mid-match, convert walls cleanly? Keep spaceTheme untouched in-match,
    // OR ensure 3D renderer also draws walls if spaceTheme is false. Even better: always spawn celestials if switching to 3D!
    if (state.viewMode !== '2d' && state.activeCelestials.length === 0 && !state.spaceTheme) {
      state.spaceTheme = true;
      state.activeWalls = [];
      state.activeCelestials = createCelestialInstances(state.mapId);
      updateCelestials(state.activeCelestials, state.cosmosTime, 0);
      syncThemeCopy();
    }
  }
}

function togglePause() {
  if (state.phase === 'playing') {
    state.phase = 'paused';
    pauseOverlay.classList.remove('is-hidden');
    btnPause.textContent = '继续';
  } else if (state.phase === 'paused') {
    state.phase = 'playing';
    pauseOverlay.classList.add('is-hidden');
    btnPause.textContent = '暂停';
  }
}

function openMenu() {
  state.phase = 'menu';
  state.aiSpeed = 1;
  btnSpeed.textContent = '1.0x';
  pauseOverlay.classList.add('is-hidden');
  winnerOverlay.classList.add('is-hidden');
  countdownBanner.classList.add('is-hidden');
  startOverlay.classList.remove('is-hidden');
  btnSpeed.hidden = true;
  document.querySelectorAll('#view-selector .seg-btn').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.value === state.viewMode);
  });
  setupDemoPreview();
}

// ==================== HUD UPDATES ====================
function syncHudAll() {
  for (const t of state.tanks) {
    const slot = document.getElementById(`slot-${t.id}`);
    const nameEl = document.getElementById(`name-${t.id}`);
    const rankEl = document.getElementById(`rank-${t.id}`);
    const hpEl = document.getElementById(`hp-${t.id}`);
    const hpTextEl = document.getElementById(`hp-text-${t.id}`);

    nameEl.textContent = t.label;
    slot.classList.toggle('is-dead', !t.alive);
    rankEl.textContent = t.rank ? formatRank(t.rank) : '';
    const pct = t.alive ? Math.max(0, (t.hp / t.maxHp) * 100) : 0;
    hpEl.style.width = `${pct}%`;

    if (hpTextEl) {
      hpTextEl.textContent = t.alive ? `${t.hp}/${t.maxHp}` : '0';
      hpTextEl.classList.toggle('is-low', t.alive && t.hp <= Math.max(1, Math.floor(t.maxHp * 0.25)));
    }
  }
  syncBuffChipsHud();
}

function syncBuffChipsHud() {
  for (const t of state.tanks) {
    const el = document.getElementById(`buffs-${t.id}`);
    if (!el) continue;
    if (!t.alive || !t.buffs) {
      if (el.innerHTML !== '') el.innerHTML = '';
      continue;
    }
    const chips = [];
    for (const key of ['shield', 'twin', 'burst', 'overclock', 'nova']) {
      const rem = t.buffs[key];
      if (rem > 0) {
        const def = POWERUP_DEFS[key];
        chips.push(
          `<span class="buff-chip" style="--b-col:${def.color}">${def.icon}${Math.ceil(rem)}s</span>`
        );
      }
    }
    const html = chips.join('');
    if (el.dataset.lastHtml !== html) {
      el.innerHTML = html;
      el.dataset.lastHtml = html;
    }
  }
}

function showPickupToast(text) {
  pickupToastEl.textContent = text;
  pickupToastEl.classList.remove('is-hidden');
  pickupToastEl.style.animation = 'none';
  void pickupToastEl.offsetWidth;
  pickupToastEl.style.animation = '';
  state.pickupToastTimer = 2.8;
}

function formatRank(rank) {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const cs = Math.floor((seconds * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function updateTimerDisplay() {
  matchTimerEl.textContent = formatTime(state.matchTime);
}

function updateEscalationHud() {
  const esc = state.escalation;
  const visualTier = Math.min(esc.tier, 5);
  tierMeter.dataset.tier = String(visualTier);
  tierLvEl.textContent = `LV.${esc.tier}`;
  tierWeaponEl.textContent = esc.weaponName;
  tierSpdEl.textContent = `${esc.speedLabel.toFixed(2)}×`;
  tierBarFillEl.style.width = `${(esc.progress * 100).toFixed(1)}%`;
}

function triggerTierUp(esc) {
  sound.playTierUp?.(esc.tier);
  triggerShake(0.18, 5);

  const visualTier = Math.min(esc.tier, 5);
  tierBanner.dataset.tier = String(visualTier);
  tierBannerKicker.textContent = `⚡ OVERDRIVE LV.${esc.tier} · 速度 ${esc.speedLabel.toFixed(2)}×`;
  tierBannerTitle.textContent = esc.unlockText;
  tierBanner.classList.remove('is-hidden');
  tierBanner.style.animation = 'none';
  void tierBanner.offsetWidth;
  tierBanner.style.animation = '';
  state.tierBannerTimer = 2.8;

  // Overdrive pulse wave from every surviving mech
  for (const t of state.tanks) {
    if (!t.alive) continue;
    state.rings.push({
      x: t.x,
      y: t.y,
      radius: 14,
      maxRadius: 72,
      color: t.faction.bright,
      alpha: 0.9,
      lineWidth: 2.8,
    });
  }
}

function showWinnerModal(winner) {
  state.winner = winner;
  state.phase = 'ended';
  sound.playVictory();

  if (winner) {
    winnerPill.dataset.color = winner.faction.key;
    winnerNameEl.textContent = winner.label;
    winnerIcon.innerHTML = createUnitSvg(winner.faction.color, state.spaceTheme);
    const statParts = [
      `用时 ${formatTime(state.matchTime)}`,
      `最高 LV.${state.escalation.tier}`,
      `击坠 ${winner.kills}`,
      `开火 ${winner.shots}`,
    ];
    if (winner.ricochetKills > 0) {
      statParts.push(`弹射击杀 ${winner.ricochetKills}`);
    }
    winnerStatsEl.textContent = statParts.join('  ·  ');
  } else {
    winnerPill.dataset.color = 'blue';
    winnerNameEl.textContent = 'DRAW · 同归于尽';
    winnerIcon.innerHTML = createUnitSvg('#4ea8ff', state.spaceTheme);
    winnerStatsEl.textContent = `用时 ${formatTime(state.matchTime)} · 最高 LV.${state.escalation.tier}`;
  }

  winnerOverlay.classList.remove('is-hidden');
}

function createUnitSvg(color, isMech) {
  if (isMech) {
    return `
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
        <path d="M5 9L9 6H17L21 9V16L17 19H9L5 16V9Z" fill="${color}" opacity="0.9"/>
        <rect x="8.5" y="10" width="9" height="3" rx="1.5" fill="#ffffff"/>
        <path d="M8 6L6 2M18 6L20 2" stroke="#dceeff" stroke-width="1.8" stroke-linecap="round"/>
        <rect x="3" y="10" width="3" height="8" rx="1.2" fill="${color}"/>
        <rect x="20" y="10" width="3" height="8" rx="1.2" fill="${color}"/>
        <rect x="9" y="19" width="3" height="5" rx="1" fill="#8ca3ba"/>
        <rect x="14" y="19" width="3" height="5" rx="1" fill="#8ca3ba"/>
      </svg>
    `;
  }
  return `
    <svg width="26" height="20" viewBox="0 0 26 20" fill="none">
      <rect x="2" y="2" width="16" height="4" rx="1.5" fill="${color}" opacity="0.7"/>
      <rect x="2" y="14" width="16" height="4" rx="1.5" fill="${color}" opacity="0.7"/>
      <rect x="3" y="4.5" width="14" height="11" rx="3" fill="${color}"/>
      <rect x="13" y="8.2" width="11" height="3.6" rx="1.5" fill="#ffffff" opacity="0.95"/>
      <circle cx="10" cy="10" r="3.4" fill="#0d1620" stroke="#ffffff" stroke-width="1.3"/>
    </svg>
  `;
}

// ==================== BUTTON & KEYBOARD EVENTS ====================
btnStart.addEventListener('click', startMatch);
btnRematch.addEventListener('click', startMatch);
btnSettings.addEventListener('click', openMenu);
btnResume.addEventListener('click', togglePause);
btnPauseRestart.addEventListener('click', startMatch);
btnPauseMenu.addEventListener('click', openMenu);
btnView.addEventListener('click', cycleViewMode);
btnPause.addEventListener('click', togglePause);
btnQuickRestart.addEventListener('click', () => {
  if (state.phase !== 'menu') startMatch();
});
btnMenu.addEventListener('click', openMenu);

btnSound.addEventListener('click', () => {
  const next = !sound.enabled;
  sound.setEnabled(next);
  btnSound.textContent = next ? '音效: 开' : '音效: 关';
});

btnSpeed.addEventListener('click', () => {
  const speeds = [1, 1.5, 2];
  const idx = (speeds.indexOf(state.aiSpeed) + 1) % speeds.length;
  state.aiSpeed = speeds[idx];
  btnSpeed.textContent = `${state.aiSpeed.toFixed(1)}x`;
});

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
    e.preventDefault();
  }
  keys.add(code);

  if (code === 'KeyP' || code === 'Escape') {
    if (state.phase === 'playing' || state.phase === 'paused') {
      togglePause();
    }
  } else if (code === 'KeyV') {
    cycleViewMode();
  } else if (code === 'KeyR') {
    if (state.phase === 'playing' || state.phase === 'ended' || state.phase === 'paused') {
      startMatch();
    }
  } else if (code === 'Space' && state.phase === 'ended') {
    startMatch();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
  mouse.down = false;
});

function updateMouseFromEvent(e) {
  const targetCanvas = state.viewMode !== '2d' && renderer3d.supported ? canvas3d : canvas2d;
  const rect = targetCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  mouse.normX = clamp((e.clientX - rect.left) / rect.width, 0, 1);
  mouse.normY = clamp((e.clientY - rect.top) / rect.height, 0, 1);
  mouse.active = true;
  syncMouseWorldCoords();
}

function syncMouseWorldCoords() {
  if (!mouse.active) return;
  if (state.viewMode !== '2d' && renderer3d.supported) {
    const pt = renderer3d.screenToArena(mouse.normX, mouse.normY);
    mouse.x = pt.x;
    mouse.y = pt.y;
  } else {
    mouse.x = mouse.normX * ARENA_WIDTH;
    mouse.y = mouse.normY * ARENA_HEIGHT;
  }
}

for (const cv of [canvas3d, canvas2d]) {
  cv.addEventListener('pointermove', updateMouseFromEvent);
  cv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    sound.ensureContext();
    updateMouseFromEvent(e);
    mouse.down = true;
  });
}
window.addEventListener('pointerup', () => {
  mouse.down = false;
});

// ==================== PLAYER INPUT CONTROLLERS ====================
function getP1MouseControls(tank) {
  syncMouseWorldCoords();
  let mx = 0;
  let my = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  const len = Math.hypot(mx, my);
  if (len > 0) {
    mx /= len;
    my /= len;
  }

  let aimAngle = tank.turretAngle;
  if (mouse.active) {
    aimAngle = Math.atan2(mouse.y - tank.y, mouse.x - tank.x);
  } else if (len > 0) {
    aimAngle = Math.atan2(my, mx);
  }

  const fire = mouse.down || keys.has('Space');
  return { moveX: mx, moveY: my, aimAngle, fire };
}

function getKeyboardTankControls(tank, up, down, left, right, fireKeys) {
  let mx = 0;
  let my = 0;
  if (keys.has(up)) my -= 1;
  if (keys.has(down)) my += 1;
  if (keys.has(left)) mx -= 1;
  if (keys.has(right)) mx += 1;
  const len = Math.hypot(mx, my);
  if (len > 0) {
    mx /= len;
    my /= len;
  }

  let aimAngle = tank.turretAngle;
  if (len > 0) {
    aimAngle = Math.atan2(my, mx);
    for (const e of state.tanks) {
      if (!e.alive || e.id === tank.id) continue;
      const toE = Math.atan2(e.y - tank.y, e.x - tank.x);
      if (Math.abs(normalizeAngle(toE - aimAngle)) < 0.3) {
        aimAngle = toE;
        break;
      }
    }
  }

  const fire = fireKeys.some((k) => keys.has(k));
  return { moveX: mx, moveY: my, aimAngle, fire };
}

// ==================== COMBAT & PHYSICS ====================
function spawnProjectile(tank, angle, lateralOffset, opts = {}) {
  const esc = state.escalation;
  const muzzleDist = GAME_CONFIG.tankRadius + 12;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const perpX = -Math.sin(tank.turretAngle);
  const perpY = Math.cos(tank.turretAngle);

  const originX = tank.x + perpX * lateralOffset;
  const originY = tank.y + perpY * lateralOffset;
  let bx = originX + cos * muzzleDist;
  let by = originY + sin * muzzleDist;

  const wallCheck = raycastArena(
    originX,
    originY,
    cos,
    sin,
    muzzleDist + 2,
    state.activeWalls,
    GAME_CONFIG.bulletRadius,
    state.activeCelestials
  );
  if (wallCheck) {
    bx = originX + cos * Math.max(4, wallCheck.t - 2);
    by = originY + sin * Math.max(4, wallCheck.t - 2);
  }

  const speedMult = opts.speedMult || 1.0;
  const spd = esc.bulletSpeed * speedMult;

  state.bullets.push({
    ownerId: tank.id,
    faction: tank.faction,
    x: bx,
    y: by,
    vx: cos * spd,
    vy: sin * spd,
    bounces: 0,
    maxBounces: opts.maxBounces ?? esc.maxBounces,
    age: 0,
    maxLifetime: opts.maxLifetime ?? GAME_CONFIG.bulletLifetime,
    isCluster: Boolean(opts.isCluster),
    isMini: Boolean(opts.isMini),
    trail: [{ x: bx, y: by }, { x: bx, y: by }],
  });

  state.muzzleFlashes.push({
    x: bx,
    y: by,
    angle,
    color: opts.isCluster ? '#ffe066' : tank.faction.color,
    life: 0.085,
    maxLife: 0.085,
  });

  spawnSparks(bx, by, cos, sin, opts.isCluster ? '#ffe066' : tank.faction.color, 3, 120);
}

function fireVolley(tank) {
  const esc = state.escalation;
  const hasTwin = tank.buffs.twin > 0;
  const hasNova = tank.buffs.nova > 0;
  const activeOwned = state.bullets.filter((b) => b.ownerId === tank.id).length;
  const capBonus = (hasTwin ? 6 : 0) + (tank.buffs.burst > 0 ? 4 : 0);
  if (activeOwned >= esc.maxBulletsPerTank + capBonus) return;

  tank.volleys = (tank.volleys || 0) + 1;
  const baseAngle = tank.turretAngle;
  const tier = esc.tier;

  // Helper: emits single bolt OR dual parallel rows when Twin power-up is active!
  const emit = (angle, offset = 0, opts = {}) => {
    if (hasTwin) {
      spawnProjectile(tank, angle, offset - 8.5, opts);
      spawnProjectile(tank, angle, offset + 8.5, { ...opts, isCluster: false });
    } else {
      spawnProjectile(tank, angle, offset, opts);
    }
  };

  if (tier === 1) {
    // LV.1: Standard single (or Dual-Row parallel if Twin buff active!)
    emit(baseAngle, 0, { isCluster: hasNova, speedMult: hasNova ? 1.1 : 1.0 });
  } else if (tier === 2) {
    // LV.2 (20s): Twin parallel arm railguns (Quad-row when Twin buff stacked!)
    emit(baseAngle, -9, { isCluster: hasNova });
    emit(baseAngle, 9, { isCluster: false });
  } else if (tier === 3) {
    // LV.3 (40s): 3-way spread barrage
    emit(baseAngle - 0.16, -6);
    emit(baseAngle, 0, { isCluster: hasNova, speedMult: hasNova ? 1.12 : 1.0 });
    emit(baseAngle + 0.16, 6);
  } else if (tier === 4) {
    // LV.4 (60s): 3-way spread + Cluster Nova (every 3rd volley, or EVERY volley with Nova buff!)
    const launchCluster = hasNova || tank.volleys % 3 === 0;
    emit(baseAngle - 0.17, -6);
    emit(baseAngle, 0, {
      isCluster: launchCluster,
      speedMult: launchCluster ? 1.12 : 1.0,
    });
    emit(baseAngle + 0.17, 6);
  } else {
    // LV.5+ (80s+): 5-way Omega Overdrive fan + frequent Cluster Nova
    const launchCluster = hasNova || tank.volleys % 2 === 0;
    const angles = [-0.26, -0.13, 0, 0.13, 0.26];
    angles.forEach((off, idx) => {
      const isCenter = idx === 2;
      emit(baseAngle + off, off * 22, {
        isCluster: isCenter && launchCluster,
        speedMult: isCenter && launchCluster ? 1.15 : 1.0,
      });
    });
  }

  tank.shots += 1;
  tank.recoil = 1.0;
  sound.playShoot(tank.id + Math.min(tier - 1, 4) * 0.4);
}

function fireBullet(tank) {
  fireVolley(tank);
  // Double-Burst buff: schedule an immediate 2nd rapid follow-up shot 0.11s later!
  if (tank.buffs.burst > 0) {
    tank.pendingBurstTimer = 0.11;
  }
}

// ==================== 20S COSMIC SUPPLY DROP / POWER-UPS ====================
function findSafePickupSpot(existingPickups) {
  const marginX = 95;
  const marginY = 82;
  for (let attempt = 0; attempt < 48; attempt++) {
    const x = marginX + Math.random() * (ARENA_WIDTH - marginX * 2);
    const y = marginY + Math.random() * (ARENA_HEIGHT - marginY * 2);

    let blocked = false;
    for (const w of state.activeWalls) {
      if (x > w.x - 32 && x < w.x + w.w + 32 && y > w.y - 32 && y < w.y + w.h + 32) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    for (const c of state.activeCelestials) {
      if (Math.hypot(x - c.x, y - c.y) < c.radius + 46) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    for (const p of existingPickups) {
      if (Math.hypot(x - p.x, y - p.y) < 160) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    return { x, y };
  }
  return { x: ARENA_WIDTH * 0.5, y: ARENA_HEIGHT * 0.25 };
}

function spawnSupplyDropWave() {
  // Keep arena tidy (max 6 uncollected drops at once)
  while (state.pickups.length > 4) {
    state.pickups.shift();
  }

  // Pick 2 distinct random power-up types
  const pool = [...POWERUP_TYPES];
  const chosen = [];
  for (let i = 0; i < 2 && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }

  const names = [];
  for (const type of chosen) {
    const def = POWERUP_DEFS[type];
    const spot = findSafePickupSpot(state.pickups);
    state.pickups.push({
      uid: nextPickupUid++,
      type,
      def,
      x: spot.x,
      y: spot.y,
      ttl: 28,
      bobPhase: Math.random() * Math.PI * 2,
    });
    names.push(`${def.icon}${def.name}`);

    state.rings.push({
      x: spot.x,
      y: spot.y,
      radius: 6,
      maxRadius: 60,
      color: def.color,
      alpha: 0.9,
      lineWidth: 2.5,
    });
  }

  showPickupToast(`📦 空投补给降临：${names.join('  +  ')}`);
}

function applyPickup(tank, pickup) {
  const def = pickup.def;
  if (pickup.type === 'emp') {
    // Instant Cosmic EMP Pulse: destroy enemy bullets within 270px, push rivals back, +1 HP if damaged
    sound.playEmpPulse?.();
    const empRadius = 270;
    let cleared = 0;
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      if (b.ownerId === tank.id) continue;
      if (Math.hypot(b.x - tank.x, b.y - tank.y) <= empRadius) {
        spawnSparks(b.x, b.y, 0, 0, def.color, 4, 110);
        state.bullets.splice(i, 1);
        cleared++;
      }
    }
    for (const other of state.tanks) {
      if (!other.alive || other.id === tank.id) continue;
      const dx = other.x - tank.x;
      const dy = other.y - tank.y;
      const d = Math.hypot(dx, dy);
      if (d < empRadius && d > 1) {
        const push = ((empRadius - d) / empRadius) * 280;
        other.vx += (dx / d) * push;
        other.vy += (dy / d) * push;
      }
    }
    let healedAmt = 0;
    if (tank.hp < tank.maxHp) {
      const heal = tank.maxHp >= 10 ? 2 : 1;
      const before = tank.hp;
      tank.hp = Math.min(tank.maxHp, tank.hp + heal);
      healedAmt = tank.hp - before;
      syncHudAll();
    }
    state.rings.push({
      x: tank.x,
      y: tank.y,
      radius: 16,
      maxRadius: empRadius,
      color: def.color,
      alpha: 0.92,
      lineWidth: 4,
    });
    triggerShake(0.2, 6);
    showPickupToast(
      `🌀 ${tank.label} 释放【电磁清弹波】清除 ${cleared} 发弹幕${healedAmt > 0 ? ` · 血量+${healedAmt}` : ''}`
    );
  } else {
    sound.playPickup?.();
    // Refresh or stack duration cleanly (cap at 18s)
    tank.buffs[pickup.type] = Math.min(18, Math.max(tank.buffs[pickup.type], def.duration));
    state.rings.push({
      x: tank.x,
      y: tank.y,
      radius: 12,
      maxRadius: 56,
      color: def.color,
      alpha: 0.9,
      lineWidth: 2.8,
    });
    spawnSparks(tank.x, tank.y, 0, 0, def.color, 12, 160);
    showPickupToast(`${def.icon} ${tank.label} 获得【${def.name}】`);
  }
  syncBuffChipsHud();
}

function updatePickups(dt) {
  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const p = state.pickups[i];
    p.ttl -= dt;
    if (p.ttl <= 0) {
      state.pickups.splice(i, 1);
      continue;
    }

    // Gently push pickup out if an orbiting asteroid drifts right across it
    if (state.activeCelestials.length > 0) {
      resolveCircleObstacles(p, 16, state.activeWalls, state.activeCelestials);
    }

    // Check mech pickup collection
    const grabDist = GAME_CONFIG.tankRadius + 18;
    for (const tank of state.tanks) {
      if (!tank.alive) continue;
      if (Math.hypot(tank.x - p.x, tank.y - p.y) <= grabDist) {
        applyPickup(tank, p);
        state.pickups.splice(i, 1);
        break;
      }
    }
  }
}

function updatePickupLabelsDOM() {
  if (state.pickups.length === 0 || state.phase === 'menu') {
    if (pickupLabelsEl.childElementCount > 0) pickupLabelsEl.innerHTML = '';
    return;
  }

  const use3d = state.viewMode !== '2d' && renderer3d.supported;
  const activeIds = new Set();

  for (const p of state.pickups) {
    const id = `plab-${p.uid}`;
    activeIds.add(id);
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = 'pickup-tag';
      el.style.setProperty('--p-col', p.def.color);
      el.textContent = `${p.def.icon} ${p.def.short}`;
      pickupLabelsEl.appendChild(el);
    }

    if (use3d) {
      const proj = renderer3d.worldToScreen(p.x, p.y, 38);
      if (!proj.visible) {
        el.style.display = 'none';
      } else {
        el.style.display = '';
        el.style.left = `${(proj.x * 100).toFixed(2)}%`;
        el.style.top = `${(proj.y * 100).toFixed(2)}%`;
      }
    } else {
      el.style.display = '';
      el.style.left = `${((p.x / ARENA_WIDTH) * 100).toFixed(2)}%`;
      el.style.top = `${(((p.y - 16) / ARENA_HEIGHT) * 100).toFixed(2)}%`;
    }
  }

  for (const child of Array.from(pickupLabelsEl.children)) {
    if (!activeIds.has(child.id)) {
      child.remove();
    }
  }
}

function updateBullets(dt) {
  const walls = state.activeWalls;
  const celestials = state.activeCelestials;
  const radius = GAME_CONFIG.bulletRadius;

  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.age += dt;
    const maxLife = b.maxLifetime ?? GAME_CONFIG.bulletLifetime;
    if (b.age >= maxLife) {
      spawnSparks(b.x, b.y, 0, 0, b.faction.color, 5, 95);
      state.bullets.splice(i, 1);
      continue;
    }

    let remainingTime = dt;
    let alive = true;
    let safety = 0;

    while (remainingTime > 1e-5 && alive && safety < 5) {
      safety++;
      const speed = Math.hypot(b.vx, b.vy);
      const stepDist = speed * remainingTime;
      const dx = b.vx / speed;
      const dy = b.vy / speed;

      const hit = raycastArena(b.x, b.y, dx, dy, stepDist, walls, radius, celestials);
      if (hit) {
        const hitX = hit.x + hit.nx * 0.6;
        const hitY = hit.y + hit.ny * 0.6;

        b.trail[b.trail.length - 1] = { x: hit.x, y: hit.y };
        b.trail.push({ x: hitX, y: hitY });

        b.x = hitX;
        b.y = hitY;

        if (hit.body) {
          hit.body.hitFlash = 1.0;
        }

        const usedTime = hit.t / speed;
        remainingTime = Math.max(0, remainingTime - usedTime);

        b.bounces += 1;
        const maxB = b.maxBounces ?? state.escalation.maxBounces;
        if (b.bounces > maxB) {
          spawnSparks(hit.x, hit.y, hit.nx, hit.ny, b.faction.color, 6, 120);
          alive = false;
          break;
        }

        const dot = b.vx * hit.nx + b.vy * hit.ny;
        b.vx -= 2 * dot * hit.nx;
        b.vy -= 2 * dot * hit.ny;

        // Supercharged Cluster Nova splits into 3 mini-ricochet plasma shards on 1st bounce!
        if (b.isCluster) {
          b.isCluster = false;
          const reflAngle = Math.atan2(b.vy, b.vx);
          const childSpeed = speed * 0.96;
          for (const offset of [-0.36, 0.36]) {
            const ca = reflAngle + offset;
            state.bullets.push({
              ownerId: b.ownerId,
              faction: b.faction,
              x: hitX,
              y: hitY,
              vx: Math.cos(ca) * childSpeed,
              vy: Math.sin(ca) * childSpeed,
              bounces: 1,
              maxBounces: Math.max(2, maxB - 2),
              age: 0,
              maxLifetime: 3.4,
              isCluster: false,
              isMini: true,
              trail: [{ x: hit.x, y: hit.y }, { x: hitX, y: hitY }],
            });
          }
          spawnSparks(hit.x, hit.y, hit.nx, hit.ny, '#ffe066', 12, 185);
          state.rings.push({
            x: hit.x,
            y: hit.y,
            radius: 4,
            maxRadius: 36,
            color: '#ffe066',
            alpha: 0.9,
            lineWidth: 2.4,
          });
          sound.playClusterSplit?.();
        } else {
          spawnSparks(hit.x, hit.y, hit.nx, hit.ny, b.faction.color, 6, 135);
          state.rings.push({
            x: hit.x,
            y: hit.y,
            radius: 3,
            maxRadius: 20,
            color: b.faction.bright,
            alpha: 0.78,
            lineWidth: 1.6,
          });
          sound.playBounce(b.bounces);
        }
      } else {
        b.x += b.vx * remainingTime;
        b.y += b.vy * remainingTime;
        b.trail[b.trail.length - 1] = { x: b.x, y: b.y };
        remainingTime = 0;
      }
    }

    if (!alive) {
      state.bullets.splice(i, 1);
      continue;
    }

    trimPolylineTrail(b.trail, GAME_CONFIG.bulletTrailLength);

    const hitDist = GAME_CONFIG.tankRadius * 0.86 + radius;
    for (const tank of state.tanks) {
      if (!tank.alive) continue;
      if (tank.id === b.ownerId) {
        if (!state.selfHit) continue;
        if (b.bounces === 0 && b.age < 0.22) continue;
      }

      const d = Math.hypot(tank.x - b.x, tank.y - b.y);
      if (d <= hitDist) {
        handleTankHit(tank, b);
        state.bullets.splice(i, 1);
        break;
      }
    }
  }
}

function trimPolylineTrail(points, maxLen) {
  let total = 0;
  for (let i = points.length - 1; i > 0; i--) {
    const segLen = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (total + segLen > maxLen) {
      const keep = maxLen - total;
      const ratio = segLen > 1e-5 ? keep / segLen : 0;
      points[i - 1] = {
        x: points[i].x + (points[i - 1].x - points[i].x) * ratio,
        y: points[i].y + (points[i - 1].y - points[i].y) * ratio,
      };
      if (i - 1 > 0) {
        points.splice(0, i - 1);
      }
      return;
    }
    total += segLen;
  }
}

function handleTankHit(victim, bullet) {
  // 10s Protective Energy Shield absorbs incoming damage completely!
  if (victim.buffs && victim.buffs.shield > 0) {
    sound.playShieldBlock?.();
    spawnSparks(bullet.x, bullet.y, 0, 0, '#38e8ff', 14, 210);
    state.rings.push({
      x: victim.x,
      y: victim.y,
      radius: 18,
      maxRadius: 48,
      color: '#38e8ff',
      alpha: 0.92,
      lineWidth: 2.8,
    });
    triggerShake(0.08, 2.5);
    return;
  }

  // Brief post-hit invulnerability prevents multi-shot bursts from one-shotting
  if (victim.invulnTimer > 0) {
    spawnSparks(bullet.x, bullet.y, 0, 0, victim.faction.bright, 6, 130);
    return;
  }

  victim.hp -= 1;
  victim.hitFlash = 0.24;
  victim.invulnTimer = 0.35;

  // Crisp impact knockback feedback
  const bSpd = Math.hypot(bullet.vx, bullet.vy) || 1;
  victim.vx += (bullet.vx / bSpd) * 95;
  victim.vy += (bullet.vy / bSpd) * 95;

  if (victim.hp > 0) {
    sound.playHit();
    spawnSparks(bullet.x, bullet.y, 0, 0, victim.faction.color, 16, 200);
    state.rings.push({
      x: victim.x,
      y: victim.y,
      radius: 14,
      maxRadius: 48,
      color: victim.faction.bright,
      alpha: 0.92,
      lineWidth: 2.6,
    });
    triggerShake(0.12, 4.2);
    syncHudAll();
    return;
  }

  victim.alive = false;
  const aliveCount = state.tanks.filter((t) => t.alive).length;
  victim.rank = aliveCount + 1;
  state.eliminationOrder.push(victim.id);

  const attacker = state.tanks[bullet.ownerId];
  if (attacker && attacker.id !== victim.id) {
    attacker.kills += 1;
    if (bullet.bounces > 0) attacker.ricochetKills += 1;
  }

  sound.playExplosion();
  spawnExplosion(victim.x, victim.y, victim.faction);
  triggerShake(0.3, 10);
  syncHudAll();

  if (aliveCount <= 1) {
    const survivor = state.tanks.find((t) => t.alive) || null;
    if (survivor) survivor.rank = 1;
    state.phase = 'ending';
    state.endDelay = 0.65;
    state.pendingWinner = survivor;
  }
}

function triggerShake(duration, intensity) {
  state.shakeTime = Math.max(state.shakeTime, duration);
  state.shakeIntensity = Math.max(state.shakeIntensity, intensity);
}

// ==================== PARTICLES & FX ====================
function spawnSparks(x, y, nx, ny, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const baseAngle = (nx !== 0 || ny !== 0)
      ? Math.atan2(ny, nx) + (Math.random() - 0.5) * 1.6
      : Math.random() * Math.PI * 2;
    const spd = speed * (0.45 + Math.random() * 0.75);
    const life = 0.16 + Math.random() * 0.24;
    state.particles.push({
      x,
      y,
      vx: Math.cos(baseAngle) * spd,
      vy: Math.sin(baseAngle) * spd,
      size: 1.6 + Math.random() * 2.4,
      color,
      life,
      maxLife: life,
      drag: 0.92,
    });
  }
}

function spawnExplosion(x, y, faction) {
  state.rings.push({
    x,
    y,
    radius: 8,
    maxRadius: 96,
    color: faction.color,
    alpha: 0.95,
    lineWidth: 3.5,
  });
  state.rings.push({
    x,
    y,
    radius: 4,
    maxRadius: 58,
    color: '#ffffff',
    alpha: 0.9,
    lineWidth: 2,
  });

  for (let i = 0; i < 42; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 75 + Math.random() * 310;
    const life = 0.36 + Math.random() * 0.55;
    const isCore = i < 12;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      size: isCore ? 3.2 + Math.random() * 3.5 : 1.9 + Math.random() * 2.8,
      color: isCore ? faction.core : i % 3 === 0 ? faction.bright : faction.color,
      life,
      maxLife: life,
      drag: 0.94,
    });
  }
}

function updateEffects(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const decay = Math.pow(p.drag, dt * 60);
    p.vx *= decay;
    p.vy *= decay;
  }

  for (let i = state.rings.length - 1; i >= 0; i--) {
    const r = state.rings[i];
    r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 9);
    r.alpha -= dt * 2.2;
    if (r.alpha <= 0.02) {
      state.rings.splice(i, 1);
    }
  }

  for (let i = state.muzzleFlashes.length - 1; i >= 0; i--) {
    state.muzzleFlashes[i].life -= dt;
    if (state.muzzleFlashes[i].life <= 0) {
      state.muzzleFlashes.splice(i, 1);
    }
  }

  if (state.shakeTime > 0) {
    state.shakeTime = Math.max(0, state.shakeTime - dt);
  }
}

// ==================== SIMULATION STEP ====================
function updateTanks(dt) {
  for (const tank of state.tanks) {
    if (!tank.alive) continue;

    tank.fireCooldown = Math.max(0, tank.fireCooldown - dt);
    tank.aiFireGate = Math.max(0, tank.aiFireGate - dt);
    tank.recoil = Math.max(0, tank.recoil - dt * 5.5);
    tank.hitFlash = Math.max(0, tank.hitFlash - dt);
    tank.invulnTimer = Math.max(0, tank.invulnTimer - dt);

    // Tick down active power-up buff timers
    for (const key of ['shield', 'twin', 'burst', 'overclock', 'nova']) {
      if (tank.buffs[key] > 0) {
        tank.buffs[key] = Math.max(0, tank.buffs[key] - dt);
      }
    }

    // Trigger rapid 2nd follow-up shot for Double-Burst power-up!
    if (tank.pendingBurstTimer > 0) {
      tank.pendingBurstTimer -= dt;
      if (tank.pendingBurstTimer <= 0) {
        tank.pendingBurstTimer = 0;
        fireVolley(tank);
      }
    }

    let ctrl;
    if (tank.controller === 'p1') {
      ctrl = getP1MouseControls(tank);
    } else if (tank.controller === 'p1-kb') {
      ctrl = getKeyboardTankControls(tank, 'KeyW', 'KeyS', 'KeyA', 'KeyD', ['Space', 'KeyF']);
    } else if (tank.controller === 'p2-kb') {
      ctrl = getKeyboardTankControls(tank, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ['Enter', 'KeyM', 'Slash']);
    } else {
      ctrl = computeAIControls(tank, state, dt, state.difficulty);
    }

    const esc = state.escalation;
    const speedBoost = tank.buffs.overclock > 0 ? 1.4 : 1.0;
    const targetVx = ctrl.moveX * esc.tankSpeed * speedBoost;
    const targetVy = ctrl.moveY * esc.tankSpeed * speedBoost;
    const accel = Math.min(1, dt * 14);
    tank.vx += (targetVx - tank.vx) * accel;
    tank.vy += (targetVy - tank.vy) * accel;

    tank.x += tank.vx * dt;
    tank.y += tank.vy * dt;

    resolveCircleObstacles(tank, GAME_CONFIG.tankRadius, state.activeWalls, state.activeCelestials);

    const speed = Math.hypot(tank.vx, tank.vy);
    if (speed > 14) {
      const moveAngle = Math.atan2(tank.vy, tank.vx);
      tank.hullAngle = moveTowardsAngle(tank.hullAngle, moveAngle, GAME_CONFIG.hullTurnRate * dt);
      tank.trackOffset = (tank.trackOffset + speed * dt * 0.25) % 100;
    }

    const turnRate = tank.controller === 'p1' ? 28 : GAME_CONFIG.turretTurnRate * (1 + esc.step * 0.08);
    tank.turretAngle = moveTowardsAngle(tank.turretAngle, ctrl.aimAngle, turnRate * dt);

    if (ctrl.fire && tank.fireCooldown <= 0) {
      fireBullet(tank);
      const scale = (ctrl.fireCooldownScale || 1) * (tank.buffs.overclock > 0 ? 0.68 : 1.0);
      tank.fireCooldown = esc.fireCooldown * scale;
    }
  }

  const minSep = GAME_CONFIG.tankRadius * 2 + 2;
  for (let i = 0; i < state.tanks.length; i++) {
    const a = state.tanks[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < state.tanks.length; j++) {
      const b = state.tanks[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d < minSep && d > 0.01) {
        const push = (minSep - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        resolveCircleObstacles(a, GAME_CONFIG.tankRadius, state.activeWalls, state.activeCelestials);
        resolveCircleObstacles(b, GAME_CONFIG.tankRadius, state.activeWalls, state.activeCelestials);
      }
    }
  }
}

function step(rawDt) {
  const dt = Math.min(rawDt, 0.04);

  if (state.phase === 'menu') {
    // Keep cosmic asteroids & planets gently orbiting in background preview
    state.cosmosTime += dt * 0.55;
    if (state.activeCelestials.length > 0) {
      updateCelestials(state.activeCelestials, state.cosmosTime, dt * 0.55);
    }
    updateEffects(dt);
    return;
  }

  if (state.phase === 'countdown') {
    state.countdown -= dt;
    state.cosmosTime += dt;
    if (state.activeCelestials.length > 0) {
      updateCelestials(state.activeCelestials, state.cosmosTime, dt);
    }
    updateEffects(dt);

    const num = Math.ceil(state.countdown * 1.85);
    if (num !== state.lastCountNum && num >= 1 && num <= 3) {
      state.lastCountNum = num;
      countdownBanner.textContent = String(num);
      countdownBanner.classList.remove('is-hidden');
      countdownBanner.style.animation = 'none';
      void countdownBanner.offsetWidth;
      countdownBanner.style.animation = '';
      sound.playCountdown(false);
    }

    if (state.countdown <= 0) {
      countdownBanner.classList.add('is-hidden');
      sound.playCountdown(true);
      state.phase = 'playing';
    }
    return;
  }

  if (state.phase === 'playing') {
    const speedMult = state.mode === 'ai' ? state.aiSpeed : 1;
    const simDt = dt * speedMult;
    const prevTier = state.escalation.tier;
    state.matchTime += simDt;
    state.escalation = computeEscalation(state.matchTime);
    if (state.escalation.tier > prevTier) {
      triggerTierUp(state.escalation);
    }
    // Every 20 seconds: spawn 2 random distinct power-up items!
    const supplyWave = Math.floor(state.matchTime / GAME_CONFIG.escalationInterval);
    if (supplyWave > state.lastSupplyWave) {
      state.lastSupplyWave = supplyWave;
      spawnSupplyDropWave();
    }

    if (state.tierBannerTimer > 0) {
      state.tierBannerTimer -= dt;
      if (state.tierBannerTimer <= 0) {
        tierBanner.classList.add('is-hidden');
      }
    }
    if (state.pickupToastTimer > 0) {
      state.pickupToastTimer -= dt;
      if (state.pickupToastTimer <= 0) {
        pickupToastEl.classList.add('is-hidden');
      }
    }
    updateTimerDisplay();
    updateEscalationHud();
    syncBuffChipsHud();

    const subSteps = speedMult > 1.2 || state.escalation.tier >= 3 ? 2 : 1;
    const subDt = simDt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      const cosmosStep = subDt * state.escalation.cosmosSpeed;
      state.cosmosTime += cosmosStep;
      if (state.activeCelestials.length > 0) {
        updateCelestials(state.activeCelestials, state.cosmosTime, cosmosStep);
      }
      updateTanks(subDt);
      updatePickups(subDt);
      updateBullets(subDt);
      updateEffects(subDt);
      if (state.phase !== 'playing') break;
    }
    return;
  }

  if (state.phase === 'ending') {
    const slowDt = dt * 0.35;
    state.cosmosTime += slowDt;
    if (state.activeCelestials.length > 0) {
      updateCelestials(state.activeCelestials, state.cosmosTime, slowDt);
    }
    updateBullets(slowDt);
    updateEffects(dt);
    state.endDelay -= dt;
    if (state.endDelay <= 0) {
      showWinnerModal(state.pendingWinner);
    }
    return;
  }

  if (state.phase === 'ended') {
    state.cosmosTime += dt * 0.3;
    if (state.activeCelestials.length > 0) {
      updateCelestials(state.activeCelestials, state.cosmosTime, dt * 0.3);
    }
    updateEffects(dt);
  }
}

// ==================== 2D CANVAS RENDERER ====================
function render2D() {
  const ctx = ctx2d;
  ctx.save();

  if (state.shakeTime > 0) {
    const mag = state.shakeIntensity * (state.shakeTime / 0.28);
    ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
  }

  drawArenaBackground2D(ctx);
  drawWallsAndCelestials2D(ctx);
  drawPickups2D(ctx);
  drawAimPreview2D(ctx);
  drawRings2D(ctx);
  drawBulletTrails2D(ctx);
  drawMuzzleFlashes2D(ctx);
  drawUnits2D(ctx);
  drawParticles2D(ctx);

  ctx.restore();
}

function drawPickups2D(ctx) {
  const t = performance.now() / 1000;
  for (const p of state.pickups) {
    if (p.ttl < 3 && Math.floor(t * 10) % 2 === 0) continue;
    const pulse = 1 + Math.sin(t * 5 + p.bobPhase) * 0.14;
    ctx.save();
    ctx.translate(p.x, p.y);

    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 24 * pulse);
    glow.addColorStop(0, p.def.color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 24 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = p.def.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14 * pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#0c1522';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.def.color;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawArenaBackground2D(ctx) {
  ctx.fillStyle = state.spaceTheme ? '#070c17' : '#0d1620';
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  const rad = ctx.createRadialGradient(
    ARENA_WIDTH * 0.5,
    ARENA_HEIGHT * 0.5,
    80,
    ARENA_WIDTH * 0.5,
    ARENA_HEIGHT * 0.5,
    ARENA_WIDTH * 0.62
  );
  rad.addColorStop(0, state.spaceTheme ? 'rgba(36, 56, 110, 0.28)' : 'rgba(34, 58, 82, 0.24)');
  rad.addColorStop(1, 'rgba(4, 7, 14, 0.44)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  ctx.strokeStyle = 'rgba(130, 170, 210, 0.068)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = GRID_SIZE; x < ARENA_WIDTH; x += GRID_SIZE) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, ARENA_HEIGHT);
  }
  for (let y = GRID_SIZE; y < ARENA_HEIGHT; y += GRID_SIZE) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(ARENA_WIDTH, y + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(160, 196, 230, 0.24)';
  ctx.lineWidth = 2;
  const c = 16;
  ctx.beginPath();
  ctx.moveTo(4, c); ctx.lineTo(4, 4); ctx.lineTo(c, 4);
  ctx.moveTo(ARENA_WIDTH - c, 4); ctx.lineTo(ARENA_WIDTH - 4, 4); ctx.lineTo(ARENA_WIDTH - 4, c);
  ctx.moveTo(4, ARENA_HEIGHT - c); ctx.lineTo(4, ARENA_HEIGHT - 4); ctx.lineTo(c, ARENA_HEIGHT - 4);
  ctx.moveTo(ARENA_WIDTH - c, ARENA_HEIGHT - 4); ctx.lineTo(ARENA_WIDTH - 4, ARENA_HEIGHT - 4); ctx.lineTo(ARENA_WIDTH - 4, ARENA_HEIGHT - c);
  ctx.stroke();
}

function drawWallsAndCelestials2D(ctx) {
  // Static classic walls
  for (const w of state.activeWalls) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(w.x + 5, w.y + 7, w.w, w.h);

    const grad = ctx.createLinearGradient(w.x, w.y, w.x, w.y + w.h);
    grad.addColorStop(0, '#53606e');
    grad.addColorStop(0.5, '#414d5a');
    grad.addColorStop(1, '#303a45');
    ctx.fillStyle = grad;
    ctx.fillRect(w.x, w.y, w.w, w.h);

    ctx.fillStyle = 'rgba(215, 232, 248, 0.22)';
    ctx.fillRect(w.x, w.y, w.w, 2.5);
    ctx.fillRect(w.x, w.y, 2, w.h);

    ctx.fillStyle = 'rgba(10, 15, 22, 0.65)';
    ctx.fillRect(w.x, w.y + w.h - 3, w.w, 3);
    ctx.fillRect(w.x + w.w - 2.5, w.y, 2.5, w.h);

    ctx.strokeStyle = 'rgba(160, 188, 214, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
  }

  // Dynamic celestials if viewing Cosmic mode in 2D top-down
  for (const c of state.activeCelestials) {
    if (c.orbitRx > 1 || c.orbitRy > 1) {
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = `rgba(${Math.round(c.accent[0] * 255)}, ${Math.round(c.accent[1] * 255)}, ${Math.round(c.accent[2] * 255)}, 0.16)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(c.cx, c.cy, c.orbitRx, c.orbitRy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const col = `rgb(${Math.round(c.color[0] * 255)}, ${Math.round(c.color[1] * 255)}, ${Math.round(c.color[2] * 255)})`;
    const acc = `rgb(${Math.round(c.accent[0] * 255)}, ${Math.round(c.accent[1] * 255)}, ${Math.round(c.accent[2] * 255)})`;

    ctx.save();
    ctx.translate(c.x, c.y);

    const grad = ctx.createRadialGradient(-c.radius * 0.3, -c.radius * 0.3, c.radius * 0.15, 0, 0, c.radius);
    grad.addColorStop(0, acc);
    grad.addColorStop(0.55, col);
    grad.addColorStop(1, '#151d28');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
    ctx.fill();

    if (c.kind === 'ringed-planet') {
      ctx.strokeStyle = acc;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(0, 0, c.ringOuter * 0.88, c.ringInner * 0.48, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawAimPreview2D(ctx) {
  if (state.phase !== 'playing' && state.phase !== 'countdown') return;
  const p1 = state.tanks.find((t) => t.alive && t.controller === 'p1');
  if (!p1) return;

  const dx = Math.cos(p1.turretAngle);
  const dy = Math.sin(p1.turretAngle);
  const startX = p1.x + dx * (GAME_CONFIG.tankRadius + 10);
  const startY = p1.y + dy * (GAME_CONFIG.tankRadius + 10);

  const hit1 = raycastArena(startX, startY, dx, dy, 340, state.activeWalls, GAME_CONFIG.bulletRadius, state.activeCelestials);
  const endX = hit1 ? hit1.x : startX + dx * 340;
  const endY = hit1 ? hit1.y : startY + dy * 340;

  ctx.save();
  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = 'rgba(255, 110, 110, 0.32)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);

  if (hit1) {
    const dot = dx * hit1.nx + dy * hit1.ny;
    const rdx = dx - 2 * dot * hit1.nx;
    const rdy = dy - 2 * dot * hit1.ny;
    const hit2 = raycastArena(
      hit1.x + hit1.nx * 1.5,
      hit1.y + hit1.ny * 1.5,
      rdx,
      rdy,
      110,
      state.activeWalls,
      GAME_CONFIG.bulletRadius,
      state.activeCelestials
    );
    const bEndX = hit2 ? hit2.x : hit1.x + rdx * 110;
    const bEndY = hit2 ? hit2.y : hit1.y + rdy * 110;
    ctx.lineTo(bEndX, bEndY);
  }
  ctx.stroke();
  ctx.restore();
}

function drawBulletTrails2D(ctx) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const b of state.bullets) {
    const pts = b.trail;
    if (pts.length >= 2) {
      let totalLen = 0;
      const segLens = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
        segLens.push(l);
        totalLen += l;
      }

      if (totalLen > 0.5) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.strokeStyle = b.faction.glow;
        ctx.lineWidth = 6.5;
        ctx.globalAlpha = 0.28;
        ctx.stroke();

        let acc = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i];
          const p1 = pts[i + 1];
          const segL = segLens[i];
          if (segL < 0.2) continue;

          const steps = Math.max(1, Math.ceil(segL / 22));
          for (let s = 0; s < steps; s++) {
            const t0 = s / steps;
            const t1 = (s + 1) / steps;
            const frac = (acc + segL * ((t0 + t1) * 0.5)) / totalLen;
            ctx.beginPath();
            ctx.moveTo(p0.x + (p1.x - p0.x) * t0, p0.y + (p1.y - p0.y) * t0);
            ctx.lineTo(p0.x + (p1.x - p0.x) * t1, p0.y + (p1.y - p0.y) * t1);
            ctx.strokeStyle = frac > 0.72 ? b.faction.bright : b.faction.color;
            ctx.lineWidth = 0.9 + frac * 2.5;
            ctx.globalAlpha = Math.pow(frac, 1.35) * 0.92;
            ctx.stroke();
          }
          acc += segL;
        }
      }
    }

    ctx.globalAlpha = 1;
    const orbR = b.isCluster ? 18 : b.isMini ? 10 : 13;
    const halo = ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, orbR);
    halo.addColorStop(0, '#ffffff');
    halo.addColorStop(0.32, b.isCluster ? '#ffe066' : b.faction.bright);
    halo.addColorStop(0.65, b.faction.glow);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(b.x, b.y, orbR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.isCluster ? 4.8 : b.isMini ? 2.4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawUnits2D(ctx) {
  for (const tank of state.tanks) {
    if (!tank.alive) continue;

    ctx.save();
    ctx.translate(tank.x, tank.y);

    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
    aura.addColorStop(0, tank.faction.glow);
    aura.addColorStop(0.55, tank.faction.glow.replace('0.55', '0.18'));
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();

    if (tank.controller !== 'ai') {
      ctx.strokeStyle = tank.faction.bright;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (tank.maxHp > 1) {
      const arcSpan = (Math.PI * 2) / tank.maxHp;
      for (let h = 0; h < tank.maxHp; h++) {
        const a0 = -Math.PI / 2 + h * arcSpan + 0.16;
        const a1 = -Math.PI / 2 + (h + 1) * arcSpan - 0.16;
        ctx.strokeStyle = h < tank.hp ? tank.faction.color : 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 24.5, a0, a1);
        ctx.stroke();
      }
    }

    if (tank.buffs && tank.buffs.shield > 0) {
      const blink = tank.buffs.shield >= 2 || Math.floor(performance.now() / 90) % 2 === 0;
      if (blink) {
        ctx.fillStyle = 'rgba(56, 232, 255, 0.16)';
        ctx.strokeStyle = '#38e8ff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 27, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.save();
    ctx.rotate(tank.hullAngle);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    roundRect(ctx, -15, -12, 30, 26, 5);
    ctx.fill();

    ctx.fillStyle = '#1b2633';
    roundRect(ctx, -14, -13, 28, 5, 2);
    ctx.fill();
    roundRect(ctx, -14, 8, 28, 5, 2);
    ctx.fill();

    ctx.fillStyle = tank.hitFlash > 0 ? '#ffffff' : tank.faction.color;
    roundRect(ctx, -12.5, -9.5, 25, 19, 4.5);
    ctx.fill();

    ctx.fillStyle = 'rgba(8, 16, 26, 0.36)';
    roundRect(ctx, -9.5, -6.5, 19, 13, 3);
    ctx.fill();

    ctx.strokeStyle = tank.faction.core;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.2;
    roundRect(ctx, -12.5, -9.5, 25, 19, 4.5);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();

    ctx.save();
    ctx.rotate(tank.turretAngle);
    const recoilShift = tank.recoil * 3.5;

    ctx.fillStyle = '#e7f1fb';
    roundRect(ctx, 2 - recoilShift, -2.5, 17.5, 5, 2);
    ctx.fill();

    ctx.fillStyle = tank.faction.color;
    roundRect(ctx, 13 - recoilShift, -3, 6.5, 6, 1.5);
    ctx.fill();

    ctx.fillStyle = '#14202d';
    ctx.strokeStyle = tank.faction.bright;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-1, 0, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = tank.faction.core;
    ctx.beginPath();
    ctx.arc(-1, 0, 2.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }
}

function drawMuzzleFlashes2D(ctx) {
  for (const f of state.muzzleFlashes) {
    const ratio = f.life / f.maxLife;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    ctx.globalAlpha = ratio;
    const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, 16 * ratio + 4);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, f.color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(2, 0, 16 * ratio + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawRings2D(ctx) {
  for (const r of state.rings) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, r.alpha);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.lineWidth;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawParticles2D(ctx) {
  ctx.save();
  for (const p of state.particles) {
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

// ==================== MAIN LOOP ====================
let lastTimestamp = performance.now();
function loop(now) {
  const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
  lastTimestamp = now;

  step(dt);

  if (state.viewMode !== '2d' && renderer3d.supported) {
    renderer3d.render(state, dt);
  } else {
    render2D();
  }
  updatePickupLabelsDOM();

  requestAnimationFrame(loop);
}

// Initialize & launch
setupDemoPreview();
updateControlsHint();
requestAnimationFrame(loop);
