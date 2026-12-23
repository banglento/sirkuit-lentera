// Sirkuit Lentera — boot and race direction. Owns the game state, the fixed
// -step race simulation (inputs, collisions, laps, positions, items), the
// follow camera, sound/particle reactions to race events, the title →
// countdown → race → podium flow, deterministic ?shot= scenes for
// screenshots and the ?autotest=1 full-race simulation check.

import { makeRng, clamp, formatTime } from './rng.js';
import { buildTrack, pointAt, WORLD } from './track.js';
import { RACERS, createKarts, placeOnGrid, stepKart, aiInput, updateSkillFactor, KART_RADIUS } from './kart.js';
import { stepItems, useItem, aiMaybeUseItem, hitKart } from './items.js';
import { prerenderTrack, createParticles, drawWorld } from './render.js';
import { drawHUD, drawCountdown, drawTitle, drawPause, drawPodium } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const VIEW = { w: 1280, h: 720 };
const TOTAL_LAPS = 3;
const STEP = 1 / 60;

const params = new URLSearchParams(location.search);
const seed = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
const shot = params.get('shot');
const autotest = params.get('autotest') === '1';

const canvas = document.getElementById('game');
canvas.width = VIEW.w;
canvas.height = VIEW.h;
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();

const track = buildTrack(seed);
const game = {
  track,
  seed,
  rng: makeRng(seed ^ 0x1234abcd),
  karts: [],
  player: null,
  playerColorIdx: 0,
  state: 'title',
  paused: false,
  time: 0,
  raceTime: 0,
  countdownT: 0,
  standings: [],
  projectiles: [],
  slicks: [],
  events: [],
  particles: createParticles(),
  cam: { x: 1300, y: 1000, zoom: 0.62 },
  view: VIEW,
  message: '',
  messageT: 0,
  muted: false,
  shotBanner: false,
  finishCelebrationT: 0,
  staticCanvas: prerenderTrack(track, seed),
  skidCanvas: null,
  skidCtx: null,
};

function resetSkids() {
  game.skidCanvas = document.createElement('canvas');
  game.skidCanvas.width = WORLD.w;
  game.skidCanvas.height = WORLD.h;
  game.skidCtx = game.skidCanvas.getContext('2d');
  game.skidCtx.translate(-WORLD.x, -WORLD.y);
  game.skidCtx.fillStyle = 'rgba(18,18,24,0.42)';
}

function newRace() {
  game.rng = makeRng(seed ^ 0x1234abcd);
  game.karts = createKarts(track, game.playerColorIdx);
  game.player = game.karts[0];
  const aiOrder = game.rng.shuffle(game.karts.slice(1));
  const grid = [...aiOrder.slice(0, 2), game.player, ...aiOrder.slice(2)];
  placeOnGrid(track, game.karts, grid);
  for (const kart of game.karts) {
    kart.prevS = kart.s = ((kart.progress % track.length) + track.length) % track.length;
    kart.lapStart = 0;
    kart.bestLap = Infinity;
  }
  for (const row of track.itemRows) for (const box of row) { box.active = true; box.respawnT = 0; }
  game.projectiles = [];
  game.slicks = [];
  game.events = [];
  game.particles = createParticles();
  game.raceTime = 0;
  game.message = '';
  game.messageT = 0;
  game.finishCelebrationT = 0;
  resetSkids();
  updateStandings();
  snapCameraToPlayer(0.8);
}

function snapCameraToPlayer(zoom) {
  const p = pointAt(track, 60, 0);
  game.cam.x = (game.player.x + p.cx) / 2;
  game.cam.y = (game.player.y + p.cy) / 2 - 30;
  game.cam.zoom = zoom;
}

function showMessage(str, dur = 2.1) {
  game.message = str;
  game.messageT = dur;
}

function updateStandings() {
  game.standings = game.karts.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  game.standings.forEach((kart, i) => { kart.position = i + 1; });
}

const kartEvents = {
  onWall(kart) {
    game.particles.burst(kart.x, kart.y, { count: 8, color: ['#ffd23e', '#ffb84d', '#ffffff'], speed: 190, life: 0.4, size: 4 });
    if (kart.isPlayer) audio.sfx('wall');
  },
  onDriftTier(kart, tier) {
    if (kart.isPlayer) audio.sfx('driftTier');
    game.particles.burst(kart.x, kart.y, {
      count: 10, color: tier === 2 ? ['#6bd5ff', '#ffffff'] : ['#ffb84d', '#ffffff'],
      speed: 130, life: 0.45, size: 4.5,
    });
  },
};

