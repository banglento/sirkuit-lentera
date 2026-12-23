// Sirkuit Lentera track geometry: a closed Catmull-Rom loop with a hairpin,
// an S-curve, a narrow lantern bridge over the lake and a dirt shortcut apron.
// Everything the physics and the renderer need is precomputed here: centreline
// samples with tangents, normals, arc length, curvature and road half-width,
// plus the seeded festival decoration that render.js paints once.

import { makeRng, clamp } from './rng.js';

// Centreline control points, clockwise from the start straight (bottom).
const CONTROL = [
  [620, 1620], [1250, 1670], [1850, 1600], [2280, 1390],
  [2430, 1040], [2210, 760], [2390, 470], [2140, 250],
  [1810, 225], [1610, 430], [1700, 730], [1420, 1010],
  [1060, 950], [830, 1140], [880, 1430],
];

export const WORLD = { x: -260, y: -240, w: 3260, h: 2260 };
export const LAKE = { x: 600, y: 1300, rx: 320, ry: 225 };
const BASE_HALF_W = 80;
const SAMPLES_PER_SEGMENT = 44;

// Dirt shortcut apron on the inside of the top hairpin: slower than asphalt,
// much faster than grass, so cutting the hairpin with a boost is a real line.
const SHORTCUT = [
  [1960, 330], [1760, 320], [1660, 470], [1740, 640],
  [1860, 560], [1900, 430],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function inLake(x, y, grow = 0) {
  const dx = (x - LAKE.x) / (LAKE.rx + grow);
  const dy = (y - LAKE.y) / (LAKE.ry + grow);
  return dx * dx + dy * dy < 1;
}

function inPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function buildTrack(seed) {
  const n = CONTROL.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      raw.push(catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT));
    }
  }
  const count = raw.length;
  const points = [];
  let length = 0;
  for (let i = 0; i < count; i++) {
    const [x, y] = raw[i];
    const [px, py] = raw[(i - 1 + count) % count];
    const [qx, qy] = raw[(i + 1) % count];
    let tx = qx - px, ty = qy - py;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    points.push({ x, y, tx, ty, nx: -ty, ny: tx, s: 0, halfW: BASE_HALF_W, bridge: false, curv: 0 });
  }
  // Arc length from consecutive samples (closed loop).
  length = 0;
  for (let i = 0; i < count; i++) {
    points[i].s = length;
    const a = points[i], b = points[(i + 1) % count];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  // Curvature (signed turn rate) smoothed, and bridge narrowing over the lake.
  for (let i = 0; i < count; i++) {
    const a = points[(i - 6 + count) % count], b = points[(i + 6) % count];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    points[i].curv = Math.atan2(cross, dot);
    points[i].bridge = inLake(points[i].x, points[i].y, 30);
  }
  for (let i = 0; i < count; i++) {
    // Smooth the bridge width so the road pinches gradually onto the planks.
    let near = 0;
    for (let k = -14; k <= 14; k++) if (points[(i + k + count) % count].bridge) near++;
    const f = near / 29;
    points[i].halfW = BASE_HALF_W * (1 - 0.34 * Math.min(1, f * 1.6));
  }

  // Rotate the sample ring so s = 0 is the start line on the bottom
  // straight (near x=1250), with the grid behind it on flat road.
  let startIdx = 0, startDist = Infinity;
  for (let i = 0; i < count; i++) {
    const d = Math.hypot(points[i].x - 1250, points[i].y - 1665);
    if (d < startDist) { startDist = d; startIdx = i; }
  }
  const rotated = points.slice(startIdx).concat(points.slice(0, startIdx));
  length = 0;
  for (let i = 0; i < count; i++) {
    rotated[i].s = length;
    const a = rotated[i], b = rotated[(i + 1) % count];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }

  const track = {
    points: rotated, length, count,
    shortcut: SHORTCUT,
    lake: LAKE,
    startS: 0,
    decor: null, itemRows: [], boostPads: [], lanternStrings: [],
  };
  placeFeatures(track);
  track.decor = scatterDecor(track, seed);
  return track;
}

// Item rows, boost pads and lantern strings at fixed fractions of the lap.
function placeFeatures(track) {
  const L = track.length;
  for (const frac of [0.16, 0.40, 0.63, 0.86]) {
    const row = [];
    for (const lat of [-52, -26, 0, 26, 52]) {
      const p = pointAt(track, frac * L, lat);
      row.push({ x: p.x, y: p.y, s: frac * L, lat, active: true, respawnT: 0, phase: (frac * 40 + lat) % 6.28 });
    }
    track.itemRows.push(row);
  }
  for (const [frac, lat] of [[0.055, -38], [0.055, 38], [0.52, 0], [0.745, -34], [0.745, 34], [0.955, 0]]) {
    const p = pointAt(track, frac * L, lat);
    track.boostPads.push({ x: p.x, y: p.y, angle: p.angle, s: frac * L, lat });
  }
  for (let frac = 0.02; frac < 1; frac += 0.045) {
    const a = pointAt(track, frac * L, -118);
    const b = pointAt(track, frac * L, 118);
    track.lanternStrings.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, phase: frac * 90 });
  }
}

