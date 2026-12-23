// Festival items: lantern item boxes on the road, a position-weighted roll,
// and the five items themselves — boost, firework rocket, coconut-oil slick,
// lantern shield and dusk star. Comebacks are the point: the further back
// you are, the stronger the roll.

import { clamp } from './rng.js';
import { KART_RADIUS } from './kart.js';

export const ITEMS = {
  boost:    { name: 'Boost Lentera',  icon: 'flame',    color: '#ff8a2a' },
  firework: { name: 'Kembang Api',    icon: 'rocket',   color: '#e63b2e' },
  oil:      { name: 'Minyak Kelapa',  icon: 'oil',      color: '#5a4632' },
  shield:   { name: 'Perisai Lentera', icon: 'shield',  color: '#ffd23e' },
  star:     { name: 'Bintang Senja',  icon: 'star',     color: '#ffe45e' },
};

// Weighted by race position (1 = leading): leaders get defence, tail-enders
// get the star and rockets that make a comeback possible.
const WEIGHTS = {
  1: [['oil', 4], ['shield', 4], ['boost', 2]],
  2: [['boost', 3], ['oil', 3], ['shield', 3], ['firework', 2]],
  3: [['boost', 4], ['firework', 3], ['shield', 2], ['oil', 2]],
  4: [['boost', 4], ['firework', 3], ['star', 1], ['shield', 1]],
  5: [['boost', 3], ['firework', 3], ['star', 2]],
  6: [['boost', 3], ['firework', 3], ['star', 3]],
  7: [['boost', 2], ['firework', 3], ['star', 4]],
  8: [['boost', 2], ['firework', 2], ['star', 5]],
};

export function rollItem(rng, position) {
  const table = WEIGHTS[clamp(position, 1, 8)];
  let total = 0;
  for (const [, w] of table) total += w;
  let roll = rng.next() * total;
  for (const [item, w] of table) {
    roll -= w;
    if (roll <= 0) return item;
  }
  return 'boost';
}

// Spin a kart out unless shield/star saves it. Returns what happened so the
// caller can play the right sound and particles.
export function hitKart(game, kart, source) {
  if (kart.finished || kart.spinT > 0 || kart.hitCooldown > 0) return 'immune';
  if (kart.starT > 0) return 'star';
  if (kart.shield) {
    kart.shield = false;
    kart.hitCooldown = 0.8;
    game.events.push({ type: 'shieldBreak', kart });
    return 'shield';
  }
  kart.spinT = 1.25;
  kart.spinDir = game.rng.chance(0.5) ? 1 : -1;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.hitCooldown = 1.6;
  game.events.push({ type: 'spin', kart, source });
  return 'spin';
}

export function useItem(game, kart) {
  const item = kart.item;
  if (!item || kart.spinT > 0 || kart.finished) return false;
  kart.item = null;
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  if (item === 'boost') {
    kart.boostT = Math.max(kart.boostT, 1.7);
    kart.boostPower = 1;
    game.events.push({ type: 'boost', kart });
  } else if (item === 'firework') {
    game.projectiles.push({
      x: kart.x + fx * 34, y: kart.y + fy * 34,
      vx: fx * 780 + kart.vx * 0.35, vy: fy * 780 + kart.vy * 0.35,
      angle: kart.angle, owner: kart, life: 2.6, trailT: 0,
    });
    game.events.push({ type: 'fireworkLaunch', kart });
  } else if (item === 'oil') {
    game.slicks.push({
      x: kart.x - fx * 40, y: kart.y - fy * 40,
      owner: kart, age: 0, life: 26, r: 30,
    });
    game.events.push({ type: 'oilDrop', kart });
  } else if (item === 'shield') {
    kart.shield = true;
    game.events.push({ type: 'shieldUp', kart });
  } else if (item === 'star') {
    kart.starT = 4.2;
    kart.boostT = Math.max(kart.boostT, 1.2);
    game.events.push({ type: 'starUp', kart });
  }
  return true;
}