function stepRace(dt) {
  game.raceTime += dt;
  const player = game.player;
  for (const kart of game.karts) {
    updateSkillFactor(kart, player);
    let kartInput;
    if (kart.isPlayer && !game.playerAI) kartInput = input.drive();
    else kartInput = aiInput(kart, track, game, dt);
    if (game.forceDrift && kart.isPlayer && kart.speed > 240) kartInput = { ...kartInput, drift: true };
    stepKart(kart, kartInput, dt, track, kartEvents);
    updateProgress(kart);
    emitKartParticles(kart, dt);
    aiMaybeUseItem(game, kart, dt);
  }
  collideKarts();
  checkBoostPads();
  stepItems(game, dt);
  processEvents();
  updateStandings();
  if (game.messageT > 0) game.messageT -= dt;
}

function updateProgress(kart) {
  const L = track.length;
  let delta = kart.s - kart.prevS;
  if (delta > L / 2) delta -= L;
  if (delta < -L / 2) delta += L;
  if (Math.abs(delta) < 280) kart.progress += delta;
  kart.prevS = kart.s;

  const lapsDone = Math.floor(Math.max(0, kart.progress) / L);
  const newLap = clamp(lapsDone + 1, 1, TOTAL_LAPS);
  if (newLap > kart.lap && kart.progress > 0) {
    const lapTime = game.raceTime - kart.lapStart;
    kart.lastLap = lapTime;
    if (lapTime > 5) kart.bestLap = Math.min(kart.bestLap, lapTime);
    kart.lapStart = game.raceTime;
    if (kart.isPlayer && !kart.finished) {
      showMessage(newLap === TOTAL_LAPS ? '🏁 LAP TERAKHIR!' : `LAP ${newLap}`);
      audio.sfx('lap');
    }
  }
  kart.lap = newLap;

  if (!kart.finished && kart.progress >= TOTAL_LAPS * L) {
    kart.finished = true;
    kart.finishTime = game.raceTime;
    const lapTime = game.raceTime - kart.lapStart;
    if (lapTime > 5) kart.bestLap = Math.min(kart.bestLap, lapTime);
    if (kart.isPlayer) {
      showMessage('🏁 FINIS!', 2.6);
      audio.sfx('finish');
      game.finishCelebrationT = 1.6;
      for (let i = 0; i < 5; i++) {
        game.particles.burst(kart.x + (i - 2) * 90, kart.y - 70, {
          count: 42, color: ['#e63b2e', '#ffd23e', '#2e9be6', '#37c24d', '#ef5da8'],
          speed: 300, life: 1.5, size: 8, shape: 'rect', gravity: 330, drag: 0.7,
        });
      }
    }
  }
}

function collideKarts() {
  const karts = game.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      const minDist = KART_RADIUS * 2 - 4;
      if (distSq >= minDist * minDist || distSq === 0) continue;
      const dist = Math.sqrt(distSq);
      const nx = dx / dist, ny = dy / dist;
      const push = (minDist - dist) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const closing = rvx * nx + rvy * ny;
      if (closing < 0) {
        const impulse = -closing * 0.62;
        a.vx -= nx * impulse; a.vy -= ny * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse;
        if (closing < -130) {
          game.particles.burst((a.x + b.x) / 2, (a.y + b.y) / 2, {
            count: 9, color: ['#ffd23e', '#ffffff'], speed: 170, life: 0.35, size: 4,
          });
          if (a.isPlayer || b.isPlayer) audio.sfx('wall');
        }
      }
      // Dusk star contact spins the other kart exactly once.
      if (a.starT > 0 && b.starT <= 0) hitKart(game, b, a);
      if (b.starT > 0 && a.starT <= 0) hitKart(game, a, b);
    }
  }
}

function checkBoostPads() {
  for (const pad of track.boostPads) {
    for (const kart of game.karts) {
      if (kart.finished) continue;
      const dx = kart.x - pad.x, dy = kart.y - pad.y;
      if (dx * dx + dy * dy < 40 * 40 && kart.boostT < 0.55) {
        kart.boostT = 0.95;
        kart.boostPower = 0.85;
        game.events.push({ type: 'padBoost', kart, x: pad.x, y: pad.y });
      }
    }
  }
}

