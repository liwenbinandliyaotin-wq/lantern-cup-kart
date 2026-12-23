// Race simulation for Lantern Cup Kart: kart physics with drifting, seven AI
// rivals, pickup items, lap counting and live ranking. Pure logic, no DOM:
// main.js feeds it input and render.js draws the state it produces.

import {
  TRACK, pointAt, nearestSample, surfaceAt, pointInIsland,
  SURFACE_GRIP, SURFACE_TOP_SPEED, itemBoxPositions, boostPadPositions,
} from './track.js';

export const LAPS = 4;
export const MAX_SPEED = 345; // world units per second on asphalt

export const RACERS = [
  { name: 'You', color: '#ffb02e', accent: '#7a3b00', skill: 1 },
  { name: 'Pip', color: '#39c2d7', accent: '#0b4a56', skill: 0.978 },
  { name: 'Marlow', color: '#e5484d', accent: '#5c1214', skill: 1.0028 },
  { name: 'Sable', color: '#8e6fd8', accent: '#33205e', skill: 0.988 },
  { name: 'Juno', color: '#3fae6a', accent: '#123f24', skill: 0.968 },
  { name: 'Otis', color: '#f2f0e6', accent: '#8a6d1f', skill: 0.958 },
  { name: 'Vera', color: '#ef7fb1', accent: '#6e2144', skill: 1.002 },
  { name: 'Bram', color: '#4a7ddb', accent: '#16294d', skill: 0.95 },
];

export const ITEMS = {
  boost: { name: 'Ember Boost', blurb: 'A burst of lantern fire' },
  shield: { name: 'Tide Shield', blurb: 'Blocks one hit' },
  oil: { name: 'Oil Slick', blurb: 'Drop it behind you' },
  spark: { name: 'Spark Shell', blurb: 'Homes on the kart ahead' },
};

// Small deterministic RNG so races (and screenshot poses) are reproducible.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function makeKart(def, id, gridSlot, track) {
  const row = Math.floor(gridSlot / 2);
  const lateral = gridSlot % 2 === 0 ? -44 : 44;
  const s = -52 - row * 68 - (gridSlot % 2) * 15; // staggered, slot order = grid order
  const p = pointAt(track, s, lateral);
  return {
    id, name: def.name, color: def.color, accent: def.accent, skill: def.skill,
    isPlayer: id === 0,
    x: p.x, y: p.y, angle: p.angle, vx: 0, vy: 0, speed: 0,
    sampleIdx: p.index, prevS: ((s % track.length) + track.length) % track.length,
    physS: ((s % track.length) + track.length) % track.length, trackAngle: p.angle,
    wasBoardwalk: false,
    totalProgress: s, lap: 1, position: gridSlot + 1,
    lapStart: 0, lastLap: null, bestLap: null, lapsDone: 0,
    finished: false, finishTime: null,
    item: null, boostT: 0, shieldT: 0, spinT: 0, spinDir: 1,
    drifting: false, driftCharge: 0, driftDir: 0, wasDrifting: false,
    surface: 'road', speedFactor: 1, padCooldown: 0, hitCooldown: 0,
    lateralPref: (id % 3 - 1) * 34, aiItemTimer: 0, aiWobble: id * 1.7,
  };
}

// Player starts 6th on the grid: a pack to chase, a fair fight to the front.
const GRID_ORDER = [3, 6, 2, 4, 1, 0, 7, 5]; // racer ids by grid slot

export function createRace(seed = 1) {
  const rng = mulberry32(seed);
  const karts = RACERS.map((def, id) => makeKart(def, id, GRID_ORDER.indexOf(id), TRACK));
  const state = {
    track: TRACK, karts, rng, time: 0, events: [],
    boxes: itemBoxPositions(TRACK),
    pads: boostPadPositions(TRACK),
    oils: [], shells: [], particles: [],
    player: karts[0], finishedCount: 0,
  };
  rankKarts(state);
  return state;
}

// Comeback-weighted item roll: leaders defend, trailers get the fireworks.
export function rollItem(position, rng) {
  const table = position <= 2
    ? [['oil', 4], ['shield', 3], ['boost', 2], ['spark', 1]]
    : position <= 5
      ? [['boost', 3], ['spark', 3], ['shield', 2], ['oil', 2]]
      : [['boost', 4], ['spark', 4], ['shield', 1], ['oil', 1]];
  const total = table.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng() * total;
  for (const [item, w] of table) { roll -= w; if (roll <= 0) return item; }
  return 'boost';
}

