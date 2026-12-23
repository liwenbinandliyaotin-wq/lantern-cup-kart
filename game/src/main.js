// Lantern Cup Kart entry point: input, game phases (title, countdown, race,
// pause, finish), camera, particles, and the deterministic screenshot poses
// (?shot=start|play|end) the entry's screenshots are taken from.

import { createRace, updateRace, useItem, rankKarts, ITEMS, LAPS } from './race.js';
import { pointAt } from './track.js';
import { render, VIEW_W, VIEW_H } from './render.js';
import { KartAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new KartAudio();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) document.body.classList.add('shot');
const seedParam = Number(params.get('seed')) || 7;

let state = createRace(seedParam);
let raceSeed = seedParam;
const ui = {
  phase: 'title', time: 0, countdown: 0, message: '', messageT: 0,
  muted: false, finishDelay: 0, lastCount: 4,
};
const cam = { x: 0, y: 0 };
const keys = new Set();
const mouse = { down: false, x: VIEW_W / 2 };

function gridCamera() {
  const start = pointAt(state.track, -120, 0);
  cam.x = start.x - VIEW_W * 0.68;
  cam.y = start.y - VIEW_H * 0.62;
}
gridCamera();

function startRace() {
  raceSeed += 1;
  state = createRace(raceSeed);
  ui.phase = 'countdown';
  ui.countdown = 3.4;
  ui.lastCount = 4;
  ui.message = '';
  ui.finishDelay = 0;
  snapCameraToPlayer();
}

function snapCameraToPlayer() {
  cam.x = state.player.x - VIEW_W / 2;
  cam.y = state.player.y - VIEW_H / 2;
}

function playerInput() {
  let throttle = 0, steer = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) throttle += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) throttle -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
  if (mouse.down && ui.phase === 'racing') {
    throttle = Math.max(throttle, 1);
    steer = Math.max(-1, Math.min(1, (mouse.x - VIEW_W / 2) / 260));
  }
  return { throttle, steer, drift: keys.has('ShiftLeft') || keys.has('ShiftRight') };
}

function spawnParticles(dt) {
  for (const kart of state.karts) {
    const back = { x: kart.x - Math.cos(kart.angle) * 30, y: kart.y - Math.sin(kart.angle) * 30 };
    if (kart.drifting && Math.random() < 0.85) {
      state.particles.push({
        x: back.x + (Math.random() - 0.5) * 26, y: back.y + (Math.random() - 0.5) * 26,
        vx: -kart.vx * 0.12 + (Math.random() - 0.5) * 60, vy: -kart.vy * 0.12 + (Math.random() - 0.5) * 60,
        r: 2.5 + Math.random() * 3, life: 0.4, maxLife: 0.4,
        color: kart.driftCharge > 1.05 ? '#7fe7ff' : '#ffd166',
      });
    }
    if (kart.boostT > 0 && Math.random() < 0.9) {
      state.particles.push({
        x: back.x, y: back.y,
        vx: -Math.cos(kart.angle) * 190 + (Math.random() - 0.5) * 70,
        vy: -Math.sin(kart.angle) * 190 + (Math.random() - 0.5) * 70,
        r: 4 + Math.random() * 6, life: 0.34, maxLife: 0.34, color: '#ff9d5c',
      });
    }
    if ((kart.surface === 'grass' || kart.surface === 'sand' || kart.surface === 'water')
      && Math.abs(kart.speed) > 90 && Math.random() < 0.6) {
      state.particles.push({
        x: back.x, y: back.y,
        vx: -kart.vx * 0.25 + (Math.random() - 0.5) * 80,
        vy: -kart.vy * 0.25 + (Math.random() - 0.5) * 80 - 30,
        r: 3 + Math.random() * 5, life: 0.55, maxLife: 0.55,
        color: kart.surface === 'water' ? '#bfe9ff' : kart.surface === 'sand' ? '#e9d29b' : '#7fae5a',
      });
    }
  }
  for (const shell of state.shells) {
    state.particles.push({
      x: shell.x, y: shell.y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
      r: 3.5, life: 0.3, maxLife: 0.3, color: '#ffe27a',
    });
  }
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0).slice(-520);
}

