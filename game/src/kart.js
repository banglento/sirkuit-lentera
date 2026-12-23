// Kart racers: the eight festival drivers, arcade driving physics (grip,
// drift with mini-turbo, off-track drag, barrier bounce) and the AI that
// steers rivals along a racing line with light rubber-banding.

import { clamp, angleDelta } from './rng.js';
import { pointAt, queryTrack, surfaceAt } from './track.js';

export const RACERS = [
  { name: 'Kamu',   color: '#e63b2e', dark: '#8f1d14', helmet: '#ffd23e' },
  { name: 'Sinta',  color: '#2e9be6', dark: '#14507f', helmet: '#ffffff' },
  { name: 'Bimo',   color: '#37c24d', dark: '#1c6b2a', helmet: '#123a6b' },
  { name: 'Rara',   color: '#f2762e', dark: '#8a3d10', helmet: '#7b2d8b' },
  { name: 'Damar',  color: '#8b4de8', dark: '#4b2385', helmet: '#ffd23e' },
  { name: 'Laras',  color: '#ef5da8', dark: '#8f2a5e', helmet: '#0f7a6d' },
  { name: 'Gilang', color: '#f2c230', dark: '#8a6a10', helmet: '#c22e2e' },
  { name: 'Tania',  color: '#22b8a6', dark: '#0f5f55', helmet: '#f2762e' },
];

export const KART_RADIUS = 21;
const BASE_MAX_SPEED = 452;
const BOOST_MAX_SPEED = 628;

export function createKarts(track, playerColorIdx) {
  return RACERS.map((def, i) => {
    const isPlayer = i === 0;
    const colorDef = isPlayer ? { ...def, color: RACERS[playerColorIdx].color, dark: RACERS[playerColorIdx].dark, helmet: RACERS[playerColorIdx].helmet } : def;
    return {
      id: i, name: def.name, isPlayer,
      color: colorDef.color, dark: colorDef.dark, helmet: colorDef.helmet,
      x: 0, y: 0, vx: 0, vy: 0, angle: 0, wheelSpin: 0, steerVis: 0,
      sIdx: -1, s: 0, lateral: 0, surface: 'road',
      progress: 0, lap: 1, lapStart: 0, bestLap: Infinity, lastLap: 0,
      finished: false, finishTime: 0, position: i + 1,
      item: null, itemRouletteT: 0, itemUseT: 0,
      boostT: 0, boostPower: 0, spinT: 0, shield: false, starT: 0,
      drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
      skill: isPlayer ? 1 : 0.93 + ((i * 37) % 7) / 100, // 0.93..0.99
      lineOffset: [-34, 30, -18, 40, -44, 16, -8, 46][i],
      aiPhase: i * 1.7, stuckT: 0, reverseT: 0, hitCooldown: 0,
      speed: 0, offTrack: false,
    };
  });
}

// Place all karts on the start grid, two abreast behind the line.
export function placeOnGrid(track, karts, order) {
  order.forEach((kart, slot) => {
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -34 : 34;
    const s = -76 - row * 94;
    const p = pointAt(track, s, col);
    kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
    kart.vx = 0; kart.vy = 0; kart.sIdx = p.idx;
    kart.progress = s; kart.lap = 1; kart.finished = false;
    kart.item = null; kart.boostT = 0; kart.spinT = 0; kart.shield = false; kart.starT = 0;
    kart.drifting = false; kart.driftCharge = 0;
  });
}

const SURFACE = {
  road:   { maxSpeed: 1.00, grip: 9.0, drag: 0.25 },
  bridge: { maxSpeed: 1.00, grip: 9.0, drag: 0.25 },
  dirt:   { maxSpeed: 0.74, grip: 6.0, drag: 0.9 },
  grass:  { maxSpeed: 0.47, grip: 5.0, drag: 1.7 },
  water:  { maxSpeed: 0.30, grip: 4.0, drag: 2.6 },
};

