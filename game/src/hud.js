// Screens and HUD: title with kart-colour picker, countdown, position/lap/
// timer, live leaderboard, minimap, speedometer, item slot, pause and the
// podium results. All drawn on the game canvas in screen space.

import { clamp, formatTime } from './rng.js';
import { RACERS } from './kart.js';
import { ITEMS } from './items.js';
import { drawKart, drawItemIcon, drawStar, roundRect } from './render.js';

const FONT = 'system-ui, "Segoe UI", sans-serif';

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(18,20,34,${alpha})`;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,120,0.35)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#fff3d6', align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawHUD(ctx, game, view) {
  const player = game.player;
  // Position, big top-left.
  panel(ctx, 18, 16, 158, 92);
  const posColor = player.position === 1 ? '#ffd23e' : '#fff3d6';
  text(ctx, String(player.position), 44, 64, 62, posColor, 'left');
  const wPos = ctx.measureText(String(player.position)).width;
  text(ctx, '/ 8', 50 + wPos, 78, 30, 'rgba(255,243,214,0.75)');
  text(ctx, 'POSISI', 36, 30, 15, 'rgba(255,210,120,0.9)');

  // Lap + race timer top-centre.
  panel(ctx, view.w / 2 - 150, 16, 300, 66);
  text(ctx, `LAP ${clamp(player.lap, 1, 3)}/3`, view.w / 2 - 132, 40, 30, '#fff3d6');
  text(ctx, formatTime(game.raceTime), view.w / 2 + 132, 40, 28, '#ffd23e', 'right');
  if (player.bestLap < Infinity) {
    text(ctx, `Terbaik ${formatTime(player.bestLap)}`, view.w / 2, 68, 15, 'rgba(255,243,214,0.8)', 'center', '600');
  }

  drawLeaderboard(ctx, game, view);
  drawMinimap(ctx, game, view);
  drawSpeedometer(ctx, game, view);
  drawItemSlot(ctx, game, view);

  if (game.message && game.messageT > 0) {
    const scale = 1 + Math.max(0, game.messageT - 1.7) * 0.9;
    ctx.save();
    ctx.translate(view.w / 2, view.h * 0.30);
    ctx.scale(scale, scale);
    ctx.font = `900 54px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(40,16,40,0.85)';
    ctx.strokeText(game.message, 0, 0);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(game.message, 0, 0);
    ctx.restore();
  }
  if (player.offTrack && game.state === 'race' && !player.finished) {
    text(ctx, 'Di luar lintasan!', view.w / 2, view.h - 42, 21, '#ffb84d', 'center');
  }
  if (game.muted) text(ctx, 'Suara mati (M)', view.w - 20, view.h - 22, 15, 'rgba(255,243,214,0.7)', 'right', '600');
}

function drawLeaderboard(ctx, game, view) {
  const x = view.w - 196, y = 16;
  panel(ctx, x, y, 178, 8 * 27 + 34);
  text(ctx, 'KLASEMEN', x + 14, y + 18, 15, 'rgba(255,210,120,0.9)');
  game.standings.forEach((kart, i) => {
    const rowY = y + 44 + i * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,62,0.22)';
      roundRect(ctx, x + 6, rowY - 12, 166, 24, 7);
      ctx.fill();
    }
    text(ctx, `${i + 1}.`, x + 14, rowY, 17, i === 0 ? '#ffd23e' : '#fff3d6');
    ctx.fillStyle = kart.color;
    roundRect(ctx, x + 42, rowY - 8, 17, 16, 4);
    ctx.fill();
    text(ctx, kart.name, x + 66, rowY, 17, kart.isPlayer ? '#ffd23e' : '#fff3d6');
    if (kart.finished) text(ctx, 'FINIS', x + 166, rowY, 12, '#7be495', 'right');
    else if (kart.item) drawItemIcon(ctx, ITEMS[kart.item].icon, x + 158, rowY, 19);
  });
}