function handleEvents() {
  for (const event of state.events) {
    const kart = state.karts[event.kartId];
    const isPlayer = kart && kart.isPlayer;
    if (event.type === 'pickup' && isPlayer) {
      audio.pickup();
      showMessage(`${ITEMS[event.item].name}!`);
    } else if (event.type === 'boost' || event.type === 'driftBoost' || event.type === 'pad') {
      if (isPlayer) audio.boost();
    } else if (event.type === 'shield' && isPlayer) audio.shield();
    else if (event.type === 'shell' && isPlayer) audio.shell();
    else if (event.type === 'oil' && isPlayer) audio.oil();
    else if (event.type === 'hit') {
      if (isPlayer) { audio.hit(); showMessage('Spun out!'); }
    } else if (event.type === 'shieldBlock' && isPlayer) {
      audio.shieldBlock();
      showMessage('Shield blocked it!');
    } else if (event.type === 'bump' && isPlayer) audio.bump();
    else if (event.type === 'lap' && isPlayer) {
      audio.lap(event.lap === LAPS);
      showMessage(event.lap === LAPS ? 'FINAL LAP!' : `Lap ${event.lap} of ${LAPS}`);
    } else if (event.type === 'finish' && isPlayer) {
      showMessage('FINISH!');
    }
  }
  state.events.length = 0;
}

function showMessage(message) {
  ui.message = message;
  ui.messageT = 2.1;
}

function updateCamera(dt) {
  const p = state.player;
  const targetX = p.x + p.vx * 0.32 - VIEW_W / 2;
  const targetY = p.y + p.vy * 0.32 - VIEW_H / 2;
  const k = 1 - Math.exp(-4.2 * dt);
  cam.x += (targetX - cam.x) * k;
  cam.y += (targetY - cam.y) * k;
  cam.x = Math.max(-160, Math.min(2380 - VIEW_W + 160, cam.x));
  cam.y = Math.max(-160, Math.min(1580 - VIEW_H + 160, cam.y));
}

function update(dt) {
  ui.time += dt;
  ui.messageT = Math.max(0, ui.messageT - dt);

  if (ui.phase === 'countdown') {
    ui.countdown -= dt;
    const n = Math.ceil(ui.countdown - 0.4);
    if (n < ui.lastCount && n >= 1) {
      ui.lastCount = n;
      audio.countBeep(false);
    }
    if (ui.countdown <= 0.4) {
      ui.phase = 'racing';
      audio.countBeep(true);
      showMessage('GO!');
    }
    updateCamera(dt);
    return;
  }
  if (ui.phase !== 'racing') return;

  updateRace(state, dt, playerInput());
  spawnParticles(dt);
  handleEvents();
  updateCamera(dt);

  const p = state.player;
  audio.updateEngine(
    Math.min(1, Math.abs(p.speed) / 475), p.boostT > 0, p.drifting, true,
  );
  if (p.finished) {
    ui.finishDelay += dt;
    if (ui.finishDelay > 2.4) {
      ui.phase = 'finish';
      audio.updateEngine(0, false, false, false);
      audio.finish(p.position === 1);
    }
  }
}

// ---- screenshot poses: deterministic scenes, no input needed -----------------
function placeKart(kart, progress, lateral, speed) {
  const p = pointAt(state.track, progress, lateral);
  kart.x = p.x;
  kart.y = p.y;
  kart.angle = p.angle;
  kart.sampleIdx = p.index;
  kart.physS = ((progress % state.track.length) + state.track.length) % state.track.length;
  kart.trackAngle = p.angle;
  kart.prevS = kart.physS;
  kart.totalProgress = progress;
  kart.vx = Math.cos(p.angle) * speed;
  kart.vy = Math.sin(p.angle) * speed;
  kart.speed = speed;
  kart.lap = Math.max(1, Math.min(LAPS, Math.floor(progress / state.track.length) + 1));
  kart.lapsDone = Math.floor(progress / state.track.length);
}

