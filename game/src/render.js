// Rendering: the festival circuit is painted once into an offscreen canvas
// (grass, lake, kerbs, asphalt, tents, trees, lanterns), then each frame
// draws that, skid marks, items, particles and the eight detailed karts
// under a smooth follow camera with a dusk vignette.

import { makeRng, clamp } from './rng.js';
import { WORLD, pointAt } from './track.js';

const LANTERN_COLORS = ['#ffb84d', '#ff6b4a', '#ffd23e', '#ff8fb2'];

// ---------- static world painting ----------

function stripPath(ctx, points, offsetA, offsetB) {
  // Closed ribbon between two lateral offsets along the centreline.
  const n = points.length;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = points[i % n];
    const x = p.x + p.nx * offsetA(p), y = p.y + p.ny * offsetA(p);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = n; i >= 0; i--) {
    const p = points[i % n];
    ctx.lineTo(p.x + p.nx * offsetB(p), p.y + p.ny * offsetB(p));
  }
  ctx.closePath();
}

export function prerenderTrack(track, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.w;
  canvas.height = WORLD.h;
  const ctx = canvas.getContext('2d');
  ctx.translate(-WORLD.x, -WORLD.y);
  const rng = makeRng(seed ^ 0x9e3779);
  const pts = track.points;

  // Dusk grass with mowing stripes.
  const grass = ctx.createLinearGradient(WORLD.x, WORLD.y, WORLD.x + WORLD.w, WORLD.y + WORLD.h);
  grass.addColorStop(0, '#35703a');
  grass.addColorStop(0.55, '#2a5f31');
  grass.addColorStop(1, '#1f4c2a');
  ctx.fillStyle = grass;
  ctx.fillRect(WORLD.x, WORLD.y, WORLD.w, WORLD.h);
  ctx.save();
  ctx.translate(1300, 1000);
  ctx.rotate(0.5);
  ctx.fillStyle = 'rgba(255,255,210,0.045)';
  for (let x = -2400; x < 2400; x += 260) ctx.fillRect(x, -2400, 130, 4800);
  ctx.restore();
  for (let i = 0; i < 5200; i++) {
    const x = rng.range(WORLD.x, WORLD.x + WORLD.w);
    const y = rng.range(WORLD.y, WORLD.y + WORLD.h);
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(0,0,0,0.10)' : 'rgba(190,255,170,0.07)';
    ctx.fillRect(x, y, rng.range(2, 5), rng.range(2, 5));
  }

  // Lake with sandy shore and lily pads.
  const lake = track.lake;
  ctx.fillStyle = '#c9b078';
  ctx.beginPath(); ctx.ellipse(lake.x, lake.y, lake.rx + 22, lake.ry + 18, 0, 0, 6.29); ctx.fill();
  const water = ctx.createRadialGradient(lake.x - 80, lake.y - 60, 60, lake.x, lake.y, lake.rx);
  water.addColorStop(0, '#3f8fb5');
  water.addColorStop(0.7, '#2a6b96');
  water.addColorStop(1, '#1d4f73');
  ctx.fillStyle = water;
  ctx.beginPath(); ctx.ellipse(lake.x, lake.y, lake.rx, lake.ry, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,230,180,0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 26; i++) {
    const x = lake.x + rng.range(-lake.rx * 0.8, lake.rx * 0.8);
    const y = lake.y + rng.range(-lake.ry * 0.75, lake.ry * 0.75);
    ctx.beginPath(); ctx.arc(x, y, rng.range(8, 26), rng.range(0, 3), rng.range(3.4, 5.6)); ctx.stroke();
  }
  ctx.fillStyle = '#2f7a45';
  for (let i = 0; i < 22; i++) {
    const x = lake.x + rng.range(-lake.rx * 0.75, lake.rx * 0.55);
    const y = lake.y + rng.range(-lake.ry * 0.7, lake.ry * 0.7);
    ctx.beginPath(); ctx.arc(x, y, rng.range(7, 14), 0.4, 5.9); ctx.fill();
  }

  // Dirt shortcut apron inside the hairpin.
  ctx.beginPath();
  track.shortcut.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = '#9a7648';
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,48,24,0.55)';
  ctx.lineWidth = 5;
  ctx.stroke();
  for (let i = 0; i < 240; i++) {
    const x = rng.range(1640, 1990), y = rng.range(300, 660);
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(0,0,0,0.14)' : 'rgba(255,230,190,0.12)';
    ctx.fillRect(x, y, 4, 4);
  }

  // Shoulder, red/white kerbs, asphalt, edge lines, centre dashes.
  stripPath(ctx, pts, (p) => p.halfW + 26, (p) => -p.halfW - 26);
  ctx.fillStyle = '#8a7a56';
  ctx.fill();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    ctx.fillStyle = Math.floor(i / 3) % 2 === 0 ? '#d63a2e' : '#f4f1e8';
    for (const side of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * side * a.halfW, a.y + a.ny * side * a.halfW);
      ctx.lineTo(b.x + b.nx * side * b.halfW, b.y + b.ny * side * b.halfW);
      ctx.lineTo(b.x + b.nx * side * (b.halfW + 13), b.y + b.ny * side * (b.halfW + 13));
      ctx.lineTo(a.x + a.nx * side * (a.halfW + 13), a.y + a.ny * side * (a.halfW + 13));
      ctx.closePath();
      ctx.fill();
    }
  }
  stripPath(ctx, pts, (p) => p.halfW, (p) => -p.halfW);
  const asphalt = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  asphalt.addColorStop(0, '#434956');
  asphalt.addColorStop(0.5, '#3a3f4a');
  asphalt.addColorStop(1, '#333945');
  ctx.fillStyle = asphalt;
  ctx.fill();
  // Asphalt speckle + worn racing line.
  for (let i = 0; i < 2600; i++) {
    const p = pts[rng.int(0, pts.length - 1)];
    const lat = rng.range(-p.halfW + 4, p.halfW - 4);
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(p.x + p.nx * lat, p.y + p.ny * lat, 3, 3);
  }
  stripPath(ctx, pts, (p) => p.halfW - 3, (p) => p.halfW - 8);
  ctx.fillStyle = 'rgba(244,241,232,0.85)';
  ctx.fill();
  stripPath(ctx, pts, (p) => -p.halfW + 8, (p) => -p.halfW + 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,210,62,0.5)';
  for (let i = 0; i < pts.length; i += 9) {
    const a = pts[i], b = pts[(i + 4) % pts.length];
    if (a.bridge) continue;
    ctx.beginPath();
    ctx.moveTo(a.x + a.nx * 3, a.y + a.ny * 3);
    ctx.lineTo(b.x + b.nx * 3, b.y + b.ny * 3);
    ctx.lineTo(b.x - b.nx * 3, b.y - b.ny * 3);
    ctx.lineTo(a.x - a.nx * 3, a.y - a.ny * 3);
    ctx.closePath();
    ctx.fill();
  }

  // Lantern bridge deck + rails over the lake.
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (!a.bridge && !b.bridge) continue;
    ctx.fillStyle = i % 2 === 0 ? '#8a6238' : '#7a5530';
    ctx.beginPath();
    ctx.moveTo(a.x + a.nx * (a.halfW + 8), a.y + a.ny * (a.halfW + 8));
    ctx.lineTo(b.x + b.nx * (b.halfW + 8), b.y + b.ny * (b.halfW + 8));
    ctx.lineTo(b.x - b.nx * (b.halfW + 8), b.y - b.ny * (b.halfW + 8));
    ctx.lineTo(a.x - a.nx * (a.halfW + 8), a.y - a.ny * (a.halfW + 8));
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#5d3f20';
  ctx.lineWidth = 7;
  for (const side of [1, -1]) {
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      if (!p.bridge) { pen = false; continue; }
      const x = p.x + p.nx * side * (p.halfW + 4), y = p.y + p.ny * side * (p.halfW + 4);
      if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Start/finish checker + grid slots.
  const start = pointAt(track, 0, 0);
  ctx.save();
  ctx.translate(start.cx, start.cy);
  ctx.rotate(start.angle);
  const sq = 16;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 10; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8f6ef' : '#191c22';
      ctx.fillRect(-sq + r * sq, -80 + c * sq, sq, sq);
    }
  }
  ctx.strokeStyle = 'rgba(248,246,239,0.9)';
  ctx.lineWidth = 4;
  for (let row = 0; row < 4; row++) {
    for (const col of [-34, 34]) {
      ctx.strokeRect(-76 - row * 94 - 32, col - 24, 64, 48);
    }
  }
  ctx.restore();

  drawDecor(ctx, track, rng);
  return canvas;
}