function emitKartParticles(kart, dt) {
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  if (kart.drifting && Math.abs(kart.speed) > 190) {
    for (const side of [-15, 15]) {
      const wx = kart.x - fx * 20 - fy * side;
      const wy = kart.y - fy * 20 + fx * side;
      game.particles.spawn({
        x: wx, y: wy, vx: -kart.vx * 0.12, vy: -kart.vy * 0.12 - 14,
        life: 0, maxLife: 0.75, size: 13,
        color: kart.driftTier === 2 ? '#bfe9ff' : '#e8e2d8',
        gravity: -26, drag: 1.4, shape: 'smoke', rot: 0, vr: 0,
      });
      game.skidCtx.save();
      game.skidCtx.translate(wx, wy);
      game.skidCtx.rotate(kart.angle);
      game.skidCtx.beginPath();
      game.skidCtx.ellipse(0, 0, 11, 4.6, 0, 0, 6.29);
      game.skidCtx.fill();
      game.skidCtx.restore();
    }
  }
  if ((kart.boostT > 0 || kart.starT > 0) && Math.abs(kart.speed) > 200) {
    game.particles.spawn({
      x: kart.x - fx * 36, y: kart.y - fy * 36,
      vx: -fx * 190 + (Math.random() - 0.5) * 60,
      vy: -fy * 190 + (Math.random() - 0.5) * 60,
      life: 0, maxLife: 0.34, size: 8,
      color: kart.starT > 0 ? '#ffe45e' : '#ff8a2a',
      gravity: 0, drag: 2.2, shape: 'circle', rot: 0, vr: 0,
    });
  }
  if (kart.offTrack && Math.abs(kart.speed) > 130 && Math.random() < 0.75) {
    game.particles.spawn({
      x: kart.x - fx * 18, y: kart.y - fy * 18,
      vx: -kart.vx * 0.25 + (Math.random() - 0.5) * 90,
      vy: -kart.vy * 0.25 - 40,
      life: 0, maxLife: 0.6, size: 6.5,
      color: kart.surface === 'water' ? '#9fd8f2' : '#8a6a42',
      gravity: 260, drag: 0.8, shape: 'circle', rot: 0, vr: 0,
    });
  }
  if (kart.starT > 0 && Math.random() < 0.5) {
    game.particles.spawn({
      x: kart.x + (Math.random() - 0.5) * 56, y: kart.y + (Math.random() - 0.5) * 56,
      vx: 0, vy: -34, life: 0, maxLife: 0.55, size: 5,
      color: '#ffe45e', gravity: 0, drag: 0.4, shape: 'circle', rot: 0, vr: 0,
    });
  }
}

function processEvents() {
  for (const ev of game.events) {
    const nearPlayer = ev.kart ? ev.kart.isPlayer
      : Math.hypot((ev.x ?? 0) - game.player.x, (ev.y ?? 0) - game.player.y) < 760;
    switch (ev.type) {
      case 'pickup':
        game.particles.burst(ev.x, ev.y, { count: 16, color: ['#ffd23e', '#ffb84d', '#ffffff'], speed: 170, life: 0.55, size: 5 });
        if (nearPlayer) audio.sfx('pickup');
        break;
      case 'itemReady': if (nearPlayer) audio.sfx('itemReady'); break;
      case 'boost': case 'padBoost':
        if (ev.x !== undefined) game.particles.burst(ev.x, ev.y, { count: 14, color: ['#6bd5ff', '#ffffff'], speed: 200, life: 0.45, size: 5 });
        if (nearPlayer) audio.sfx('boost');
        break;
      case 'fireworkLaunch': if (nearPlayer) audio.sfx('launch'); break;
      case 'fireworkTrail':
        game.particles.spawn({
          x: ev.x, y: ev.y, vx: (Math.random() - 0.5) * 46, vy: (Math.random() - 0.5) * 46,
          life: 0, maxLife: 0.42, size: 6,
          color: ['#ffd23e', '#ff8a2a', '#ff6b4a'][Math.floor(Math.random() * 3)],
          gravity: 0, drag: 1.6, shape: 'circle', rot: 0, vr: 0,
        });
        break;
      case 'fireworkBoom':
        game.particles.burst(ev.x, ev.y, {
          count: 46, color: ['#e63b2e', '#ffd23e', '#ff8fb2', '#ffffff', '#6bd5ff'],
          speed: 340, life: 0.95, size: 6.5, gravity: 150, drag: 1.1,
        });
        if (nearPlayer) audio.sfx('boom');
        break;
      case 'spin':
        game.particles.burst(ev.kart.x, ev.kart.y, { count: 18, color: ['#ffd23e', '#ffffff'], speed: 210, life: 0.6, size: 5.5 });
        if (nearPlayer) audio.sfx('spin');
        break;
      case 'shieldUp': if (nearPlayer) audio.sfx('shield'); break;
      case 'shieldBreak':
        game.particles.burst(ev.kart.x, ev.kart.y, { count: 22, color: ['#ffd23e', '#fff3c4'], speed: 240, life: 0.6, size: 5 });
        if (nearPlayer) audio.sfx('shieldBreak');
        break;
      case 'starUp':
        game.particles.burst(ev.kart.x, ev.kart.y, { count: 26, color: ['#ffe45e', '#ffffff'], speed: 230, life: 0.8, size: 6 });
        if (nearPlayer) audio.sfx('star');
        break;
      case 'oilDrop': if (nearPlayer) audio.sfx('oil'); break;
    }
  }
  game.events = [];
}