export function applyHit(state, kart, source) {
  if (kart.finished || kart.hitCooldown > 0) return false;
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    kart.hitCooldown = 1;
    state.events.push({ type: 'shieldBlock', kartId: kart.id, source });
    return false;
  }
  kart.spinT = 1.15;
  kart.spinDir = kart.id % 2 === 0 ? 1 : -1;
  kart.boostT = 0;
  kart.hitCooldown = 1.4;
  state.events.push({ type: 'hit', kartId: kart.id, source });
  return true;
}

export function useItem(state, kart) {
  if (!kart.item || kart.spinT > 0 || kart.finished) return false;
  const item = kart.item;
  kart.item = null;
  if (item === 'boost') {
    kart.boostT = Math.max(kart.boostT, 1.7);
    state.events.push({ type: 'boost', kartId: kart.id });
  } else if (item === 'shield') {
    kart.shieldT = 9;
    state.events.push({ type: 'shield', kartId: kart.id });
  } else if (item === 'oil') {
    state.oils.push({
      x: kart.x - Math.cos(kart.angle) * 44,
      y: kart.y - Math.sin(kart.angle) * 44,
      ownerId: kart.id, age: 0,
    });
    state.events.push({ type: 'oil', kartId: kart.id });
  } else if (item === 'spark') {
    const ahead = state.karts
      .filter((k) => k.id !== kart.id && !k.finished && k.totalProgress > kart.totalProgress)
      .sort((a, b) => a.totalProgress - b.totalProgress)[0];
    state.shells.push({
      x: kart.x + Math.cos(kart.angle) * 40,
      y: kart.y + Math.sin(kart.angle) * 40,
      angle: kart.angle, speed: 468, life: 7,
      ownerId: kart.id, targetId: ahead ? ahead.id : null,
    });
    state.events.push({ type: 'shell', kartId: kart.id });
  }
  return true;
}

// One physics step for one kart. input: {throttle -1..1, steer -1..1, drift}
export function stepKart(state, kart, input, dt) {
  kart.steerVis = input.steer;
  const track = state.track;
  const near = nearestSample(track, kart.x, kart.y, kart.sampleIdx);
  kart.sampleIdx = near.index;
  kart.surface = surfaceAt(kart.x, kart.y, near.dist, pointInIsland(track, kart.x, kart.y));

  // Progress: unwrap the arc-length delta so laps accumulate across the line.
  // A kart can only gain about as much progress as it physically travelled,
  // unless it is genuinely back on the road at the new arc length (the
  // boardwalk rejoin), which is granted in full.
  let delta = near.s - kart.prevS;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  const travelled = Math.hypot(kart.vx, kart.vy) * dt + 7;
  const rejoining = kart.wasBoardwalk && near.dist < 72 && delta > 0;
  const limit = rejoining ? Math.max(travelled, 640) : travelled;
  delta = Math.max(-travelled, Math.min(limit, delta));
  kart.physS = near.s;
  kart.trackAngle = near.angle;
  if (kart.surface === 'boardwalk') kart.wasBoardwalk = true;
  else if (near.dist < 72 && Math.abs(near.s - kart.prevS) < 60) kart.wasBoardwalk = false;
  kart.prevS = ((kart.prevS + delta) % track.length + track.length) % track.length;
  if (!kart.finished) kart.totalProgress += delta;

  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  let fwd = kart.vx * fx + kart.vy * fy;
  let lat = kart.vx * -fy + kart.vy * fx;

  kart.boostT = Math.max(0, kart.boostT - dt);
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.padCooldown = Math.max(0, kart.padCooldown - dt);
  kart.hitCooldown = Math.max(0, kart.hitCooldown - dt);

  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.angle += kart.spinDir * 8.5 * dt * Math.min(1, kart.spinT + 0.25);
    fwd *= Math.exp(-2.6 * dt);
    lat *= Math.exp(-2.6 * dt);
    kart.drifting = false;
    kart.driftCharge = 0;
  } else {
    const boosting = kart.boostT > 0;
    const surfaceTop = SURFACE_TOP_SPEED[kart.surface];
    const top = MAX_SPEED * kart.speedFactor * (boosting ? 1.42 : 1)
      * (boosting ? Math.max(surfaceTop, 0.8) : surfaceTop);
    if (input.throttle > 0) {
      const accel = (boosting ? 475 : 302) * (fwd < top ? 1 : 0);
      fwd += accel * input.throttle * dt;
    } else if (input.throttle < 0) {
      fwd += (fwd > 12 ? -520 : -210) * -input.throttle * dt; // brake, then reverse
    }
    // Rolling drag, stronger off-road; terminal speed comes from the cap below.
    fwd -= fwd * (kart.surface === 'road' || kart.surface === 'boardwalk' ? 0.22 : 0.85) * dt;
    if (fwd > top) fwd = Math.max(top, fwd - 420 * dt);
    fwd = Math.max(fwd, -135);

    const speedFrac = Math.max(0.28, Math.min(1, Math.abs(fwd) / 128));
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && fwd > 148;
    kart.drifting = wantDrift;
    if (wantDrift) {
      kart.driftDir = Math.sign(input.steer);
      kart.driftCharge += dt;
    } else {
      if (kart.wasDrifting && kart.driftCharge > 0.5) {
        kart.boostT = Math.max(kart.boostT, kart.driftCharge > 1.05 ? 1.25 : 0.7);
        state.events.push({ type: 'driftBoost', kartId: kart.id });
      }
      kart.driftCharge = 0;
    }
    kart.wasDrifting = wantDrift;

    const turnRate = (wantDrift ? 3.9 : 2.72) * speedFrac * Math.sign(fwd || 1);
    kart.angle = wrapAngle(kart.angle + input.steer * turnRate * dt);

    const grip = (wantDrift ? 2.1 : 9.5) * SURFACE_GRIP[kart.surface];
    lat *= Math.exp(-grip * dt);
    if (wantDrift) lat += kart.driftDir * 130 * dt; // slide outward through the corner
  }

  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  kart.vx = nfx * fwd + -nfy * lat;
  kart.vy = nfy * fwd + nfx * lat;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = fwd;

  // Soft world edge: the bay itself slows you, this only stops escapes.
  kart.x = Math.max(30, Math.min(2350, kart.x));
  kart.y = Math.max(30, Math.min(1550, kart.y));

  updateLap(state, kart);
}