function drawDecor(ctx, track, rng) {
  const d = track.decor;
  // Long dusk shadows first.
  ctx.fillStyle = 'rgba(20,26,40,0.28)';
  for (const t of d.trees) {
    ctx.beginPath();
    ctx.ellipse(t.x + t.r * 0.9, t.y + t.r * 0.55, t.r * 1.05, t.r * 0.62, 0.5, 0, 6.29);
    ctx.fill();
  }
  for (const f of d.flowers) {
    ctx.fillStyle = ['#ff8fb2', '#ffd23e', '#ffffff', '#c39bff', '#ff6b4a'][f.c];
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.29); ctx.fill();
  }
  for (const r of d.rocks) {
    ctx.save();
    ctx.translate(r.x, r.y); ctx.rotate(r.rot);
    ctx.fillStyle = '#7d838e';
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.29;
      const rad = r.r * (0.75 + ((i * 37) % 10) / 28);
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(-r.r * 0.25, -r.r * 0.25, r.r * 0.45, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  // Grandstand with a colourful crowd north of the start straight.
  ctx.save();
  ctx.translate(1250, 1468);
  ctx.fillStyle = 'rgba(20,26,40,0.30)';
  ctx.fillRect(-214, -34, 440, 96);
  ctx.fillStyle = '#5d4a7a';
  ctx.fillRect(-220, -46, 440, 92);
  ctx.fillStyle = '#6f5a90';
  ctx.fillRect(-220, -46, 440, 16);
  const crowd = ['#e63b2e', '#ffd23e', '#2e9be6', '#f4f1e8', '#ef5da8', '#37c24d'];
  for (let i = 0; i < 340; i++) {
    ctx.fillStyle = crowd[rng.int(0, crowd.length - 1)];
    ctx.beginPath();
    ctx.arc(rng.range(-212, 212), rng.range(-24, 40), rng.range(3.4, 5), 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FESTIVAL LENTERA', 0, -24);
  ctx.restore();

  const tentColors = [['#e63b2e', '#f4f1e8'], ['#2e9be6', '#f4f1e8'], ['#f2762e', '#ffd23e'], ['#8b4de8', '#f4f1e8']];
  for (const t of d.tents) {
    ctx.save();
    ctx.translate(t.x, t.y); ctx.rotate(t.rot);
    ctx.fillStyle = 'rgba(20,26,40,0.30)';
    ctx.beginPath(); ctx.ellipse(t.r * 0.5, t.r * 0.4, t.r, t.r * 0.7, 0.4, 0, 6.29); ctx.fill();
    const [c1, c2] = tentColors[t.c];
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, t.r, (i / 12) * 6.29, ((i + 1) / 12) * 6.29);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, t.r, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(26, 0); ctx.lineTo(0, 7); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  const stallColors = ['#e63b2e', '#37c24d', '#2e9be6', '#f2762e', '#ef5da8'];
  for (const s of d.stalls) {
    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(s.rot);
    ctx.fillStyle = 'rgba(20,26,40,0.30)';
    ctx.fillRect(-30, -12, 68, 44);
    ctx.fillStyle = '#7a5530';
    ctx.fillRect(-34, -20, 68, 40);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? stallColors[s.c] : '#f4f1e8';
      ctx.fillRect(-36 + i * 12, -24, 12, 26);
    }
    ctx.restore();
  }
  // Trees: layered canopy with a warm sunset rim.
  const sorted = d.trees.slice().sort((a, b) => a.y - b.y);
  for (const t of sorted) {
    const g = 90 + Math.floor(t.hue * 60);
    ctx.fillStyle = `rgb(${g * 0.42 | 0},${g},${g * 0.45 | 0})`;
    ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, 6.29); ctx.fill();
    ctx.fillStyle = `rgb(${g * 0.55 | 0},${g + 34},${g * 0.55 | 0})`;
    ctx.beginPath(); ctx.arc(t.x - t.r * 0.28, t.y - t.r * 0.3, t.r * 0.68, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,170,90,0.20)';
    ctx.beginPath(); ctx.arc(t.x - t.r * 0.45, t.y - t.r * 0.48, t.r * 0.42, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#5d3f20';
    ctx.beginPath(); ctx.arc(t.x, t.y, t.r * 0.14, 0, 6.29); ctx.fill();
  }
  // Lantern poles: warm halo baked in, flicker added live.
  for (const lamp of d.lamps) {
    const color = LANTERN_COLORS[lamp.c];
    const halo = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, 46);
    halo.addColorStop(0, 'rgba(255,190,90,0.5)');
    halo.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y, 46, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#3a2c1c';
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y, 4, 0, 6.29); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(lamp.x, lamp.y, 9, 11, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,10,0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(lamp.x, lamp.y, 5, 11, 0, 0, 6.29); ctx.stroke();
  }
}

// ---------- particles ----------

export function createParticles() {
  const list = [];
  return {
    list,
    spawn(p) { if (list.length < 900) list.push(p); },
    burst(x, y, opts) {
      const n = opts.count || 14;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.29;
        const sp = (opts.speed || 160) * (0.3 + Math.random() * 0.9);
        this.spawn({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opts.lift || 0),
          life: 0, maxLife: (opts.life || 0.7) * (0.6 + Math.random() * 0.8),
          size: (opts.size || 5) * (0.6 + Math.random() * 0.9),
          color: Array.isArray(opts.color) ? opts.color[i % opts.color.length] : opts.color,
          gravity: opts.gravity || 0, drag: opts.drag || 1.6,
          shape: opts.shape || 'circle', rot: Math.random() * 6.29, vr: (Math.random() - 0.5) * 12,
        });
      }
    },
    step(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life += dt;
        if (p.life >= p.maxLife) { list.splice(i, 1); continue; }
        p.vy += p.gravity * dt;
        const drag = Math.exp(-p.drag * dt);
        p.vx *= drag; p.vy *= drag;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.rot += p.vr * dt;
      }
    },
    draw(ctx) {
      for (const p of list) {
        const t = 1 - p.life / p.maxLife;
        ctx.globalAlpha = clamp(t * 1.4, 0, 1) * (p.alpha ?? 1);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx.save();
          ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          ctx.restore();
        } else if (p.shape === 'smoke') {
          ctx.globalAlpha = t * 0.34;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, 6.29); ctx.fill();
        } else {
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + t * 0.6), 0, 6.29); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}