function drawMinimap(ctx, game, view) {
  const w = 238, h = 168, x = 18, y = view.h - h - 18;
  panel(ctx, x, y, w, h, 0.55);
  const pts = game.track.points;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scale = Math.min((w - 26) / (maxX - minX), (h - 26) / (maxY - minY));
  const ox = x + (w - (maxX - minX) * scale) / 2;
  const oy = y + (h - (maxY - minY) * scale) / 2;
  const mx = (px) => ox + (px - minX) * scale;
  const my = (py) => oy + (py - minY) * scale;
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(mx(p.x), my(p.y)) : ctx.lineTo(mx(p.x), my(p.y))));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(20,22,34,0.9)';
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.strokeStyle = '#e8e2d2';
  ctx.lineWidth = 6.5;
  ctx.stroke();
  // Start line tick.
  const s0 = pts[0];
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(mx(s0.x) - 3, my(s0.y) - 7, 6, 14);
  for (const kart of game.karts) {
    if (kart.isPlayer) continue;
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(mx(kart.x), my(kart.y), 5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  const p = game.player;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(mx(p.x), my(p.y), 8.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = p.color;
  ctx.beginPath(); ctx.arc(mx(p.x), my(p.y), 6, 0, 6.29); ctx.fill();
}

function drawSpeedometer(ctx, game, view) {
  const cx = view.w - 104, cy = view.h - 96, r = 74;
  panel(ctx, cx - r - 12, cy - r - 16, (r + 12) * 2, r + 86, 0.5);
  const speed01 = clamp(Math.abs(game.player.speed) / 628, 0, 1);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,243,214,0.18)';
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, Math.PI * 0.78, Math.PI * 2.22); ctx.stroke();
  const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  grad.addColorStop(0, '#37c24d');
  grad.addColorStop(0.6, '#ffd23e');
  grad.addColorStop(1, '#e63b2e');
  ctx.strokeStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 12, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * speed01));
  ctx.stroke();
  const kmh = Math.round(Math.abs(game.player.speed) * 0.32);
  text(ctx, String(kmh), cx, cy + 6, 44, '#fff3d6', 'center');
  text(ctx, 'km/jam', cx, cy + 36, 15, 'rgba(255,243,214,0.75)', 'center', '600');
  if (game.player.boostT > 0 || game.player.starT > 0) {
    text(ctx, 'BOOST!', cx, cy - 42, 19, '#ffb84d', 'center');
  }
}

function drawItemSlot(ctx, game, view) {
  const player = game.player;
  const x = view.w - 330, y = view.h - 118, size = 92;
  panel(ctx, x, y, size, size, 0.62);
  text(ctx, 'ITEM [E]', x + size / 2, y + 15, 13, 'rgba(255,210,120,0.9)', 'center');
  if (player.itemRouletteT > 0) {
    const icons = ['flame', 'rocket', 'oil', 'shield', 'star'];
    const idx = Math.floor(game.time * 14) % icons.length;
    drawItemIcon(ctx, icons[idx], x + size / 2, y + 56, 46);
  } else if (player.item) {
    const pulse = 1 + Math.sin(game.time * 6) * 0.06;
    drawItemIcon(ctx, ITEMS[player.item].icon, x + size / 2, y + 54, 48 * pulse);
    text(ctx, ITEMS[player.item].name, x + size / 2, y + size - 4, 13.5, '#fff3d6', 'center');
  } else {
    text(ctx, '?', x + size / 2, y + 56, 40, 'rgba(255,243,214,0.35)', 'center');
  }
  if (player.shield) text(ctx, 'Perisai aktif', x + size / 2, y - 14, 15, '#ffd23e', 'center');
  if (player.starT > 0) text(ctx, `Bintang ${player.starT.toFixed(1)} dtk`, x + size / 2, y - 14, 15, '#ffe45e', 'center');
}