function updateLap(state, kart) {
  const L = state.track.length;
  const lapsDone = Math.floor(kart.totalProgress / L);
  if (lapsDone > kart.lapsDone && kart.totalProgress > 0) {
    kart.lapsDone = lapsDone;
    const lapTime = state.time - kart.lapStart;
    if (lapTime > 4) {
      kart.lastLap = lapTime;
      kart.bestLap = kart.bestLap === null ? lapTime : Math.min(kart.bestLap, lapTime);
    }
    kart.lapStart = state.time;
    if (lapsDone >= LAPS && !kart.finished) {
      kart.finished = true;
      kart.finishTime = state.time;
      state.finishedCount++;
      state.events.push({ type: 'finish', kartId: kart.id });
    } else {
      state.events.push({ type: 'lap', kartId: kart.id, lap: lapsDone + 1 });
    }
  }
  kart.lap = Math.max(1, Math.min(LAPS, lapsDone + 1));
}

export function rankKarts(state) {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  return sorted;
}

// AI driver: chase a point on the racing line, brake for sharp bends,
// drift the long ones, dodge oil, and spend items with intent.
export function aiInput(state, kart, dt) {
  const track = state.track;
  const lookahead = 128 + Math.max(0, kart.speed) * 0.5;
  let lateral = kart.lateralPref + Math.sin(state.time * 0.45 + kart.aiWobble) * 16;
  for (const oil of state.oils) {
    const dx = oil.x - kart.x, dy = oil.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = dx * -Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 30 && ahead < 190 && Math.abs(side) < 52) lateral += side > 0 ? -64 : 64;
  }
  lateral = Math.max(-66, Math.min(66, lateral));
  const navS = kart.physS !== undefined ? kart.physS : kart.totalProgress;
  const target = pointAt(track, navS + lookahead, lateral);
  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = wrapAngle(desired - kart.angle);
  const curveAhead = Math.abs(pointAt(track, navS + 260).curve);

  // Mild rubber-banding keeps the pack honest without feeling rigged.
  const gap = state.player.totalProgress - kart.totalProgress;
  kart.speedFactor = kart.finished
    ? 0.55
    : kart.skill * Math.max(0.93, Math.min(1.08, 1 + gap * 0.000045));

  let throttle = 1;
  // Wrong-way recovery: after a spin, turn back toward the racing line
  // instead of reversing around the circuit.
  if (Math.abs(diff) > 1.5) {
    return { throttle: 0.85, steer: Math.sign(diff), drift: false };
  }
  if (Math.abs(diff) > 1.05) throttle = 0.3;
  else if (curveAhead > 0.62 && kart.speed > 232) throttle = 0.15;
  else if (curveAhead > 0.45 && kart.speed > 272) throttle = 0.45;
  const drift = curveAhead > 0.5 && kart.speed > 202 && Math.abs(diff) > 0.18;

  if (kart.item && kart.spinT <= 0) {
    kart.aiItemTimer -= dt;
    if (kart.aiItemTimer <= 0) {
      const item = kart.item;
      const someoneAhead = state.karts.some((k) => k.id !== kart.id
        && k.totalProgress > kart.totalProgress && k.totalProgress - kart.totalProgress < 650);
      const someoneBehind = state.karts.some((k) => k.id !== kart.id
        && k.totalProgress < kart.totalProgress && kart.totalProgress - k.totalProgress < 340);
      const spend = item === 'shield'
        || (item === 'boost' && curveAhead < 0.4)
        || (item === 'spark' && someoneAhead)
        || (item === 'oil' && someoneBehind);
      if (spend) useItem(state, kart);
      else kart.aiItemTimer = 0.4;
    }
  }
  return { throttle, steer: Math.max(-1, Math.min(1, diff * 2.3)), drift };
}