// Item boxes, projectiles and slicks, stepped once per physics tick.
export function stepItems(game, dt) {
  for (const row of game.track.itemRows) {
    for (const box of row) {
      if (!box.active) {
        box.respawnT -= dt;
        if (box.respawnT <= 0) box.active = true;
        continue;
      }
      for (const kart of game.karts) {
        if (kart.finished || kart.item || kart.itemRouletteT > 0) continue;
        const dx = kart.x - box.x, dy = kart.y - box.y;
        if (dx * dx + dy * dy < 42 * 42) {
          box.active = false;
          box.respawnT = 6;
          kart.itemRouletteT = 0.85;
          kart.pendingItem = rollItem(game.rng, kart.position);
          game.events.push({ type: 'pickup', kart, x: box.x, y: box.y });
          break;
        }
      }
    }
  }
  for (const kart of game.karts) {
    if (kart.itemRouletteT > 0) {
      kart.itemRouletteT -= dt;
      if (kart.itemRouletteT <= 0) {
        kart.item = kart.pendingItem;
        kart.pendingItem = null;
        kart.itemUseT = game.rng.range(1.2, 4.5);
        game.events.push({ type: 'itemReady', kart });
      }
    }
  }

  for (let i = game.projectiles.length - 1; i >= 0; i--) {
    const p = game.projectiles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.trailT -= dt;
    if (p.trailT <= 0) {
      p.trailT = 0.016;
      game.events.push({ type: 'fireworkTrail', x: p.x, y: p.y });
    }
    let exploded = p.life <= 0;
    if (!exploded) {
      for (const kart of game.karts) {
        if (kart === p.owner || kart.finished) continue;
        const dx = kart.x - p.x, dy = kart.y - p.y;
        if (dx * dx + dy * dy < (KART_RADIUS + 14) ** 2) {
          hitKart(game, kart, p.owner);
          exploded = true;
          break;
        }
      }
    }
    if (exploded) {
      game.events.push({ type: 'fireworkBoom', x: p.x, y: p.y });
      game.projectiles.splice(i, 1);
    }
  }

  for (let i = game.slicks.length - 1; i >= 0; i--) {
    const slick = game.slicks[i];
    slick.age += dt;
    slick.life -= dt;
    if (slick.life <= 0) { game.slicks.splice(i, 1); continue; }
    for (const kart of game.karts) {
      if (kart.finished || kart.spinT > 0) continue;
      if (kart === slick.owner && slick.age < 2.5) continue;
      const dx = kart.x - slick.x, dy = kart.y - slick.y;
      if (dx * dx + dy * dy < (slick.r + 8) ** 2) hitKart(game, kart, slick.owner);
    }
  }
}

// AI item timing: rockets only with a target ahead, oil with a chaser close
// behind, everything else after a short random delay.
export function aiMaybeUseItem(game, kart, dt) {
  if (!kart.item || (kart.isPlayer && !game.playerAI)) return;
  kart.itemUseT -= dt;
  if (kart.itemUseT > 0) return;
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  if (kart.item === 'firework') {
    const target = game.karts.some((o) => {
      if (o === kart || o.finished) return false;
      const dx = o.x - kart.x, dy = o.y - kart.y;
      const ahead = dx * fx + dy * fy;
      const side = Math.abs(-dx * fy + dy * fx);
      return ahead > 60 && ahead < 560 && side < 60;
    });
    if (!target && kart.itemUseT > -6) return;
  }
  if (kart.item === 'oil') {
    const chaser = game.karts.some((o) => {
      if (o === kart || o.finished) return false;
      const dx = o.x - kart.x, dy = o.y - kart.y;
      const behind = -(dx * fx + dy * fy);
      return behind > 30 && behind < 260 && Math.abs(-dx * fy + dy * fx) < 70;
    });
    if (!chaser && kart.itemUseT > -5) return;
  }
  useItem(game, kart);
}