export function drawCountdown(ctx, game, view) {
  const t = game.countdownT;
  const label = t > 0.55 ? String(Math.ceil(t - 0.55)) : 'GO!';
  const frac = t > 0.55 ? 1 - ((t - 0.55) % 1) : 1;
  const scale = 1 + Math.max(0, frac - 0.75) * 1.6;
  ctx.save();
  ctx.translate(view.w / 2, view.h * 0.36);
  ctx.scale(scale, scale);
  ctx.font = `900 ${label === 'GO!' ? 104 : 138}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(40,16,40,0.88)';
  ctx.strokeText(label, 0, 0);
  ctx.fillStyle = label === 'GO!' ? '#7be495' : '#ffd23e';
  ctx.fillText(label, 0, 0);
  ctx.restore();
  if (game.shotBanner) drawShotBanner(ctx, view);
}

function drawShotBanner(ctx, view) {
  ctx.save();
  ctx.translate(view.w / 2, 124);
  const grad = ctx.createLinearGradient(-330, 0, 330, 0);
  grad.addColorStop(0, 'rgba(139,45,94,0)');
  grad.addColorStop(0.18, 'rgba(139,45,94,0.92)');
  grad.addColorStop(0.82, 'rgba(194,58,78,0.92)');
  grad.addColorStop(1, 'rgba(194,58,78,0)');
  ctx.fillStyle = grad;
  roundRect(ctx, -340, -34, 680, 68, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,62,0.85)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  text(ctx, '🏮 SIRKUIT LENTERA 🏮', 0, -6, 40, '#fff3d6', 'center');
  text(ctx, 'Balap kart festival senja · 8 pembalap · 3 lap', 0, 22, 16.5, '#ffe9a8', 'center', '600');
  ctx.restore();
}

// Title screen: returns clickable regions for the main loop.
export function drawTitle(ctx, game, view, mouse) {
  const grad = ctx.createLinearGradient(0, 0, 0, view.h);
  grad.addColorStop(0, 'rgba(36,20,64,0.42)');
  grad.addColorStop(0.55, 'rgba(36,20,64,0.18)');
  grad.addColorStop(1, 'rgba(24,14,44,0.62)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, view.w, view.h);

  // Lantern row across the top.
  for (let i = 0; i < 13; i++) {
    const x = 70 + i * ((view.w - 140) / 12);
    const y = 44 + Math.sin(i * 1.2 + game.time * 1.6) * 7;
    const colors = ['#ffb84d', '#ff6b4a', '#ffd23e', '#ff8fb2'];
    const halo = ctx.createRadialGradient(x, y, 2, x, y, 38);
    halo.addColorStop(0, 'rgba(255,200,100,0.55)');
    halo.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, 38, 0, 6.29); ctx.fill();
    ctx.fillStyle = colors[i % 4];
    ctx.beginPath(); ctx.ellipse(x, y, 13, 16, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,10,0.6)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(x, y, 7, 16, 0, 0, 6.29); ctx.stroke();
  }

  ctx.save();
  ctx.translate(view.w / 2, 148);
  ctx.font = `900 92px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 13;
  ctx.strokeStyle = 'rgba(52,18,54,0.92)';
  ctx.strokeText('SIRKUIT LENTERA', 0, 0);
  const titleGrad = ctx.createLinearGradient(0, -46, 0, 46);
  titleGrad.addColorStop(0, '#fff3c4');
  titleGrad.addColorStop(0.55, '#ffd23e');
  titleGrad.addColorStop(1, '#ff8a2a');
  ctx.fillStyle = titleGrad;
  ctx.fillText('SIRKUIT LENTERA', 0, 0);
  ctx.restore();
  text(ctx, 'Balap kart di festival lentera senja — drift, boost, dan kembang api!', view.w / 2, 212, 23, '#ffe9a8', 'center', '600');

  // Colour picker.
  panel(ctx, view.w / 2 - 330, 248, 660, 128, 0.58);
  text(ctx, 'PILIH WARNA KARTMU (klik)', view.w / 2, 272, 16, 'rgba(255,210,120,0.95)', 'center');
  const swatches = [];
  RACERS.forEach((def, i) => {
    const x = view.w / 2 - 280 + i * 80;
    const y = 330;
    const selected = game.playerColorIdx === i;
    const hover = Math.hypot(mouse.x - x, mouse.y - y) < 34;
    ctx.fillStyle = def.color;
    ctx.beginPath(); ctx.arc(x, y, selected ? 31 : 27, 0, 6.29); ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23e' : hover ? '#ffffff' : 'rgba(0,0,0,0.45)';
    ctx.lineWidth = selected ? 5 : 2.5;
    ctx.stroke();
    ctx.fillStyle = def.helmet;
    ctx.beginPath(); ctx.arc(x, y, 11, 0, 6.29); ctx.fill();
    swatches.push({ x, y, r: 34, idx: i });
  });

  // Start button.
  const btn = { x: view.w / 2 - 170, y: 402, w: 340, h: 72 };
  const hoverBtn = mouse.x >= btn.x && mouse.x <= btn.x + btn.w && mouse.y >= btn.y && mouse.y <= btn.y + btn.h;
  const btnGrad = ctx.createLinearGradient(0, btn.y, 0, btn.y + btn.h);
  btnGrad.addColorStop(0, hoverBtn ? '#ffb84d' : '#ff8a2a');
  btnGrad.addColorStop(1, hoverBtn ? '#f2762e' : '#e63b2e');
  ctx.fillStyle = btnGrad;
  roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 20);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, '🏁  MULAI BALAPAN', view.w / 2, btn.y + btn.h / 2 + 1, 32, '#ffffff', 'center');
  text(ctx, 'atau tekan Enter', view.w / 2, btn.y + btn.h + 24, 16, 'rgba(255,243,214,0.85)', 'center', '600');

  // Controls + item legend.
  panel(ctx, 36, view.h - 212, 560, 176, 0.58);
  text(ctx, 'CARA MAIN', 60, view.h - 184, 17, 'rgba(255,210,120,0.95)');
  const lines = [
    'WASD / Panah — gas, rem, belok',
    'Shift / Spasi + belok — drift (lepas = mini-turbo)',
    'E / Klik — pakai item · P jeda · R ulang · M suara',
    'Ambil kotak ? untuk item. Finis 3 lap duluan!',
    'Jalan pintas tanah di hairpin atas — licin tapi cepat.',
  ];
  lines.forEach((line, i) => text(ctx, line, 60, view.h - 152 + i * 25, 17.5, '#fff3d6', 'left', '600'));

  panel(ctx, view.w - 596, view.h - 212, 560, 176, 0.58);
  text(ctx, 'ITEM FESTIVAL', view.w - 572, view.h - 184, 17, 'rgba(255,210,120,0.95)');
  Object.values(ITEMS).forEach((item, i) => {
    const y = view.h - 152 + i * 25;
    drawItemIcon(ctx, item.icon, view.w - 552, y, 24);
    const desc = {
      'Boost Lentera': 'semburan api, ngebut!',
      'Kembang Api': 'roket lurus, lawan berputar',
      'Minyak Kelapa': 'tumpahan licin di belakang',
      'Perisai Lentera': 'menangkis satu serangan',
      'Bintang Senja': 'kebal + cepat sesaat',
    }[item.name];
    text(ctx, `${item.name} — ${desc}`, view.w - 528, y, 17, '#fff3d6', 'left', '600');
  });

  return { startButton: btn, swatches };
}