function finishRace() {
  // Project unfinished rivals' times from their remaining distance so the
  // podium table is complete the moment the player crosses.
  for (const kart of game.karts) {
    if (!kart.finished) {
      const remaining = TOTAL_LAPS * track.length - kart.progress;
      kart.finishTime = game.raceTime + Math.max(0.4, remaining / 372);
      kart.finished = true;
    }
  }
  updateStandings();
  game.state = 'finish';
  game.cam.x = 1250;
  game.cam.y = 1560;
  game.cam.zoom = 0.72;
  for (let i = 0; i < 6; i++) {
    game.particles.burst(850 + i * 160, 1440, {
      count: 36, color: ['#e63b2e', '#ffd23e', '#2e9be6', '#37c24d', '#ef5da8'],
      speed: 320, life: 1.8, size: 8, shape: 'rect', gravity: 300, drag: 0.7,
    });
  }
}

function startCountdown() {
  newRace();
  game.state = 'countdown';
  game.countdownT = 3.55;
  game.paused = false;
  game.lastCount = 4;
}

function handleActions(actions) {
  for (const action of actions) {
    if (action === 'anyKey' || action === 'click') audio.unlock();
    if (action === 'mute') {
      game.muted = audio.toggleMute();
      continue;
    }
    if (game.state === 'title') {
      if (action === 'confirm') { audio.sfx('click'); startCountdown(); }
      if (action === 'click' && game.titleRegions) {
        const { x, y } = input.mouse;
        for (const sw of game.titleRegions.swatches) {
          if (Math.hypot(x - sw.x, y - sw.y) <= sw.r) {
            game.playerColorIdx = sw.idx;
            const def = RACERS[sw.idx];
            game.player.color = def.color;
            game.player.dark = def.dark;
            game.player.helmet = def.helmet;
            audio.sfx('click');
          }
        }
        const btn = game.titleRegions.startButton;
        if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
          audio.sfx('click');
          startCountdown();
        }
      }
    } else if (game.state === 'race' || game.state === 'countdown') {
      if (action === 'pause' && game.state === 'race') game.paused = !game.paused;
      if (action === 'restart') startCountdown();
      if ((action === 'useItem' || action === 'click') && game.state === 'race' && !game.paused) {
        useItem(game, game.player);
      }
    } else if (game.state === 'finish') {
      if (action === 'confirm' || action === 'restart') { audio.sfx('click'); startCountdown(); }
      if (action === 'click' && game.podiumRegions) {
        const { x, y } = input.mouse;
        const btn = game.podiumRegions.againButton;
        if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
          audio.sfx('click');
          startCountdown();
        }
      }
    }
  }
}

function updateCamera(dt) {
  const player = game.player;
  let targetX, targetY, targetZoom;
  if (game.state === 'title') {
    const t = game.time * 0.045;
    targetX = 1300 + Math.cos(t) * 620;
    targetY = 980 + Math.sin(t * 1.3) * 380;
    targetZoom = 0.60;
  } else if (game.state === 'countdown') {
    const p = pointAt(track, 90, 0);
    targetX = (player.x + p.cx) / 2;
    targetY = (player.y + p.cy) / 2 - 46;
    targetZoom = 0.86;
  } else if (game.state === 'finish') {
    targetX = 1250; targetY = 1560; targetZoom = 0.72;
  } else {
    targetX = player.x + player.vx * 0.34;
    targetY = player.y + player.vy * 0.34;
    const speed01 = clamp(Math.abs(player.speed) / 628, 0, 1);
    targetZoom = 1.07 - speed01 * 0.19;
  }
  const k = 1 - Math.exp(-dt * (game.state === 'race' ? 4.2 : 1.8));
  game.cam.x += (targetX - game.cam.x) * k;
  game.cam.y += (targetY - game.cam.y) * k;
  game.cam.zoom += (targetZoom - game.cam.zoom) * (1 - Math.exp(-dt * 2.6));
}

