// Lantern Cup Kart logic tests: track geometry, physics, laps, ranking,
// items and a full simulated race. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  TRACK, pointAt, nearestSample, surfaceAt, pointInIsland,
  distanceToBoardwalk, BOARDWALK, itemBoxPositions,
} from '../game/src/track.js';
import {
  createRace, updateRace, stepKart, aiInput, useItem, applyHit,
  rollItem, rankKarts, mulberry32, ordinal, formatTime, LAPS,
} from '../game/src/race.js';

test('track is a closed loop with consistent arc length', () => {
  assert.ok(TRACK.length > 4000 && TRACK.length < 6000);
  const a = pointAt(TRACK, 0);
  const b = pointAt(TRACK, TRACK.length);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 2);
  const wrapped = pointAt(TRACK, -120);
  const direct = pointAt(TRACK, TRACK.length - 120);
  assert.ok(Math.hypot(wrapped.x - direct.x, wrapped.y - direct.y) < 2);
});

test('pointAt lateral offset moves perpendicular to heading', () => {
  const centre = pointAt(TRACK, 900, 0);
  const left = pointAt(TRACK, 900, 60);
  assert.ok(Math.abs(Math.hypot(left.x - centre.x, left.y - centre.y) - 60) < 1);
});

test('nearestSample finds the road under a kart on the centerline', () => {
  const p = pointAt(TRACK, 1500, 0);
  const near = nearestSample(TRACK, p.x, p.y, p.index);
  assert.ok(near.dist < 12);
  assert.ok(Math.abs(near.s - 1500) < 40);
});

test('surfaces: road fast, boardwalk fast, grass and water slow', () => {
  const onRoad = pointAt(TRACK, 700, 0);
  assert.equal(surfaceAt(onRoad.x, onRoad.y, 10, true), 'road');
  const midBoardwalk = {
    x: (BOARDWALK.ax + BOARDWALK.bx) / 2,
    y: (BOARDWALK.ay + BOARDWALK.by) / 2,
  };
  assert.ok(distanceToBoardwalk(midBoardwalk.x, midBoardwalk.y) < 2);
  assert.equal(surfaceAt(midBoardwalk.x, midBoardwalk.y, 300, true), 'boardwalk');
  assert.equal(surfaceAt(1200, 800, 400, true), 'grass');
  assert.equal(surfaceAt(80, 80, 400, false), 'water');
  assert.equal(pointInIsland(TRACK, 1200, 850), true);
  assert.equal(pointInIsland(TRACK, 60, 60), false);
});

test('item boxes sit on the road in four rows', () => {
  const boxes = itemBoxPositions(TRACK);
  assert.equal(boxes.length, 16);
  for (const box of boxes) {
    const near = nearestSample(TRACK, box.x, box.y, 0, 800, 800);
    assert.ok(near.dist < TRACK.width / 2, 'box within road width');
  }
});