// Position + heading at arc length s (wraps) and lateral offset from centre.
export function pointAt(track, s, lateral = 0) {
  const L = track.length;
  const wrapped = ((s % L) + L) % L;
  const pts = track.points;
  // Binary search for the sample at or before wrapped.
  let lo = 0, hi = track.count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const a = pts[lo], b = pts[(lo + 1) % track.count];
  const segLen = ((b.s - a.s) + L) % L || 1;
  const t = clamp((wrapped - a.s) / segLen, 0, 1);
  const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
  const tx = a.tx + (b.tx - a.tx) * t, ty = a.ty + (b.ty - a.ty) * t;
  const tl = Math.hypot(tx, ty) || 1;
  const nx = -ty / tl, ny = tx / tl;
  return {
    x: x + nx * lateral, y: y + ny * lateral,
    cx: x, cy: y, nx, ny, tx: tx / tl, ty: ty / tl,
    angle: Math.atan2(ty, tx),
    halfW: a.halfW + (b.halfW - a.halfW) * t,
    bridge: a.bridge || b.bridge,
    idx: lo,
  };
}

// Nearest centreline sample near a hint index: returns arc length, signed
// lateral offset (positive = left of travel) and the sample itself.
export function queryTrack(track, x, y, hint = -1) {
  const pts = track.points, count = track.count;
  let best = -1, bestD = Infinity;
  if (hint >= 0) {
    for (let k = -70; k <= 70; k++) {
      const i = (hint + k + count) % count;
      const dx = x - pts[i].x, dy = y - pts[i].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  } else {
    for (let i = 0; i < count; i += 2) {
      const dx = x - pts[i].x, dy = y - pts[i].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    for (let k = -3; k <= 3; k++) {
      const i = (best + k + count) % count;
      const dx = x - pts[i].x, dy = y - pts[i].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  const p = pts[best];
  const dx = x - p.x, dy = y - p.y;
  const lateral = dx * p.nx + dy * p.ny;
  const along = dx * p.tx + dy * p.ty;
  return { idx: best, s: p.s + along, lateral, dist: Math.sqrt(bestD), point: p };
}

// What a kart is driving on at (x, y) given its track query.
export function surfaceAt(track, x, y, q) {
  if (Math.abs(q.lateral) <= q.point.halfW) return q.point.bridge ? 'bridge' : 'road';
  if (inPolygon(x, y, track.shortcut)) return 'dirt';
  if (inLake(x, y, -6)) return 'water';
  return 'grass';
}

function distToTrack(track, x, y) {
  let best = Infinity;
  for (let i = 0; i < track.count; i += 4) {
    const p = track.points[i];
    const d = Math.hypot(x - p.x, y - p.y) - p.halfW;
    if (d < best) best = d;
  }
  return best;
}

// Seeded festival scenery, kept clear of the road and the lake.
function scatterDecor(track, seed) {
  const rng = makeRng(seed ^ 0x51ab3);
  const trees = [], flowers = [], rocks = [], tents = [], stalls = [], lamps = [];
  let guard = 0;
  while (trees.length < 150 && guard++ < 4000) {
    const x = rng.range(WORLD.x + 60, WORLD.x + WORLD.w - 60);
    const y = rng.range(WORLD.y + 60, WORLD.y + WORLD.h - 60);
    if (distToTrack(track, x, y) < 46 || inLake(x, y, 26) || inPolygon(x, y, track.shortcut)) continue;
    trees.push({ x, y, r: rng.range(26, 52), hue: rng.next(), phase: rng.range(0, 6.28) });
  }
  guard = 0;
  while (flowers.length < 260 && guard++ < 3000) {
    const x = rng.range(WORLD.x + 40, WORLD.x + WORLD.w - 40);
    const y = rng.range(WORLD.y + 40, WORLD.y + WORLD.h - 40);
    if (distToTrack(track, x, y) < 14 || inLake(x, y, 4)) continue;
    flowers.push({ x, y, c: rng.int(0, 4), r: rng.range(2.5, 5) });
  }
  guard = 0;
  while (rocks.length < 46 && guard++ < 1500) {
    const x = rng.range(WORLD.x + 60, WORLD.x + WORLD.w - 60);
    const y = rng.range(WORLD.y + 60, WORLD.y + WORLD.h - 60);
    if (distToTrack(track, x, y) < 30 || inLake(x, y, -10)) continue;
    rocks.push({ x, y, r: rng.range(9, 24), rot: rng.range(0, 6.28) });
  }
  // Festival tents and food stalls clustered by the start straight + infield.
  const tentSpots = [[420, 1420], [520, 1480], [1500, 1420], [1620, 1460], [1180, 760], [1300, 700], [2050, 1180], [2160, 1240]];
  for (const [x, y] of tentSpots) {
    if (distToTrack(track, x, y) > 60) tents.push({ x, y, r: rng.range(52, 70), c: rng.int(0, 3), rot: rng.range(0, 6.28) });
  }
  const stallSpots = [[700, 1440], [900, 1460], [1100, 1440], [1900, 1380], [1000, 780], [1960, 900]];
  for (const [x, y] of stallSpots) {
    if (distToTrack(track, x, y) > 44) stalls.push({ x, y, c: rng.int(0, 4), rot: rng.range(-0.4, 0.4) });
  }
  // Lantern poles hugging the road, alternating sides.
  for (let frac = 0.012; frac < 1; frac += 0.024) {
    const side = Math.round(frac * 1000) % 2 === 0 ? 1 : -1;
    const p = pointAt(track, frac * track.length, side * 104);
    if (!inLake(p.x, p.y, 0)) lamps.push({ x: p.x, y: p.y, phase: rng.range(0, 6.28), c: rng.int(0, 3) });
  }
  return { trees, flowers, rocks, tents, stalls, lamps };
}