// ---------- dynamic world ----------

export function drawWorld(ctx, game, view) {
  const { cam } = game;
  ctx.save();
  ctx.translate(view.w / 2, view.h / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  ctx.drawImage(game.staticCanvas, WORLD.x, WORLD.y);
  if (game.skidCanvas) ctx.drawImage(game.skidCanvas, WORLD.x, WORLD.y);

  drawBoostPads(ctx, game);
  drawSlicks(ctx, game);
  drawItemBoxes(ctx, game);
  game.particles.draw(ctx);
  drawProjectiles(ctx, game);

  const sorted = game.karts.slice().sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, game.time);
  drawLanternStrings(ctx, game);
  drawStartArch(ctx, game);
  drawFireflies(ctx, game);
  ctx.restore();

  // Warm dusk grade + vignette in screen space.
  const grad = ctx.createRadialGradient(view.w / 2, view.h * 0.42, view.h * 0.36, view.w / 2, view.h / 2, view.w * 0.72);
  grad.addColorStop(0, 'rgba(255,150,70,0.05)');
  grad.addColorStop(0.65, 'rgba(60,30,80,0.05)');
  grad.addColorStop(1, 'rgba(24,16,48,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, view.w, view.h);
}

function drawBoostPads(ctx, game) {
  const pulse = 0.72 + 0.28 * Math.sin(game.time * 6);
  for (const pad of game.track.boostPads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    ctx.fillStyle = `rgba(40,200,230,${0.30 * pulse})`;
    ctx.fillRect(-34, -26, 68, 52);
    ctx.strokeStyle = `rgba(150,240,255,${0.95 * pulse})`;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (const off of [-18, 2, 22]) {
      ctx.beginPath();
      ctx.moveTo(off - 10, -17);
      ctx.lineTo(off + 8, 0);
      ctx.lineTo(off - 10, 17);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawSlicks(ctx, game) {
  for (const slick of game.slicks) {
    const fade = clamp(slick.life / 2, 0, 1);
    ctx.save();
    ctx.translate(slick.x, slick.y);
    ctx.globalAlpha = 0.88 * fade;
    ctx.fillStyle = '#241a10';
    ctx.beginPath(); ctx.ellipse(0, 0, slick.r, slick.r * 0.78, slick.age, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(190,150,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-8, -7, 13, 6, -0.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(120,220,255,0.30)';
    ctx.beginPath(); ctx.ellipse(10, 6, 10, 5, 0.4, 0, 6.29); ctx.fill();
    ctx.restore();
  }
}

function drawItemBoxes(ctx, game) {
  for (const row of game.track.itemRows) {
    for (const box of row) {
      if (!box.active) continue;
      const bob = Math.sin(game.time * 3.2 + box.phase) * 4;
      const spin = Math.sin(game.time * 2.4 + box.phase) * 0.28;
      ctx.save();
      ctx.translate(box.x, box.y + bob);
      const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
      halo.addColorStop(0, 'rgba(255,210,90,0.55)');
      halo.addColorStop(1, 'rgba(255,210,90,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(0, 0, 44, 0, 6.29); ctx.fill();
      ctx.rotate(spin);
      const grad = ctx.createLinearGradient(-19, -19, 19, 19);
      grad.addColorStop(0, '#ffe9a8');
      grad.addColorStop(0.5, '#ffb84d');
      grad.addColorStop(1, '#f2762e');
      ctx.fillStyle = grad;
      roundRect(ctx, -19, -19, 38, 38, 9);
      ctx.fill();
      ctx.strokeStyle = '#8a4a10';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      roundRect(ctx, -13, -13, 26, 26, 6);
      ctx.stroke();
      ctx.fillStyle = '#7a2d10';
      ctx.font = 'bold 27px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 2);
      ctx.restore();
    }
  }
}

function drawProjectiles(ctx, game) {
  for (const p of game.projectiles) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    halo.addColorStop(0, 'rgba(255,190,80,0.8)');
    halo.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, 34, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e63b2e';
    roundRect(ctx, -16, -7, 30, 14, 7);
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(14, -7); ctx.lineTo(27, 0); ctx.lineTo(14, 7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f4f1e8';
    ctx.fillRect(-6, -7, 5, 14);
    ctx.restore();
  }
}

function drawLanternStrings(ctx, game) {
  const view = game.view;
  const reach = (view.w / game.cam.zoom) * 0.75 + 200;
  for (const s of game.track.lanternStrings) {
    const mx = (s.x1 + s.x2) / 2, my = (s.y1 + s.y2) / 2;
    if (Math.abs(mx - game.cam.x) > reach || Math.abs(my - game.cam.y) > reach) continue;
    ctx.strokeStyle = 'rgba(30,22,16,0.75)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.quadraticCurveTo(mx, my + 26, s.x2, s.y2);
    ctx.stroke();
    for (let i = 1; i <= 7; i++) {
      const t = i / 8;
      const x = (1 - t) * (1 - t) * s.x1 + 2 * (1 - t) * t * mx + t * t * s.x2;
      const y = (1 - t) * (1 - t) * s.y1 + 2 * (1 - t) * t * (my + 26) + t * t * s.y2;
      const flicker = 0.82 + 0.18 * Math.sin(game.time * 5 + s.phase + i * 1.3);
      const color = LANTERN_COLORS[(i + Math.floor(s.phase)) % LANTERN_COLORS.length];
      ctx.save();
      ctx.globalAlpha = flicker;
      const halo = ctx.createRadialGradient(x, y + 8, 1, x, y + 8, 26);
      halo.addColorStop(0, 'rgba(255,200,100,0.65)');
      halo.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(x, y + 8, 26, 0, 6.29); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(x, y + 8, 7.5, 9.5, 0, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(90,40,10,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(x, y + 8, 4, 9.5, 0, 0, 6.29); ctx.stroke();
      ctx.restore();
    }
  }
}

function drawStartArch(ctx, game) {
  const p = pointAt(game.track, 26, 0);
  if (Math.abs(p.cx - game.cam.x) > 1100 || Math.abs(p.cy - game.cam.y) > 900) return;
  ctx.save();
  ctx.translate(p.cx, p.cy);
  ctx.rotate(p.angle);
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#6b4423';
    ctx.fillRect(-9, side * 108 - 9, 18, 18);
    ctx.fillStyle = '#8a6238';
    ctx.beginPath(); ctx.arc(0, side * 108, 13, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath(); ctx.ellipse(0, side * 108, 8, 10, 0, 0, 6.29); ctx.fill();
  }
  const grad = ctx.createLinearGradient(0, -112, 0, 112);
  grad.addColorStop(0, '#8b2d5e');
  grad.addColorStop(0.5, '#c23a4e');
  grad.addColorStop(1, '#8b2d5e');
  ctx.fillStyle = grad;
  roundRect(ctx, -26, -112, 52, 224, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.save();
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#fff3d6';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SIRKUIT LENTERA', 0, 1);
  ctx.restore();
  ctx.restore();
}

function drawFireflies(ctx, game) {
  ctx.save();
  for (let i = 0; i < 42; i++) {
    const seed = i * 137.5;
    const x = game.cam.x + Math.sin(seed + game.time * 0.23 + i) * 620;
    const y = game.cam.y + Math.cos(seed * 1.7 + game.time * 0.19) * 380;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(game.time * 1.6 + seed));
    ctx.globalAlpha = tw * 0.7;
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}

// ---------- karts ----------

export function drawKart(ctx, kart, time, scale = 1) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  ctx.scale(scale, scale);
  // Shadow.
  ctx.fillStyle = 'rgba(16,20,34,0.38)';
  ctx.beginPath(); ctx.ellipse(7, 10, 34, 24, kart.angle, 0, 6.29); ctx.fill();
  ctx.rotate(kart.angle);

  const boosting = kart.boostT > 0 || kart.starT > 0;
  if (boosting) {
    const flame = 34 + Math.sin(time * 42 + kart.id * 3) * 11 + Math.abs(kart.speed) * 0.05;
    for (const side of [-11, 11]) {
      const grad = ctx.createLinearGradient(-30, side, -30 - flame, side);
      grad.addColorStop(0, 'rgba(255,240,190,0.95)');
      grad.addColorStop(0.35, 'rgba(255,150,50,0.9)');
      grad.addColorStop(1, 'rgba(230,59,46,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-28, side - 7);
      ctx.lineTo(-30 - flame, side);
      ctx.lineTo(-28, side + 7);
      ctx.closePath(); ctx.fill();
    }
  }

  // Wheels with rotating spokes; fronts follow the steering.
  const wheel = (x, y, steer) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(steer);
    ctx.fillStyle = '#191c22';
    roundRect(ctx, -11, -6.5, 22, 13, 5);
    ctx.fill();
    ctx.fillStyle = '#454b57';
    ctx.beginPath(); ctx.arc(0, 0, 5.6, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#c8ccd4';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = kart.wheelSpin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 5, Math.sin(a) * 5);
      ctx.stroke();
    }
    ctx.restore();
  };
  wheel(21, -21, kart.steerVis * 0.45);
  wheel(21, 21, kart.steerVis * 0.45);
  wheel(-20, -22, 0);
  wheel(-20, 22, 0);

  // Body: nose, side pods, cockpit.
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -30, -19, 62, 38, 14);
  ctx.fill();
  const body = ctx.createLinearGradient(0, -19, 0, 19);
  body.addColorStop(0, kart.color);
  body.addColorStop(0.5, kart.color);
  body.addColorStop(1, kart.dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.quadraticCurveTo(34, -15, 16, -17);
  ctx.lineTo(-8, -18);
  ctx.quadraticCurveTo(-26, -18, -28, -8);
  ctx.lineTo(-28, 8);
  ctx.quadraticCurveTo(-26, 18, -8, 18);
  ctx.lineTo(16, 17);
  ctx.quadraticCurveTo(34, 15, 34, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.moveTo(33, 0);
  ctx.quadraticCurveTo(30, -8, 18, -10);
  ctx.lineTo(12, -4);
  ctx.lineTo(12, 4);
  ctx.lineTo(18, 10);
  ctx.quadraticCurveTo(30, 8, 33, 0);
  ctx.closePath();
  ctx.fill();
  // Number roundel on the nose.
  ctx.fillStyle = '#f8f6ef';
  ctx.beginPath(); ctx.arc(21, 0, 8.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#23262e';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.id + 1), 21, 0.5);
  // Rear spoiler + exhausts.
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -38, -22, 9, 44, 4);
  ctx.fill();
  ctx.fillStyle = kart.color;
  roundRect(ctx, -38, -22, 5, 44, 3);
  ctx.fill();
  ctx.fillStyle = '#6a707c';
  for (const side of [-11, 11]) {
    ctx.beginPath(); ctx.arc(-31, side, 4.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#23262e';
    ctx.beginPath(); ctx.arc(-31, side, 2.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#6a707c';
  }
  // Driver: suit, arms to the wheel, helmet with visor.
  ctx.fillStyle = kart.dark;
  ctx.beginPath(); ctx.ellipse(-6, 0, 13, 12, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = kart.color;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-4, side * 8);
    ctx.lineTo(9, side * 7);
    ctx.stroke();
  }
  ctx.strokeStyle = '#23262e';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(11, 0, 7.5, -1.2, 1.2); ctx.stroke();
  const helmetGrad = ctx.createRadialGradient(-9, -5, 2, -6, 0, 13);
  helmetGrad.addColorStop(0, '#ffffff');
  helmetGrad.addColorStop(0.25, kart.helmet);
  helmetGrad.addColorStop(1, kart.dark);
  ctx.fillStyle = helmetGrad;
  ctx.beginPath(); ctx.arc(-6, 0, 11.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(24,30,44,0.92)';
  ctx.beginPath(); ctx.ellipse(0.5, 0, 6, 8.6, 0, -1.25, 1.25); ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.fillRect(-16.5, -2.6, 9, 5.2);

  if (kart.starT > 0) {
    ctx.strokeStyle = `rgba(255,228,94,${0.65 + 0.35 * Math.sin(time * 14)})`;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 40 + Math.sin(time * 10) * 3, 0, 6.29); ctx.stroke();
  }
  if (kart.shield) {
    const grad = ctx.createRadialGradient(0, 0, 18, 0, 0, 46);
    grad.addColorStop(0, 'rgba(255,220,110,0.05)');
    grad.addColorStop(0.8, 'rgba(255,200,80,0.16)');
    grad.addColorStop(1, 'rgba(255,220,110,0.55)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,150,0.8)';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(0, 0, 46, time * 1.4, time * 1.4 + 4.4); ctx.stroke();
  }
  ctx.restore();

  // Spin stars + name tag + player arrow (screen-aligned).
  if (kart.spinT > 0) {
    for (let i = 0; i < 3; i++) {
      const a = time * 9 + (i * Math.PI * 2) / 3;
      drawStar(ctx, kart.x + Math.cos(a) * 24, kart.y - 26 + Math.sin(a) * 7, 7, '#ffd23e');
    }
  }
  if (kart.hideTag) return;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  ctx.scale(scale, scale);
  if (kart.isPlayer) {
    const bob = Math.sin(time * 5) * 4;
    ctx.fillStyle = '#ffd23e';
    ctx.strokeStyle = 'rgba(90,50,0,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -52 + bob);
    ctx.lineTo(-11, -68 + bob);
    ctx.lineTo(11, -68 + bob);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else {
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(kart.name).width + 14;
    ctx.fillStyle = 'rgba(18,20,30,0.55)';
    roundRect(ctx, -w / 2, -58, w, 20, 9);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.textBaseline = 'middle';
    ctx.fillText(kart.name, 0, -47.5);
  }
  ctx.restore();
}

export function drawStar(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Item icons shared by the HUD slot and the title legend.
export function drawItemIcon(ctx, icon, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 40;
  ctx.scale(s, s);
  if (icon === 'flame') {
    const grad = ctx.createLinearGradient(0, 18, 0, -20);
    grad.addColorStop(0, '#e63b2e');
    grad.addColorStop(0.55, '#ff8a2a');
    grad.addColorStop(1, '#ffd23e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.quadraticCurveTo(13, -6, 11, 6);
    ctx.quadraticCurveTo(9, 17, 0, 18);
    ctx.quadraticCurveTo(-9, 17, -11, 6);
    ctx.quadraticCurveTo(-13, -6, 0, -21);
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.quadraticCurveTo(6, 2, 5, 9);
    ctx.quadraticCurveTo(3, 15, 0, 15);
    ctx.quadraticCurveTo(-3, 15, -5, 9);
    ctx.quadraticCurveTo(-6, 2, 0, -6);
    ctx.fill();
  } else if (icon === 'rocket') {
    ctx.rotate(-0.7);
    ctx.fillStyle = '#e63b2e';
    roundRect(ctx, -8, -17, 16, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(-8, -14); ctx.lineTo(0, -26); ctx.lineTo(8, -14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f4f1e8';
    ctx.fillRect(-8, -4, 16, 6);
    ctx.fillStyle = '#ff8a2a';
    ctx.beginPath();
    ctx.moveTo(-6, 13); ctx.lineTo(0, 24); ctx.lineTo(6, 13);
    ctx.closePath(); ctx.fill();
  } else if (icon === 'oil') {
    ctx.fillStyle = '#33241a';
    ctx.beginPath(); ctx.ellipse(0, 8, 17, 10, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#5a4632';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.quadraticCurveTo(11, -4, 10, 4);
    ctx.quadraticCurveTo(8, 13, 0, 13);
    ctx.quadraticCurveTo(-8, 13, -10, 4);
    ctx.quadraticCurveTo(-11, -4, 0, -20);
    ctx.fill();
    ctx.fillStyle = 'rgba(190,150,255,0.55)';
    ctx.beginPath(); ctx.ellipse(-4, 2, 3.4, 6, 0.3, 0, 6.29); ctx.fill();
  } else if (icon === 'shield') {
    const grad = ctx.createLinearGradient(0, -20, 0, 20);
    grad.addColorStop(0, '#ffe9a8');
    grad.addColorStop(1, '#f2a230');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.quadraticCurveTo(15, -14, 15, -2);
    ctx.quadraticCurveTo(15, 12, 0, 20);
    ctx.quadraticCurveTo(-15, 12, -15, -2);
    ctx.quadraticCurveTo(-15, -14, 0, -20);
    ctx.fill();
    ctx.strokeStyle = '#8a5a10';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.fillStyle = '#e63b2e';
    ctx.beginPath(); ctx.ellipse(0, -1, 6.5, 9, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath(); ctx.arc(0, -1, 3, 0, 6.29); ctx.fill();
  } else if (icon === 'star') {
    drawStar(ctx, 0, 0, 20, '#ffe45e');
    ctx.strokeStyle = '#c78a10';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(0, 0, 20.5, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#7a4a10';
    ctx.beginPath(); ctx.arc(-5, -2, 2.2, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(5, -2, 2.2, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#7a4a10';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 2, 5.5, 0.25, Math.PI - 0.25); ctx.stroke();
  }
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