// One physics step. input: {throttle -1..1, steer -1..1, drift bool}.
// events: callbacks {onWall(kart), onDriftTier(kart, tier)} for sound/particles.
export function stepKart(kart, input, dt, track, events) {
  const q = queryTrack(track, kart.x, kart.y, kart.sIdx);
  kart.sIdx = q.idx; kart.s = q.s; kart.lateral = q.lateral;
  kart.surface = surfaceAt(track, kart.x, kart.y, q);
  kart.offTrack = kart.surface === 'grass' || kart.surface === 'water';
  const surf = SURFACE[kart.surface];

  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  let vf = kart.vx * fx + kart.vy * fy;
  let vl = -kart.vx * fy + kart.vy * fx;
  const speed = Math.hypot(kart.vx, kart.vy);
  kart.speed = vf;

  if (kart.boostT > 0) kart.boostT -= dt;
  if (kart.starT > 0) kart.starT -= dt;
  if (kart.hitCooldown > 0) kart.hitCooldown -= dt;

  const spinning = kart.spinT > 0;
  if (spinning) {
    kart.spinT -= dt;
    kart.angle += dt * 11 * (kart.spinDir || 1);
    vf *= Math.exp(-2.6 * dt);
    kart.drifting = false; kart.driftCharge = 0;
  } else {
    // Steering: sharper at mid speed, calmer flat-out, reversed in reverse.
    const speedFactor = clamp(Math.abs(vf) / 150, 0, 1) * (1 - 0.32 * clamp(Math.abs(vf) / BASE_MAX_SPEED, 0, 1));
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && vf > 235 && kart.surface !== 'grass';
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(input.steer);
      kart.driftCharge = 0;
    }
    if (kart.drifting) {
      if (!input.drift || vf < 150) {
        // Release: mini-turbo if the drift was held long enough.
        if (kart.driftCharge >= 1.35) { kart.boostT = Math.max(kart.boostT, 1.15); kart.boostPower = 1; }
        else if (kart.driftCharge >= 0.65) { kart.boostT = Math.max(kart.boostT, 0.6); kart.boostPower = 0.7; }
        kart.drifting = false; kart.driftCharge = 0; kart.driftTier = 0;
      } else {
        kart.driftCharge += dt * (1 + 0.5 * Math.abs(input.steer));
        const tier = kart.driftCharge >= 1.35 ? 2 : kart.driftCharge >= 0.65 ? 1 : 0;
        if (tier > kart.driftTier) { kart.driftTier = tier; if (events.onDriftTier) events.onDriftTier(kart, tier); }
      }
    }
    const turnRate = (kart.drifting ? 3.35 : 2.55) * speedFactor;
    let steer = input.steer;
    if (kart.drifting) steer = kart.driftDir * (0.62 + 0.55 * clamp(input.steer * kart.driftDir, -1, 1));
    kart.angle += steer * turnRate * dt * (vf < -5 ? -1 : 1);
    kart.steerVis += (input.steer - kart.steerVis) * Math.min(1, dt * 10);

    // Throttle / brake / reverse.
    const boosting = kart.boostT > 0 || kart.starT > 0;
    let maxSpeed = BASE_MAX_SPEED * surf.maxSpeed * (kart.isPlayer ? 1 : kart.skillFactor || 1);
    if (boosting) maxSpeed = Math.max(maxSpeed, BOOST_MAX_SPEED * (kart.starT > 0 ? 0.92 : 1));
    if (input.throttle > 0) {
      const accel = boosting ? 560 : 355;
      vf += accel * input.throttle * dt * clamp(1 - vf / (maxSpeed * 1.18), 0, 1);
    } else if (input.throttle < 0) {
      if (vf > 30) vf -= 560 * dt;
      else vf = Math.max(vf - 240 * dt, -150);
    }
    // Soft cap: drag grows hard past the surface limit (grass, water).
    if (vf > maxSpeed) vf -= (vf - maxSpeed) * Math.min(1, dt * (boosting ? 0.6 : 2.4));
    vf -= vf * surf.drag * 0.14 * dt;
    if (kart.drifting) vf -= vf * 0.16 * dt;
  }

  // Grip: kill lateral velocity, much less while drifting (the slide).
  const grip = kart.drifting ? 2.1 : surf.grip;
  vl *= Math.exp(-grip * dt);
  if (kart.drifting && !spinning) vl += kart.driftDir * 130 * dt;

  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  kart.vx = nfx * vf - nfy * vl;
  kart.vy = nfy * vf + nfx * vl;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.wheelSpin += (vf / 11) * dt;

  // Barriers: bridge rails at the road edge, festival fencing further out.
  const q2 = queryTrack(track, kart.x, kart.y, kart.sIdx);
  kart.sIdx = q2.idx; kart.lateral = q2.lateral; kart.s = q2.s;
  const limit = q2.point.bridge ? q2.point.halfW - 6 : q2.point.halfW + 52;
  if (Math.abs(q2.lateral) > limit) {
    const excess = Math.abs(q2.lateral) - limit;
    const sign = Math.sign(q2.lateral);
    kart.x -= q2.point.nx * excess * sign;
    kart.y -= q2.point.ny * excess * sign;
    const vn = kart.vx * q2.point.nx + kart.vy * q2.point.ny;
    if (vn * sign > 0) {
      kart.vx -= q2.point.nx * vn * 1.35;
      kart.vy -= q2.point.ny * vn * 1.35;
      kart.vx *= 0.82; kart.vy *= 0.82;
      if (Math.abs(vn) > 90 && events.onWall) events.onWall(kart);
    }
    kart.lateral = limit * sign;
  }
  return q2;
}