function draw() {
  ctx.fillStyle = '#241a3e';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  drawWorld(ctx, game, VIEW);
  if (game.state === 'title') {
    game.titleRegions = drawTitle(ctx, game, VIEW, input.mouse);
  } else if (game.state === 'countdown') {
    drawHUD(ctx, game, VIEW);
    drawCountdown(ctx, game, VIEW);
  } else if (game.state === 'race') {
    drawHUD(ctx, game, VIEW);
    if (game.paused) drawPause(ctx, VIEW);
  } else if (game.state === 'finish') {
    game.podiumRegions = drawPodium(ctx, game, VIEW, input.mouse);
  }
}

// ---------- deterministic screenshot scenes ----------

function placeKartAt(kart, s, lateral, progressBase, speed) {
  const p = pointAt(track, s, lateral);
  kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
  kart.vx = Math.cos(p.angle) * speed;
  kart.vy = Math.sin(p.angle) * speed;
  kart.sIdx = p.idx;
  kart.s = ((s % track.length) + track.length) % track.length;
  kart.prevS = kart.s;
  kart.progress = progressBase + s;
  kart.lap = clamp(Math.floor(Math.max(0, kart.progress) / track.length) + 1, 1, TOTAL_LAPS);
}

function simulate(seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    game.time += STEP;
    stepRace(STEP);
    game.particles.step(STEP);
  }
}

function setupShot(name) {
  newRace();
  game.playerAI = true;
  const L = track.length;
  if (name === 'start') {
    game.state = 'countdown';
    game.countdownT = 3.3;
    game.shotBanner = true;
    game.time = 2.4;
    snapCameraToPlayer(0.84);
    game.cam.y -= 66;
  } else if (name === 'play') {
    // Mid-pack through the S-curve on lap 2, player drifting with smoke.
    game.state = 'race';
    const base = L; // lap 2
    const s0 = L * 0.575;
    const offsets = [196, 128, 62, 0, -66, -132, -198, -264];
    const laterals = [-30, 26, -44, 12, 38, -18, 30, -36];
    const order = game.standings.slice();
    // Player runs 4th, in the middle of the pack.
    const pack = [order[1], order[2], order[3], game.player, order[4], order[5], order[6], order[7]];
    pack.forEach((kart, i) => placeKartAt(kart, s0 + offsets[i], laterals[i], base, 392 - i * 4));
    game.player.item = 'firework';
    game.player.itemUseT = 99;
    game.raceTime = 41.28;
    game.player.bestLap = 19.84;
    game.player.lapStart = game.raceTime - 8.4;
    game.forceDrift = true;
    updateStandings();
    simulate(1.15);
    game.forceDrift = false;
    showMessage('', 0);
    game.messageT = 0;
    game.cam.x = game.player.x + game.player.vx * 0.30;
    game.cam.y = game.player.y + game.player.vy * 0.30;
    game.cam.zoom = 0.98;
  } else if (name === 'item') {
    // Boosting down the start straight: firework bursting on the leader,
    // a shielded rival alongside, item boxes ahead.
    game.state = 'race';
    const base = L * 2; // lap 3
    const s0 = L * 0.085;
    const pack = [game.standings[1], game.standings[2], game.player, game.standings[3],
      game.standings[4], game.standings[5], game.standings[6], game.standings[7]];
    const offsets = [215, 128, 0, -34, -96, -158, -220, -282];
    const laterals = [-16, 34, -6, -48, 22, -30, 40, -12];
    pack.forEach((kart, i) => placeKartAt(kart, s0 + offsets[i], laterals[i], base, 430));
    game.player.boostT = 1.5;
    game.player.item = 'firework';
    game.player.itemUseT = 99;
    pack[1].shield = true;
    pack[3].starT = 2.6;
    // Firework mid-flight toward the leader + fresh explosion on him.
    const leader = pack[0];
    const lp = pointAt(track, s0 + 168, -10);
    game.projectiles.push({
      x: lp.x, y: lp.y,
      vx: Math.cos(lp.angle) * 780, vy: Math.sin(lp.angle) * 780,
      angle: lp.angle, owner: game.player, life: 1.4, trailT: 0,
    });
    leader.spinT = 1.1;
    leader.spinDir = 1;
    game.particles.burst(leader.x, leader.y, {
      count: 52, color: ['#e63b2e', '#ffd23e', '#ff8fb2', '#ffffff', '#6bd5ff'],
      speed: 350, life: 1.0, size: 7, gravity: 130, drag: 1.0,
    });
    game.raceTime = 58.63;
    game.player.bestLap = 18.97;
    game.player.lapStart = game.raceTime - 5.1;
    updateStandings();
    simulate(0.30);
    showMessage('🏁 LAP TERAKHIR!', 2.1);
    game.cam.x = game.player.x + game.player.vx * 0.42 + 60;
    game.cam.y = game.player.y + game.player.vy * 0.42 - 10;
    game.cam.zoom = 0.94;
  } else if (name === 'end') {
    game.state = 'finish';
    const times = [57.42, 58.16, 58.91, 59.74, 60.58, 61.37, 62.44, 63.90];
    const order = [game.player, ...game.karts.slice(1)];
    order.forEach((kart, i) => {
      kart.finished = true;
      kart.finishTime = times[i];
      kart.progress = TOTAL_LAPS * L - i * 120;
      placeKartAt(kart, -80 - i * 66, i % 2 === 0 ? -34 : 34, TOTAL_LAPS * L, 0);
      kart.progress = TOTAL_LAPS * L - i * 120;
    });
    game.player.bestLap = 18.63;
    game.raceTime = times[0];
    updateStandings();
    game.time = 6.2;
    game.cam.x = 1250;
    game.cam.y = 1560;
    game.cam.zoom = 0.72;
    const rng = makeRng(seed ^ 0x77);
    for (let i = 0; i < 170; i++) {
      game.particles.spawn({
        x: 1250 + rng.range(-640, 640), y: 1560 + rng.range(-430, 240),
        vx: rng.range(-36, 36), vy: rng.range(24, 110),
        life: rng.range(0, 0.7), maxLife: rng.range(1.6, 2.6), size: rng.range(6, 10),
        color: ['#e63b2e', '#ffd23e', '#2e9be6', '#37c24d', '#ef5da8'][i % 5],
        gravity: 120, drag: 0.5, shape: 'rect', rot: rng.range(0, 6.28), vr: rng.range(-7, 7),
      });
    }
  }
  updateStandings();
}