function setupShot(mode) {
  ui.time = 12.34;
  const L = state.track.length;
  if (mode === 'start') {
    ui.phase = 'title';
    gridCamera();
  } else if (mode === 'play') {
    ui.phase = 'racing';
    state.time = 38.9;
    const base = L + L * 0.335; // lap 2, approaching the second item row
    const layout = [
      // [racerId, progress offset, lateral, speed]
      [6, 300, -30, 302], [2, 165, 34, 290], [0, 0, -8, 324],
      [3, -120, 46, 278], [1, -210, -48, 272], [4, -330, 18, 262],
      [7, -470, -22, 252], [5, -610, 40, 244],
    ];
    for (const [id, off, lateral, speed] of layout) {
      placeKart(state.karts[id], base + off, lateral, speed);
    }
    const player = state.player;
    player.item = 'spark';
    player.boostT = 0.9;
    player.lastLap = 24.6;
    player.bestLap = 24.6;
    player.lapStart = state.time - 15.5;
    state.karts[6].shieldT = 5;
    state.karts[3].drifting = true;
    state.karts[3].driftCharge = 0.8;
    state.karts[3].steerVis = 0.8;
    state.oils.push({ x: state.karts[1].x - 90, y: state.karts[1].y + 30, ownerId: 4, age: 3 });
    const shellTarget = state.karts[2];
    state.shells.push({
      x: shellTarget.x - Math.cos(shellTarget.angle) * 120,
      y: shellTarget.y - Math.sin(shellTarget.angle) * 120,
      angle: shellTarget.angle, speed: 505, life: 4, ownerId: 0, targetId: 2,
    });
    rankKarts(state);
    showMessage(`Lap 2 of ${LAPS}`);
    ui.messageT = 2;
    cam.x = player.x - VIEW_W * 0.44;
    cam.y = player.y - VIEW_H * 0.56;
  } else if (mode === 'end') {
    ui.phase = 'finish';
    state.time = 79.2;
    const order = [0, 6, 2, 3, 1, 4, 7, 5];
    order.forEach((id, i) => {
      const kart = state.karts[id];
      placeKart(kart, LAPS * L + (8 - i) * 90, (i % 3 - 1) * 40, 300);
      kart.finished = i < 6;
      kart.finishTime = i < 6 ? 74.8 + i * 1.9 : null;
      kart.lap = LAPS;
    });
    state.player.bestLap = 24.1;
    state.player.lastLap = 24.4;
    rankKarts(state);
    gridCamera();
  }
}

// ---- input ----------------------------------------------------------------------
window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  if (event.repeat) return;
  keys.add(event.code);
  audio.ensure();
  if (event.code === 'KeyM') {
    ui.muted = !ui.muted;
    audio.setMuted(ui.muted);
  }
  if (ui.phase === 'title' && (event.code === 'Enter' || event.code === 'Space')) startRace();
  else if (ui.phase === 'finish' && (event.code === 'Enter' || event.code === 'Space')) startRace();
  else if (ui.phase === 'racing' && event.code === 'Space') useItem(state, state.player);
  if ((event.code === 'KeyP' || event.code === 'Escape')
    && (ui.phase === 'racing' || ui.phase === 'paused')) {
    ui.phase = ui.phase === 'racing' ? 'paused' : 'racing';
    if (ui.phase === 'paused') audio.updateEngine(0, false, false, false);
  }
  if (event.code === 'KeyR' && ui.phase !== 'title') startRace();
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => {
  keys.clear();
  mouse.down = false;
  if (ui.phase === 'racing') ui.phase = 'paused';
});

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW_W / rect.width),
    y: (event.clientY - rect.top) * (VIEW_H / rect.height),
  };
}
canvas.addEventListener('mousedown', (event) => {
  audio.ensure();
  const pos = canvasPos(event);
  mouse.x = pos.x;
  mouse.down = true;
  if (ui.phase === 'title' || ui.phase === 'finish') startRace();
  else if (ui.phase === 'racing') useItem(state, state.player);
});
canvas.addEventListener('mousemove', (event) => { mouse.x = canvasPos(event).x; });
window.addEventListener('mouseup', () => { mouse.down = false; });

// ---- loop -------------------------------------------------------------------------
if (shot) setupShot(shot);
let last = performance.now();
let accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!shot) {
    accumulator += dt;
    const step = 1 / 60;
    while (accumulator >= step) {
      update(step);
      accumulator -= step;
    }
  }
  render(ctx, state, cam, ui);
}
requestAnimationFrame(frame);
