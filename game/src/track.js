// Ember Bay circuit: a closed-loop harbour track defined by a Catmull-Rom
// spline through hand-placed control points. Pure geometry, no DOM, so the
// race logic and the tests can share it.

export const TRACK_WIDTH = 176; // asphalt width in world units
export const WORLD = { w: 2380, h: 1580 };

// Control points, clockwise from the start/finish straight on the south shore.
// The northern dip (points 5-7) is where the boardwalk shortcut cuts across.
export const CONTROL_POINTS = [
  [700, 1220], [1250, 1260], [1750, 1120], [1980, 820], [1900, 500],
  [1560, 340], [1180, 660], [880, 340], [520, 330], [300, 560],
  [340, 900], [470, 1150],
];

// The boardwalk: a narrow plank shortcut over the northern bay grass.
// Fast surface, but only just wider than a kart, with posts to clip.
export const BOARDWALK = { ax: 1495, ay: 402, bx: 948, by: 392, halfWidth: 40 };

const SAMPLES_PER_SEGMENT = 64;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Build the sampled centerline: points, tangent angle, arc length s, curvature.
export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT);
      samples.push({ x, y, angle: 0, s: 0, curve: 0 });
    }
  }
  const m = samples.length;
  let length = 0;
  for (let i = 0; i < m; i++) {
    const a = samples[i], b = samples[(i + 1) % m];
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  for (let i = 0; i < m; i++) {
    const prev = samples[(i - 6 + m) % m], next = samples[(i + 6) % m];
    let d = next.angle - prev.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    samples[i].curve = d; // signed heading change over ~12 samples
  }
  return { samples, length, width: TRACK_WIDTH };
}

export const TRACK = buildTrack();

// Point + heading at arc length s (wraps), with a lateral offset.
export function pointAt(track, s, lateral = 0) {
  const L = track.length;
  const wrapped = ((s % L) + L) % L;
  const samples = track.samples;
  // Binary search for the sample at or before wrapped.
  let lo = 0, hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const a = samples[lo], b = samples[(lo + 1) % samples.length];
  const segLen = ((b.s - a.s) + L) % L || 1;
  const f = Math.min(1, (wrapped - a.s) / segLen);
  const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
  const angle = a.angle;
  return {
    x: x + Math.cos(angle + Math.PI / 2) * lateral,
    y: y + Math.sin(angle + Math.PI / 2) * lateral,
    angle, index: lo, curve: a.curve,
  };
}

// Nearest centerline sample near a kart's last known index. The window is the
// anti-shortcut rule: progress can only move a little per frame, so cutting
// across the island cannot teleport a kart half a lap ahead, while the
// boardwalk (which rejoins within the window) still counts.
export function nearestSample(track, x, y, lastIndex, back = 20, ahead = 34) {
  const samples = track.samples, m = samples.length;
  let best = lastIndex, bestScore = Infinity, bestDist = Infinity;
  for (let k = -back; k <= ahead; k++) {
    const i = ((lastIndex + k) % m + m) % m;
    const dx = samples[i].x - x, dy = samples[i].y - y;
    const dist = Math.hypot(dx, dy);
    // Continuity penalty: where the circuit folds near itself, a sample from
    // the far side of a bend must be much closer to win over the kart's own
    // stretch of road, or progress would jump without the kart travelling.
    const score = dist + Math.abs(k) * 1.35;
    if (score < bestScore) { bestScore = score; best = i; bestDist = dist; }
  }
  return { index: best, dist: bestDist, s: samples[best].s, angle: samples[best].angle };
}

export function distanceToBoardwalk(x, y) {
  const { ax, ay, bx, by } = BOARDWALK;
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

// What is under a kart: 'road' and 'boardwalk' are fast, 'grass' drags,
// 'sand' drags more, 'water' nearly stops you. distToCenter comes from
// nearestSample; insideIsland is decided by the caller via pointInIsland.
export function surfaceAt(x, y, distToCenter, insideIsland) {
  if (distToCenter <= TRACK_WIDTH / 2) return 'road';
  if (distanceToBoardwalk(x, y) <= BOARDWALK.halfWidth) return 'boardwalk';
  if (distToCenter <= TRACK_WIDTH / 2 + 46) return 'sand';
  return insideIsland ? 'grass' : 'water';
}

// Even-odd test against the centerline polygon (the island interior).
export function pointInIsland(track, x, y) {
  const samples = track.samples;
  let inside = false;
  for (let i = 0, j = samples.length - 1; i < samples.length; j = i++) {
    const xi = samples[i].x, yi = samples[i].y;
    const xj = samples[j].x, yj = samples[j].y;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const SURFACE_GRIP = { road: 1, boardwalk: 0.92, sand: 0.55, grass: 0.62, water: 0.3 };
export const SURFACE_TOP_SPEED = { road: 1, boardwalk: 1, sand: 0.52, grass: 0.58, water: 0.34 };

// Item box rows: arc-length fractions around the lap, four boxes across.
export const ITEM_ROWS = [0.14, 0.38, 0.62, 0.86];
export function itemBoxPositions(track) {
  const boxes = [];
  for (const frac of ITEM_ROWS) {
    for (const lateral of [-58, -20, 20, 58]) {
      const p = pointAt(track, frac * track.length, lateral);
      boxes.push({ x: p.x, y: p.y, angle: p.angle, active: true, respawn: 0 });
    }
  }
  return boxes;
}

// Boost pads on the two fast straights: drive over for a free burst.
export const BOOST_PADS = [0.045, 0.52];
export function boostPadPositions(track) {
  return BOOST_PADS.map((frac) => {
    const p = pointAt(track, frac * track.length, 0);
    return { x: p.x, y: p.y, angle: p.angle };
  });
}