// AI driver: aim at a point up the road on a personal racing line, brake for
// curvature, drift the hairpin, dodge slicks, and rubber-band gently so the
// pack stays honest without ever teleporting.
export function aiInput(kart, track, game, dt) {
  const lookAhead = 120 + Math.abs(kart.speed) * 0.42;
  const wobble = Math.sin(game.raceTime * 0.35 + kart.aiPhase) * 16;
  let targetLat = clamp(kart.lineOffset + wobble, -52, 52);

  // Dodge oil slicks sitting near the line just ahead.
  for (const slick of game.slicks) {
    const dx = slick.x - kart.x, dy = slick.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 30 && ahead < 240 && Math.abs(side) < 46) targetLat = clamp(targetLat + (side > 0 ? -58 : 58), -56, 56);
  }
  // Nudge away from a kart directly ahead so rivals overtake instead of ramming.
  for (const other of game.karts) {
    if (other === kart) continue;
    const dx = other.x - kart.x, dy = other.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 24 && ahead < 130 && Math.abs(side) < 40) targetLat = clamp(targetLat + (side > 0 ? -44 : 44), -56, 56);
  }

  const target = pointAt(track, kart.s + lookAhead, targetLat);
  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  const delta = angleDelta(kart.angle, desired);
  const steer = clamp(delta * 2.4, -1, 1);

  // Curvature ahead sets the corner speed; skill decides how brave.
  let maxCurv = 0;
  for (let k = 4; k <= 26; k += 4) {
    const p = track.points[(kart.sIdx + k) % track.count];
    maxCurv = Math.max(maxCurv, Math.abs(p.curv));
  }
  const cornerSpeed = clamp(520 - maxCurv * 560, 215, 520) * (0.94 + kart.skill * 0.10);
  let throttle = 1;
  if (kart.speed > cornerSpeed + 40) throttle = -0.7;
  else if (kart.speed > cornerSpeed) throttle = 0.15;

  // Unstick: if barely moving while trying, reverse out briefly.
  if (Math.abs(kart.speed) < 26 && game.state === 'race') kart.stuckT += dt; else kart.stuckT = 0;
  if (kart.stuckT > 1.1) { kart.reverseT = 0.8; kart.stuckT = 0; }
  if (kart.reverseT > 0) {
    kart.reverseT -= dt;
    return { throttle: -1, steer: -steer, drift: false };
  }

  const drift = Math.abs(delta) > 0.62 && kart.speed > 285 && maxCurv > 0.42;
  return { throttle, steer, drift };
}

// Rubber-band + skill factor applied to an AI kart's top speed each step.
export function updateSkillFactor(kart, player) {
  if (kart.isPlayer) { kart.skillFactor = 1; return; }
  const gap = player.progress - kart.progress;
  const band = clamp(1 + gap / 9000, 0.94, 1.06);
  kart.skillFactor = kart.skill * band;
}