function collideKarts(state) {
  const karts = state.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 46 * 46 || d2 === 0) continue;
      const d = Math.sqrt(d2), push = (46 - d) / 2;
      const nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.42;
        a.vx -= nx * impulse; a.vy -= ny * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse;
        if (Math.abs(rel) > 130) state.events.push({ type: 'bump', kartId: a.id });
      }
    }
  }
}

function updatePickups(state, dt) {
  for (const box of state.boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of state.karts) {
      if (kart.item || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
        kart.item = rollItem(kart.position, state.rng);
        kart.aiItemTimer = 0.8 + state.rng() * 2.2;
        box.active = false;
        box.respawn = 6;
        state.events.push({ type: 'pickup', kartId: kart.id, item: kart.item });
        break;
      }
    }
  }
  for (const pad of state.pads) {
    for (const kart of state.karts) {
      if (kart.padCooldown > 0 || kart.finished) continue;
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 52) {
        kart.boostT = Math.max(kart.boostT, 1.0);
        kart.padCooldown = 2.5;
        state.events.push({ type: 'pad', kartId: kart.id });
      }
    }
  }
}

function updateHazards(state, dt) {
  for (const oil of state.oils) oil.age += dt;
  state.oils = state.oils.filter((oil) => {
    if (oil.age > 26) return false;
    for (const kart of state.karts) {
      if (kart.id === oil.ownerId && oil.age < 1.2) continue;
      if (Math.hypot(kart.x - oil.x, kart.y - oil.y) < 32) {
        if (applyHit(state, kart, 'oil')) return false;
        if (kart.shieldT === 0 && kart.hitCooldown > 0) return false;
      }
    }
    return true;
  });

  state.shells = state.shells.filter((shell) => {
    shell.life -= dt;
    if (shell.life <= 0) return false;
    const target = shell.targetId !== null ? state.karts[shell.targetId] : null;
    if (target && !target.finished) {
      const desired = Math.atan2(target.y - shell.y, target.x - shell.x);
      const turn = Math.max(-2.6 * dt, Math.min(2.6 * dt, wrapAngle(desired - shell.angle)));
      shell.angle = wrapAngle(shell.angle + turn);
      shell.speed = Math.min(585, shell.speed + 240 * dt);
    }
    shell.x += Math.cos(shell.angle) * shell.speed * dt;
    shell.y += Math.sin(shell.angle) * shell.speed * dt;
    for (const kart of state.karts) {
      if (kart.id === shell.ownerId || kart.finished) continue;
      if (Math.hypot(kart.x - shell.x, kart.y - shell.y) < 36) {
        applyHit(state, kart, 'spark');
        return false;
      }
    }
    return true;
  });
}

// Advance the whole race. playerInput drives kart 0; the rest drive themselves.
export function updateRace(state, dt, playerInput) {
  state.time += dt;
  for (const kart of state.karts) {
    if (kart.finished) {
      // Winners cruise: keep rolling gently so the finish scene stays alive.
      stepKart(state, kart, aiInput(state, kart, dt), dt);
      kart.speedFactor = 0.55;
      continue;
    }
    const input = kart.isPlayer ? playerInput : aiInput(state, kart, dt);
    stepKart(state, kart, input, dt);
  }
  collideKarts(state);
  updatePickups(state, dt);
  updateHazards(state, dt);
  rankKarts(state);
  return state;
}