export function drawPause(ctx, view) {
  ctx.fillStyle = 'rgba(18,14,36,0.62)';
  ctx.fillRect(0, 0, view.w, view.h);
  text(ctx, 'JEDA', view.w / 2, view.h / 2 - 52, 64, '#ffd23e', 'center');
  text(ctx, 'P / Esc — lanjut · R — ulang balapan', view.w / 2, view.h / 2 + 14, 23, '#fff3d6', 'center', '600');
  text(ctx, 'WASD/Panah nyetir · Shift drift · E item · M suara', view.w / 2, view.h / 2 + 52, 19, 'rgba(255,243,214,0.8)', 'center', '600');
}

// Podium + full results. Returns clickable regions.
export function drawPodium(ctx, game, view, mouse) {
  const grad = ctx.createLinearGradient(0, 0, 0, view.h);
  grad.addColorStop(0, 'rgba(52,24,72,0.55)');
  grad.addColorStop(1, 'rgba(24,14,44,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, view.w, view.h);

  const playerPos = game.player.position;
  const headline = playerPos === 1 ? '🏆 KAMU JUARA!' : `FINIS POSISI ${playerPos}`;
  ctx.save();
  ctx.translate(view.w / 2, 74);
  ctx.font = `900 62px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(52,18,54,0.9)';
  ctx.strokeText(headline, 0, 0);
  ctx.fillStyle = playerPos === 1 ? '#ffd23e' : '#fff3d6';
  ctx.fillText(headline, 0, 0);
  ctx.restore();
  text(ctx, `Waktumu ${formatTime(game.player.finishTime)} · Lap terbaik ${formatTime(game.player.bestLap)}`,
    view.w / 2, 126, 21, '#ffe9a8', 'center', '600');

  // Podium blocks with the top three karts.
  const order = [1, 0, 2]; // visual: 2nd, 1st, 3rd
  const heights = [150, 205, 112];
  const baseY = 468;
  order.forEach((rank, slot) => {
    const kart = game.standings[rank];
    if (!kart) return;
    const cx = view.w / 2 + (slot - 1) * 218;
    const h = heights[slot];
    const blockGrad = ctx.createLinearGradient(0, baseY - h, 0, baseY);
    blockGrad.addColorStop(0, rank === 0 ? '#f2c230' : rank === 1 ? '#c8ccd4' : '#c47b42');
    blockGrad.addColorStop(1, rank === 0 ? '#b8860b' : rank === 1 ? '#7d838e' : '#7a4a24');
    ctx.fillStyle = blockGrad;
    roundRect(ctx, cx - 92, baseY - h, 184, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    text(ctx, String(rank + 1), cx, baseY - h / 2 + 8, 74, 'rgba(255,255,255,0.92)', 'center');
    const display = { ...kart, x: cx, y: baseY - h - 44, angle: -Math.PI / 2, steerVis: 0, boostT: 0, starT: 0, shield: false, spinT: 0, hideTag: true };
    drawKart(ctx, display, game.time, 1.55);
    if (rank === 0) {
      drawStar(ctx, cx - 58, baseY - h - 108, 15, '#ffd23e');
      drawStar(ctx, cx + 58, baseY - h - 108, 15, '#ffd23e');
    }
    text(ctx, kart.name, cx, baseY + 24, 24, kart.isPlayer ? '#ffd23e' : '#fff3d6', 'center');
    text(ctx, formatTime(kart.finishTime), cx, baseY + 52, 18, 'rgba(255,243,214,0.85)', 'center', '600');
  });

  // Full standings table on the right.
  const tx = view.w - 330, ty = 168;
  panel(ctx, tx, ty, 294, 8 * 34 + 44, 0.66);
  text(ctx, 'HASIL AKHIR — 3 LAP', tx + 18, ty + 24, 16, 'rgba(255,210,120,0.95)');
  game.standings.forEach((kart, i) => {
    const rowY = ty + 58 + i * 34;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,62,0.22)';
      roundRect(ctx, tx + 8, rowY - 15, 278, 30, 8);
      ctx.fill();
    }
    text(ctx, `${i + 1}.`, tx + 20, rowY, 19, i === 0 ? '#ffd23e' : '#fff3d6');
    ctx.fillStyle = kart.color;
    roundRect(ctx, tx + 54, rowY - 9, 19, 18, 5);
    ctx.fill();
    text(ctx, kart.name, tx + 82, rowY, 19, kart.isPlayer ? '#ffd23e' : '#fff3d6');
    text(ctx, formatTime(kart.finishTime), tx + 276, rowY, 18, '#ffe9a8', 'right', '600');
  });

  const btn = { x: view.w / 2 - 180, y: view.h - 92, w: 360, h: 64 };
  const hoverBtn = mouse.x >= btn.x && mouse.x <= btn.x + btn.w && mouse.y >= btn.y && mouse.y <= btn.y + btn.h;
  const btnGrad = ctx.createLinearGradient(0, btn.y, 0, btn.y + btn.h);
  btnGrad.addColorStop(0, hoverBtn ? '#ffb84d' : '#ff8a2a');
  btnGrad.addColorStop(1, hoverBtn ? '#f2762e' : '#e63b2e');
  ctx.fillStyle = btnGrad;
  roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 18);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, '🔁 BALAPAN LAGI (Enter)', view.w / 2, btn.y + btn.h / 2 + 1, 27, '#ffffff', 'center');
  return { againButton: btn };
}