// ---------- autotest: AI drives the player kart for a full race ----------

function runAutotest() {
  newRace();
  game.playerAI = true;
  game.state = 'race';
  let steps = 0;
  const maxSteps = 60 * 240;
  while (!game.player.finished && steps < maxSteps) {
    game.time += STEP;
    stepRace(STEP);
    steps++;
  }
  finishRace();
  const result = {
    finished: game.player.progress >= TOTAL_LAPS * track.length,
    position: game.player.position,
    time: Number(game.player.finishTime.toFixed(2)),
    bestLap: Number(game.player.bestLap.toFixed(2)),
    simSeconds: Number((steps * STEP).toFixed(1)),
    standings: game.standings.map((k) => `${k.name} ${formatTime(k.finishTime)}`),
  };
  window.__autotest = result;
  console.log('AUTOTEST ' + JSON.stringify(result));
}

// ---------- main loop ----------

newRace();
if (shot) setupShot(shot);
else if (autotest) runAutotest();

let lastNow = performance.now();
let accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;
  if (shot) { draw(); return; }
  handleActions(input.drainActions());
  if (!game.paused) {
    game.time += dt;
    if (game.state === 'countdown') {
      game.countdownT -= dt;
      const count = Math.ceil(game.countdownT - 0.55);
      if (count !== game.lastCount && count >= 0) {
        game.lastCount = count;
        audio.sfx(count === 0 ? 'go' : 'count');
      }
      if (game.countdownT <= 0) {
        game.state = 'race';
        showMessage('GO!', 0.9);
      }
    } else if (game.state === 'race') {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= STEP && guard++ < 5) {
        stepRace(STEP);
        accumulator -= STEP;
      }
      if (game.finishCelebrationT > 0) {
        game.finishCelebrationT -= dt;
        if (game.finishCelebrationT <= 0) finishRace();
      }
    }
    game.particles.step(dt);
    updateCamera(dt);
  }
  const player = game.player;
  audio.engine(clamp(Math.abs(player.speed) / 628, 0, 1), player.boostT > 0,
    game.state === 'race' || game.state === 'countdown');
  audio.drift(player.drifting && game.state === 'race');
  draw();
}
requestAnimationFrame(frame);
draw();

window.__game = game;