test('grid: eight karts behind the line, player sixth', () => {
  const state = createRace(7);
  assert.equal(state.karts.length, 8);
  assert.ok(state.karts.every((k) => k.totalProgress < 0));
  assert.equal(state.player.position, 6);
  const positions = state.karts.map((k) => k.position).sort();
  assert.deepEqual(positions, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('kart accelerates, steers and drifts into a boost', () => {
  const state = createRace(7);
  const kart = state.player;
  for (let i = 0; i < 180; i++) stepKart(state, kart, aiInput(state, kart, 1 / 60), 1 / 60);
  assert.ok(kart.speed > 150, `speed ${kart.speed}`);
  assert.ok(kart.totalProgress > 250);
  // Force a drift: fast, steering, shift held, then release.
  kart.boostT = 0;
  let drifted = false;
  for (let i = 0; i < 90; i++) {
    stepKart(state, kart, { throttle: 1, steer: 1, drift: true }, 1 / 60);
    if (kart.drifting) drifted = true;
  }
  assert.ok(drifted, 'kart entered drift');
  stepKart(state, kart, { throttle: 1, steer: 0, drift: false }, 1 / 60);
  assert.ok(kart.boostT > 0, 'drift release granted boost');
});

test('off-road surface caps top speed below road speed', () => {
  const state = createRace(7);
  const kart = state.player;
  kart.x = 1200; kart.y = 850; kart.angle = 0; kart.vx = 0; kart.vy = 0;
  kart.sampleIdx = nearestSample(TRACK, kart.x, kart.y, 0, 800, 800).index;
  for (let i = 0; i < 240; i++) stepKart(state, kart, { throttle: 1, steer: 0, drift: false }, 1 / 60);
  assert.ok(kart.speed < 240, `grass speed ${kart.speed}`);
});

test('lap counting and finish after the full race distance', () => {
  const state = createRace(7);
  const kart = state.player;
  const L = TRACK.length;
  // Teleport-walk the kart around: place it just before the line on the
  // final lap, then drive across with AI steering.
  kart.totalProgress = LAPS * L - 260;
  kart.lapsDone = LAPS - 1;
  kart.lap = LAPS;
  const p = pointAt(TRACK, -260, 0);
  kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
  kart.sampleIdx = p.index;
  kart.prevS = L - 260;
  kart.physS = L - 260;
  kart.vx = Math.cos(p.angle) * 300;
  kart.vy = Math.sin(p.angle) * 300;
  state.time = 60;
  kart.lapStart = 40;
  for (let i = 0; i < 60 * 6 && !kart.finished; i++) {
    state.time += 1 / 60;
    stepKart(state, kart, aiInput(state, kart, 1 / 60), 1 / 60);
  }
  assert.ok(kart.finished, 'crossing the line on the final lap finishes');
  assert.ok(kart.finishTime >= 60);
  assert.ok(kart.bestLap !== null);
});

test('ranking orders by progress, finishers first by time', () => {
  const state = createRace(7);
  state.karts.forEach((k, i) => { k.totalProgress = i * 100; });
  rankKarts(state);
  assert.equal(state.karts[7].position, 1);
  assert.equal(state.karts[0].position, 8);
  state.karts[0].finished = true;
  state.karts[0].finishTime = 90;
  state.karts[1].finished = true;
  state.karts[1].finishTime = 85;
  rankKarts(state);
  assert.equal(state.karts[1].position, 1);
  assert.equal(state.karts[0].position, 2);
  assert.equal(state.karts[7].position, 3);
});

test('item roll favours comebacks for trailers', () => {
  const rng = mulberry32(42);
  const leader = { boost: 0, spark: 0, shield: 0, oil: 0 };
  const trailer = { boost: 0, spark: 0, shield: 0, oil: 0 };
  for (let i = 0; i < 4000; i++) leader[rollItem(1, rng)]++;
  for (let i = 0; i < 4000; i++) trailer[rollItem(8, rng)]++;
  assert.ok(trailer.boost + trailer.spark > leader.boost + leader.spark);
  assert.ok(leader.oil + leader.shield > trailer.oil + trailer.shield);
});

test('using each item applies its effect', () => {
  const state = createRace(7);
  const kart = state.player;
  kart.item = 'boost';
  assert.ok(useItem(state, kart));
  assert.ok(kart.boostT > 0 && kart.item === null);
  kart.item = 'shield';
  useItem(state, kart);
  assert.ok(kart.shieldT > 0);
  kart.item = 'oil';
  useItem(state, kart);
  assert.equal(state.oils.length, 1);
  kart.item = 'spark';
  useItem(state, kart);
  assert.equal(state.shells.length, 1);
  assert.ok(state.shells[0].targetId !== null, 'shell targets a kart ahead');
  assert.equal(useItem(state, kart), false, 'no item, no use');
});

test('shield blocks one hit, unshielded hit spins the kart', () => {
  const state = createRace(7);
  const kart = state.karts[2];
  kart.shieldT = 5;
  assert.equal(applyHit(state, kart, 'spark'), false);
  assert.equal(kart.shieldT, 0);
  assert.equal(kart.spinT, 0);
  kart.hitCooldown = 0;
  assert.equal(applyHit(state, kart, 'oil'), true);
  assert.ok(kart.spinT > 0);
});

test('oil slick spins a kart that drives over it', () => {
  const state = createRace(7);
  const victim = state.karts[3];
  state.oils.push({ x: victim.x, y: victim.y, ownerId: 0, age: 2 });
  updateRace(state, 1 / 60, { throttle: 0, steer: 0, drift: false });
  assert.ok(victim.spinT > 0);
  assert.equal(state.oils.length, 0, 'oil consumed by the hit');
});

test('progress cannot jump without travelling (anti-shortcut)', () => {
  const state = createRace(7);
  const kart = state.player;
  const before = kart.totalProgress;
  // Park the kart across the island: nearest-sample jumps must not grant
  // hundreds of units of progress in one frame.
  kart.x = 1180; kart.y = 660;
  kart.vx = 0; kart.vy = 0;
  stepKart(state, kart, { throttle: 0, steer: 0, drift: false }, 1 / 60);
  assert.ok(Math.abs(kart.totalProgress - before) < 30);
});

test('full AI race: everyone finishes in a sane time', () => {
  const state = createRace(11);
  const dt = 1 / 60;
  let t = 0;
  while (t < 180 && state.finishedCount < 8) {
    updateRace(state, dt, aiInput(state, state.player, dt));
    state.events.length = 0;
    t += dt;
  }
  assert.equal(state.finishedCount, 8, `finished ${state.finishedCount} by ${t}s`);
  for (const kart of state.karts) {
    assert.ok(kart.finishTime > 35 && kart.finishTime < 120,
      `${kart.name} finish ${kart.finishTime}`);
    assert.ok(kart.bestLap > 8 && kart.bestLap < 30, `${kart.name} best lap ${kart.bestLap}`);
  }
});

test('formatting helpers', () => {
  assert.equal(ordinal(1), '1st');
  assert.equal(ordinal(3), '3rd');
  assert.equal(ordinal(8), '8th');
  assert.equal(formatTime(74.86), '1:14.9');
  assert.equal(formatTime(9.25), '0:09.3');
});
