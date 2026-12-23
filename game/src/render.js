// All drawing for Lantern Cup Kart: the dusk harbour circuit, karts, items,
// HUD and screens. Everything is canvas shapes — no images, no fonts to load.

import { TRACK, BOARDWALK, pointAt, pointInIsland } from './track.js';
import { ITEMS, LAPS, ordinal, formatTime, mulberry32, wrapAngle } from './race.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;

// ---- deterministic scenery, placed once ------------------------------------
function distToTrack(x, y) {
  let best = Infinity;
  for (let i = 0; i < TRACK.samples.length; i += 4) {
    const s = TRACK.samples[i];
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const scenery = (() => {
  const rng = mulberry32(20261222);
  const trees = [], flowers = [], tufts = [], waves = [], boats = [], rocks = [];
  for (let i = 0; i < 900 && trees.length < 130; i++) {
    const x = 120 + rng() * 2140, y = 90 + rng() * 1400;
    if (pointInIsland(TRACK, x, y) && distToTrack(x, y) > 150) {
      trees.push({ x, y, r: 20 + rng() * 22, hue: rng() });
    }
  }
  for (let i = 0; i < 500; i++) {
    const x = 100 + rng() * 2180, y = 80 + rng() * 1420;
    if (pointInIsland(TRACK, x, y) && distToTrack(x, y) > 112) {
      (rng() < 0.4 ? flowers : tufts).push({ x, y, c: rng() });
    }
  }
  for (let i = 0; i < 700 && waves.length < 220; i++) {
    const x = rng() * 2380, y = rng() * 1580;
    if (!pointInIsland(TRACK, x, y) && distToTrack(x, y) > 170) {
      waves.push({ x, y, len: 22 + rng() * 42, phase: rng() * 6.28 });
    }
  }
  const boatSpots = [[180, 1420], [2140, 1300], [2220, 300], [140, 240], [1180, 90], [2050, 820]];
  for (const [x, y] of boatSpots) boats.push({ x, y, angle: rng() * 6.28, c: rng() });
  for (let i = 0; i < 300 && rocks.length < 42; i++) {
    const x = rng() * 2380, y = rng() * 1580;
    const d = distToTrack(x, y);
    if (!pointInIsland(TRACK, x, y) && d > 150 && d < 260) rocks.push({ x, y, r: 8 + rng() * 16 });
  }
  const lanterns = [];
  for (let s = 130; s < TRACK.length; s += 265) {
    lanterns.push(pointAt(TRACK, s, TRACK.width / 2 + 34));
    lanterns.push(pointAt(TRACK, s + 132, -TRACK.width / 2 - 34));
  }
  const speckles = [];
  for (let i = 0; i < 650; i++) {
    const p = pointAt(TRACK, rng() * TRACK.length, (rng() - 0.5) * (TRACK.width - 26));
    speckles.push({ x: p.x, y: p.y, r: 1 + rng() * 2.4, light: rng() < 0.5 });
  }
  const houses = [
    { x: 700, y: 1010, c: '#e8b4a0' }, { x: 820, y: 980, c: '#a8c8e0' },
    { x: 1620, y: 930, c: '#e8d8a0' }, { x: 1750, y: 860, c: '#c8a8d8' },
    { x: 620, y: 560, c: '#a8d8b8' },
  ].filter((h) => distToTrack(h.x, h.y) > 190);
  return { trees, flowers, tufts, waves, boats, rocks, lanterns, speckles, houses };
})();

// ---- helpers ----------------------------------------------------------------
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.save();
  ctx.fillStyle = `rgba(16, 22, 44, ${alpha})`;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 196, 110, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, str, x, y, size, color = '#fff7e8', align = 'left', weight = 800) {
  ctx.save();
  ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10, 12, 30, 0.65)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}

// ---- world ------------------------------------------------------------------
function trackPath(ctx) {
  ctx.beginPath();
  const samples = TRACK.samples;
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 4; i < samples.length; i += 4) ctx.lineTo(samples[i].x, samples[i].y);
  ctx.closePath();
}

function drawWorld(ctx, cam, time) {
  // Bay water at dusk.
  const grad = ctx.createLinearGradient(cam.x, cam.y, cam.x, cam.y + VIEW_H);
  grad.addColorStop(0, '#1d4e6e');
  grad.addColorStop(0.55, '#173f63');
  grad.addColorStop(1, '#122c4e');
  ctx.fillStyle = grad;
  ctx.fillRect(cam.x - 40, cam.y - 40, VIEW_W + 80, VIEW_H + 80);

  ctx.save();
  ctx.strokeStyle = 'rgba(150, 220, 240, 0.35)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const w of scenery.waves) {
    if (w.x < cam.x - 80 || w.x > cam.x + VIEW_W + 80 || w.y < cam.y - 60 || w.y > cam.y + VIEW_H + 60) continue;
    const sway = Math.sin(time * 0.9 + w.phase) * 7;
    ctx.beginPath();
    ctx.arc(w.x + sway, w.y, w.len / 2, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  }
  ctx.restore();

  for (const boat of scenery.boats) drawBoat(ctx, boat, time);
  for (const rock of scenery.rocks) {
    ctx.fillStyle = '#5a6a7d';
    ctx.beginPath();
    ctx.ellipse(rock.x, rock.y, rock.r, rock.r * 0.72, 0.4, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.ellipse(rock.x - rock.r * 0.3, rock.y - rock.r * 0.3, rock.r * 0.45, rock.r * 0.3, 0.4, 0, 6.29);
    ctx.fill();
  }

  // Island grass.
  trackPath(ctx);
  const grass = ctx.createLinearGradient(0, 200, 0, 1400);
  grass.addColorStop(0, '#4d9455');
  grass.addColorStop(1, '#35703f');
  ctx.fillStyle = grass;
  ctx.fill();

  // Sand shoulder, kerbs, asphalt.
  ctx.lineJoin = 'round';
  trackPath(ctx);
  ctx.strokeStyle = '#e9d29b';
  ctx.lineWidth = TRACK.width + 96;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#f4efe2';
  ctx.lineWidth = TRACK.width + 30;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#d64541';
  ctx.lineWidth = TRACK.width + 30;
  ctx.setLineDash([52, 52]);
  ctx.stroke();
  ctx.setLineDash([]);
  trackPath(ctx);
  const road = ctx.createLinearGradient(0, 250, 0, 1350);
  road.addColorStop(0, '#4a5268');
  road.addColorStop(1, '#39415a');
  ctx.strokeStyle = road;
  ctx.lineWidth = TRACK.width;
  ctx.stroke();

  for (const sp of scenery.speckles) {
    if (sp.x < cam.x - 20 || sp.x > cam.x + VIEW_W + 20 || sp.y < cam.y - 20 || sp.y > cam.y + VIEW_H + 20) continue;
    ctx.fillStyle = sp.light ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.13)';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.r, 0, 6.29);
    ctx.fill();
  }

  // Centre dashes.
  trackPath(ctx);
  ctx.strokeStyle = 'rgba(255, 244, 200, 0.5)';
  ctx.lineWidth = 5;
  ctx.setLineDash([34, 44]);
  ctx.stroke();
  ctx.setLineDash([]);

  drawBoardwalk(ctx);
  drawStartLine(ctx);

  // Grass detail.
  for (const t of scenery.tufts) {
    if (t.x < cam.x - 20 || t.x > cam.x + VIEW_W + 20 || t.y < cam.y - 20 || t.y > cam.y + VIEW_H + 20) continue;
    ctx.strokeStyle = 'rgba(24, 80, 36, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y);
    ctx.lineTo(t.x - 4, t.y - 9);
    ctx.moveTo(t.x + 3, t.y);
    ctx.lineTo(t.x + 6, t.y - 8);
    ctx.stroke();
  }
  for (const f of scenery.flowers) {
    if (f.x < cam.x - 20 || f.x > cam.x + VIEW_W + 20 || f.y < cam.y - 20 || f.y > cam.y + VIEW_H + 20) continue;
    ctx.fillStyle = ['#ffd166', '#ff8fab', '#f4f1de'][Math.floor(f.c * 3)];
    ctx.beginPath();
    ctx.arc(f.x, f.y, 3.4, 0, 6.29);
    ctx.fill();
  }
  for (const house of scenery.houses) drawHouse(ctx, house);
  for (const tree of scenery.trees) {
    if (tree.x < cam.x - 90 || tree.x > cam.x + VIEW_W + 90 || tree.y < cam.y - 90 || tree.y > cam.y + VIEW_H + 90) continue;
    drawTree(ctx, tree);
  }
  for (const lantern of scenery.lanterns) {
    if (lantern.x < cam.x - 90 || lantern.x > cam.x + VIEW_W + 90 || lantern.y < cam.y - 90 || lantern.y > cam.y + VIEW_H + 90) continue;
    drawLantern(ctx, lantern.x, lantern.y, time);
  }
}

function drawBoat(ctx, boat, time) {
  ctx.save();
  ctx.translate(boat.x, boat.y + Math.sin(time * 1.1 + boat.x) * 3);
  ctx.rotate(boat.angle);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(4, 8, 52, 17, 0, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = ['#c96f4a', '#4a90c9', '#c94a6f'][Math.floor(boat.c * 3)];
  ctx.beginPath();
  ctx.moveTo(-48, -14);
  ctx.lineTo(30, -16);
  ctx.quadraticCurveTo(58, 0, 30, 16);
  ctx.lineTo(-48, 14);
  ctx.quadraticCurveTo(-58, 0, -48, -14);
  ctx.fill();
  ctx.fillStyle = '#f4ead2';
  ctx.fillRect(-34, -10, 52, 20);
  ctx.strokeStyle = '#6b4a2a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.lineTo(2, -34);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 248, 230, 0.92)';
  ctx.beginPath();
  ctx.moveTo(4, -33);
  ctx.lineTo(4, -4);
  ctx.lineTo(30, -4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHouse(ctx, house) {
  ctx.save();
  ctx.translate(house.x, house.y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  roundRect(ctx, -42, -26, 92, 66, 6);
  ctx.fill();
  ctx.fillStyle = house.c;
  roundRect(ctx, -46, -34, 92, 66, 6);
  ctx.fill();
  ctx.fillStyle = '#8a4a3a';
  ctx.beginPath();
  ctx.moveTo(-54, -30);
  ctx.lineTo(0, -64);
  ctx.lineTo(54, -30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(-30, -12, 16, 16);
  ctx.fillRect(14, -12, 16, 16);
  ctx.fillStyle = '#5a3a28';
  ctx.fillRect(-8, 2, 16, 30);
  ctx.restore();
}

function drawTree(ctx, tree) {
  ctx.save();
  ctx.translate(tree.x, tree.y);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(7, 9, tree.r, tree.r * 0.8, 0, 0, 6.29);
  ctx.fill();
  const greens = ['#2e7d46', '#359153', '#27703c'];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283 + tree.hue * 3;
    ctx.fillStyle = greens[i % 3];
    ctx.beginPath();
    ctx.arc(Math.cos(a) * tree.r * 0.42, Math.sin(a) * tree.r * 0.42, tree.r * 0.62, 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = '#3f9e58';
  ctx.beginPath();
  ctx.arc(0, 0, tree.r * 0.58, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 220, 140, 0.5)';
  ctx.beginPath();
  ctx.arc(-tree.r * 0.25, -tree.r * 0.3, tree.r * 0.2, 0, 6.29);
  ctx.fill();
  ctx.restore();
}

function drawLantern(ctx, x, y, time) {
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 54);
  const flicker = 0.34 + Math.sin(time * 3 + x * 0.05) * 0.05;
  glow.addColorStop(0, `rgba(255, 190, 90, ${flicker})`);
  glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 54, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = '#4a3421';
  ctx.fillRect(x - 2.5, y - 4, 5, 20);
  ctx.fillStyle = '#ffb85c';
  roundRect(ctx, x - 8, y - 20, 16, 19, 6);
  ctx.fill();
  ctx.fillStyle = '#fff0c0';
  roundRect(ctx, x - 4.5, y - 16, 9, 11, 4);
  ctx.fill();
  ctx.fillStyle = '#7a2e22';
  ctx.fillRect(x - 9, y - 23, 18, 5);
}

function drawBoardwalk(ctx) {
  const { ax, ay, bx, by, halfWidth } = BOARDWALK;
  const angle = Math.atan2(by - ay, bx - ax);
  const len = Math.hypot(bx - ax, by - ay);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(0, -halfWidth + 7, len, halfWidth * 2);
  ctx.fillStyle = '#a97c50';
  ctx.fillRect(0, -halfWidth, len, halfWidth * 2);
  ctx.strokeStyle = 'rgba(80, 50, 25, 0.55)';
  ctx.lineWidth = 3;
  for (let x = 8; x < len; x += 30) {
    ctx.beginPath();
    ctx.moveTo(x, -halfWidth);
    ctx.lineTo(x, halfWidth);
    ctx.stroke();
  }
  ctx.fillStyle = '#7d5836';
  ctx.fillRect(0, -halfWidth - 5, len, 8);
  ctx.fillRect(0, halfWidth - 3, len, 8);
  for (let x = 16; x < len; x += 92) {
    ctx.fillStyle = '#5f4023';
    ctx.beginPath();
    ctx.arc(x, -halfWidth - 1, 6, 0, 6.29);
    ctx.arc(x, halfWidth + 1, 6, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
  // Sign at the east entrance.
  ctx.save();
  ctx.translate(ax + 26, ay - halfWidth - 34);
  ctx.fillStyle = '#5f4023';
  ctx.fillRect(-3, 0, 6, 34);
  ctx.fillStyle = '#f4e3bb';
  roundRect(ctx, -62, -30, 124, 32, 7);
  ctx.fill();
  ctx.strokeStyle = '#7d5836';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, 'SHORTCUT →', 0, -13, 19, '#5f3a16', 'center');
  ctx.restore();
}

function drawStartLine(ctx) {
  const p = pointAt(TRACK, 0, 0);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  const cell = TRACK.width / 8;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 ? '#20242e' : '#f6f2e6';
      ctx.fillRect(-cell / 1.4 + row * cell / 1.4, -TRACK.width / 2 + col * cell, cell / 1.4, cell);
    }
  }
  // Gantry with the cup banner.
  ctx.fillStyle = '#31405e';
  ctx.fillRect(-8, -TRACK.width / 2 - 58, 16, 58);
  ctx.fillRect(-8, TRACK.width / 2, 16, 58);
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.arc(0, -TRACK.width / 2 - 58, 11, 0, 6.29);
  ctx.arc(0, TRACK.width / 2 + 58, 11, 0, 6.29);
  ctx.fill();
  ctx.save();
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#1d2a4a';
  roundRect(ctx, -TRACK.width / 2 - 52, -30, TRACK.width + 104, 60, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffb85c';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, '★ LANTERN CUP ★', 0, 1, 34, '#ffd98a', 'center');
  ctx.restore();
  ctx.restore();
}

// ---- track furniture ----------------------------------------------------------
export function drawItemBox(ctx, box, time) {
  if (!box.active) return;
  const bob = Math.sin(time * 2.6 + box.x * 0.02) * 5;
  ctx.save();
  ctx.translate(box.x, box.y + bob);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
  glow.addColorStop(0, 'rgba(110, 230, 255, 0.5)');
  glow.addColorStop(1, 'rgba(110, 230, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, 6.29);
  ctx.fill();
  ctx.rotate(Math.sin(time * 1.8 + box.y * 0.03) * 0.22);
  const grad = ctx.createLinearGradient(-20, -20, 20, 20);
  grad.addColorStop(0, '#7fe7ff');
  grad.addColorStop(0.55, '#3a9bdc');
  grad.addColorStop(1, '#7a5fd0');
  ctx.fillStyle = grad;
  roundRect(ctx, -21, -21, 42, 42, 10);
  ctx.fill();
  ctx.strokeStyle = '#eaf9ff';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, '?', 0, 2, 32, '#ffffff', 'center');
  ctx.restore();
}

function drawBoostPad(ctx, pad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  const pulse = 0.65 + Math.sin(time * 5) * 0.25;
  ctx.fillStyle = `rgba(255, 140, 40, ${0.28 * pulse + 0.2})`;
  roundRect(ctx, -46, -52, 92, 104, 14);
  ctx.fill();
  ctx.strokeStyle = `rgba(255, 190, 90, ${pulse})`;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  for (const off of [-26, 2, 30]) {
    ctx.beginPath();
    ctx.moveTo(off - 14, -30);
    ctx.lineTo(off + 16, 0);
    ctx.lineTo(off - 14, 30);
    ctx.lineTo(off - 2, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawOil(ctx, oil, time) {
  ctx.save();
  ctx.translate(oil.x, oil.y);
  ctx.fillStyle = 'rgba(18, 16, 34, 0.88)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 30, 21, 0.5, 0, 6.29);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(16, 9, 15, 10, -0.4, 0, 6.29);
  ctx.fill();
  ctx.strokeStyle = `hsla(${260 + Math.sin(time * 2 + oil.x) * 60}, 80%, 72%, 0.65)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(-4, -3, 17, 10, 0.5, 0.4, 2.6);
  ctx.stroke();
  ctx.restore();
}

function drawShell(ctx, shell, time) {
  ctx.save();
  ctx.translate(shell.x, shell.y);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 42);
  glow.addColorStop(0, 'rgba(255, 230, 140, 0.85)');
  glow.addColorStop(1, 'rgba(255, 150, 40, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, 6.29);
  ctx.fill();
  ctx.rotate(time * 9);
  ctx.fillStyle = '#ffe27a';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    const r = i % 2 ? 9 : 19;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff8dc';
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, 6.29);
  ctx.fill();
  ctx.restore();
}

// ---- karts --------------------------------------------------------------------
export function drawKart(ctx, kart, time, scale = 1) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  ctx.scale(scale, scale);
  // Shadow.
  ctx.fillStyle = 'rgba(8, 12, 26, 0.35)';
  ctx.beginPath();
  ctx.ellipse(4, 9, 34, 22, 0, 0, 6.29);
  ctx.fill();
  ctx.rotate(kart.angle);

  // Boost flames.
  if (kart.boostT > 0) {
    const flick = 26 + Math.sin(time * 42 + kart.id * 3) * 9;
    for (const off of [-11, 11]) {
      const flame = ctx.createLinearGradient(-30, off, -30 - flick - 22, off);
      flame.addColorStop(0, 'rgba(255, 240, 170, 0.95)');
      flame.addColorStop(0.45, 'rgba(255, 140, 40, 0.85)');
      flame.addColorStop(1, 'rgba(255, 70, 30, 0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-28, off - 7);
      ctx.lineTo(-30 - flick - 24, off);
      ctx.lineTo(-28, off + 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Wheels (front pair turns with steering).
  const steer = (kart.steerVis || 0) * 0.42;
  const wheel = (x, y, angle) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = '#1c1f28';
    roundRect(ctx, -11, -6.5, 22, 13, 5);
    ctx.fill();
    ctx.fillStyle = '#c9ced8';
    ctx.beginPath();
    ctx.arc(0, 0, 4.4, 0, 6.29);
    ctx.fill();
    ctx.restore();
  };
  wheel(21, -21, steer);
  wheel(21, 21, steer);
  wheel(-20, -22, 0);
  wheel(-20, 22, 0);

  // Body: tapered nose, side pods, seat.
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(38, 0);
  ctx.quadraticCurveTo(34, -15, 14, -17);
  ctx.lineTo(-14, -19);
  ctx.quadraticCurveTo(-32, -18, -32, -8);
  ctx.lineTo(-32, 8);
  ctx.quadraticCurveTo(-32, 18, -14, 19);
  ctx.lineTo(14, 17);
  ctx.quadraticCurveTo(34, 15, 38, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 14, 30, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Racing stripe + nose number.
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.moveTo(37, -4.5);
  ctx.lineTo(8, -4.5);
  ctx.lineTo(8, 4.5);
  ctx.lineTo(37, 4.5);
  ctx.quadraticCurveTo(39, 0, 37, -4.5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(22, 0, 8.5, 0, 6.29);
  ctx.fill();
  text(ctx, String(kart.id + 1), 22, 1, 13, '#22283a', 'center');
  // Side pods.
  ctx.fillStyle = kart.accent;
  roundRect(ctx, -16, -23, 30, 8, 4);
  ctx.fill();
  roundRect(ctx, -16, 15, 30, 8, 4);
  ctx.fill();
  // Spoiler.
  ctx.fillStyle = kart.accent;
  roundRect(ctx, -38, -21, 9, 42, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(-38, -21, 3, 42);
  // Seat + driver.
  ctx.fillStyle = '#262b3a';
  roundRect(ctx, -18, -12, 24, 24, 8);
  ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.arc(-4, 0, 11.5, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.arc(-4, 0, 11.5, -0.55, 0.55);
  ctx.lineTo(-4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#bfe9ff';
  roundRect(ctx, 1, -8, 7, 16, 3.5);
  ctx.fill();
  // Exhausts.
  ctx.fillStyle = '#9aa3b5';
  ctx.beginPath();
  ctx.arc(-33, -11, 4, 0, 6.29);
  ctx.arc(-33, 11, 4, 0, 6.29);
  ctx.fill();

  if (kart.shieldT > 0) {
    ctx.strokeStyle = `rgba(120, 225, 255, ${0.65 + Math.sin(time * 6) * 0.25})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, 6.29);
    ctx.stroke();
    ctx.fillStyle = 'rgba(120, 225, 255, 0.13)';
    ctx.fill();
  }
  ctx.restore();

  if (kart.spinT > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y - 40);
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + (i / 3) * 6.283;
      text(ctx, '★', Math.cos(a) * 20, Math.sin(a) * 7, 19, '#ffd166', 'center');
    }
    ctx.restore();
  }
}

function drawKartLabel(ctx, kart, time) {
  const y = kart.y - 52;
  if (kart.isPlayer) {
    const bounce = Math.sin(time * 5) * 4;
    ctx.fillStyle = '#ffb02e';
    ctx.beginPath();
    ctx.moveTo(kart.x - 11, y - 16 + bounce);
    ctx.lineTo(kart.x + 11, y - 16 + bounce);
    ctx.lineTo(kart.x, y - 2 + bounce);
    ctx.closePath();
    ctx.fill();
    text(ctx, 'YOU', kart.x, y - 30 + bounce, 17, '#ffd98a', 'center');
  } else {
    text(ctx, `${kart.position} ${kart.name}`, kart.x, y, 15, 'rgba(255,247,232,0.92)', 'center', 700);
  }
}

// ---- item icons -----------------------------------------------------------------
export function drawItemIcon(ctx, item, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 44;
  ctx.scale(s, s);
  if (item === 'boost') {
    const flame = ctx.createLinearGradient(0, 20, 0, -22);
    flame.addColorStop(0, '#ff6a2a');
    flame.addColorStop(0.6, '#ffb02e');
    flame.addColorStop(1, '#fff0b0');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.quadraticCurveTo(15, -4, 11, 10);
    ctx.quadraticCurveTo(7, 22, 0, 22);
    ctx.quadraticCurveTo(-7, 22, -11, 10);
    ctx.quadraticCurveTo(-15, -4, 0, -24);
    ctx.fill();
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.ellipse(0, 10, 5.5, 9, 0, 0, 6.29);
    ctx.fill();
  } else if (item === 'shield') {
    ctx.fillStyle = '#3a9bdc';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.quadraticCurveTo(17, -16, 18, -12);
    ctx.quadraticCurveTo(18, 8, 0, 23);
    ctx.quadraticCurveTo(-18, 8, -18, -12);
    ctx.quadraticCurveTo(-17, -16, 0, -22);
    ctx.fill();
    ctx.strokeStyle = '#cdefff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 1, 9, 0.3, 2.4);
    ctx.stroke();
  } else if (item === 'oil') {
    ctx.fillStyle = '#232038';
    ctx.beginPath();
    ctx.ellipse(0, 8, 19, 12, 0, 0, 6.29);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.quadraticCurveTo(12, -4, 9, 4);
    ctx.quadraticCurveTo(5, 12, 0, 12);
    ctx.quadraticCurveTo(-5, 12, -9, 4);
    ctx.quadraticCurveTo(-12, -4, 0, -24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 150, 255, 0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(-3, 6, 11, 6, 0, 0.4, 2.7);
    ctx.stroke();
  } else if (item === 'spark') {
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283 - Math.PI / 2;
      const r = i % 2 ? 10 : 22;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff8dc';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
}

// ---- HUD ------------------------------------------------------------------------
function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x, y, w, h, 0.72);
  const scaleX = (w - 26) / 2380, scaleY = (h - 26) / 1580;
  const scale = Math.min(scaleX, scaleY);
  const ox = x + (w - 2380 * scale) / 2, oy = y + (h - 1580 * scale) / 2;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  trackPath(ctx);
  ctx.strokeStyle = 'rgba(255, 244, 214, 0.9)';
  ctx.lineWidth = 95;
  ctx.lineJoin = 'round';
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#46506b';
  ctx.lineWidth = 62;
  ctx.stroke();
  for (const kart of state.karts) {
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = kart.isPlayer ? 16 : 8;
    ctx.beginPath();
    ctx.arc(kart.x, kart.y, kart.isPlayer ? 52 : 40, 0, 6.29);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawHUD(ctx, state, ui) {
  const player = state.player;
  // Position + lap, top left.
  panel(ctx, 22, 20, 212, 118);
  text(ctx, ordinal(player.position), 44, 66, 62, '#ffd98a');
  text(ctx, '/ 8', 158, 80, 26, 'rgba(255,247,232,0.75)');
  text(ctx, `LAP ${player.lap}/${LAPS}`, 44, 116, 27, '#fff7e8');
  if (player.lap === LAPS && !player.finished) {
    text(ctx, 'FINAL LAP!', 150, 116, 20, '#ff9d5c');
  }
  // Race clock, top centre.
  panel(ctx, VIEW_W / 2 - 118, 20, 236, 64);
  text(ctx, formatTime(state.time), VIEW_W / 2, 44, 34, '#fff7e8', 'center');
  const lapInfo = player.bestLap ? `best ${formatTime(player.bestLap)}` : 'Ember Bay GP';
  text(ctx, lapInfo, VIEW_W / 2, 70, 16, 'rgba(255,247,232,0.72)', 'center', 700);
  // Minimap, top right.
  drawMinimap(ctx, state, VIEW_W - 252, 20, 230, 168);
  // Standings, left edge.
  const sorted = [...state.karts].sort((a, b) => a.position - b.position);
  panel(ctx, 22, 152, 168, 8 * 27 + 18, 0.66);
  sorted.forEach((kart, i) => {
    const y = 152 + 24 + i * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255, 176, 46, 0.3)';
      roundRect(ctx, 30, y - 12, 152, 24, 7);
      ctx.fill();
    }
    text(ctx, String(i + 1), 44, y, 18, '#ffd98a', 'center');
    ctx.fillStyle = kart.color;
    ctx.beginPath();
    ctx.arc(66, y, 8, 0, 6.29);
    ctx.fill();
    text(ctx, kart.name, 82, y, 18, kart.isPlayer ? '#ffffff' : 'rgba(255,247,232,0.88)');
    if (kart.finished) text(ctx, '🏁', 168, y, 16, '#fff', 'center');
  });
  // Item slot, bottom left.
  panel(ctx, 22, VIEW_H - 138, 196, 116);
  text(ctx, 'ITEM', 40, VIEW_H - 116, 16, 'rgba(255,247,232,0.7)');
  if (player.item) {
    const pulse = 1 + Math.sin(ui.time * 6) * 0.05;
    drawItemIcon(ctx, player.item, 72, VIEW_H - 72, 58 * pulse);
    text(ctx, ITEMS[player.item].name, 112, VIEW_H - 84, 19, '#ffd98a');
    text(ctx, 'SPACE / click', 112, VIEW_H - 58, 15, 'rgba(255,247,232,0.75)', 'left', 700);
  } else {
    ctx.strokeStyle = 'rgba(255,247,232,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 7]);
    roundRect(ctx, 44, VIEW_H - 100, 56, 56, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, 'grab a ?', 112, VIEW_H - 84, 18, 'rgba(255,247,232,0.75)');
    text(ctx, 'item box', 112, VIEW_H - 58, 15, 'rgba(255,247,232,0.6)', 'left', 700);
  }
  // Speed, bottom right.
  panel(ctx, VIEW_W - 218, VIEW_H - 118, 196, 96);
  const kmh = Math.round(Math.abs(player.speed) * 0.55);
  text(ctx, String(kmh), VIEW_W - 128, VIEW_H - 82, 52, player.boostT > 0 ? '#ffb02e' : '#fff7e8', 'center');
  text(ctx, 'km/h', VIEW_W - 128, VIEW_H - 42, 17, 'rgba(255,247,232,0.7)', 'center', 700);
  if (player.drifting || player.driftCharge > 0.05) {
    const frac = Math.min(1, player.driftCharge / 1.05);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, VIEW_W - 202, VIEW_H - 134, 164, 10, 5);
    ctx.fill();
    ctx.fillStyle = frac >= 1 ? '#7fe7ff' : '#ffb02e';
    roundRect(ctx, VIEW_W - 202, VIEW_H - 134, 164 * frac, 10, 5);
    ctx.fill();
    text(ctx, frac >= 1 ? 'DRIFT BOOST READY!' : 'drifting…', VIEW_W - 120, VIEW_H - 148, 15, '#ffd98a', 'center');
  }
  if (Math.abs(player.speed) > 70 && player.trackAngle !== undefined
    && Math.abs(wrapAngle(player.angle - player.trackAngle)) > 2.25) {
    text(ctx, '⚠ WRONG WAY!', VIEW_W / 2, 196, 38, '#ff6a5c', 'center');
  }
  if (player.surface === 'grass' || player.surface === 'sand' || player.surface === 'water') {
    text(ctx, player.surface === 'water' ? 'IN THE BAY! get back to the road' : 'off-road — slow!',
      VIEW_W / 2, VIEW_H - 44, 21, '#ff9d5c', 'center');
  }
  if (ui.muted) text(ctx, 'muted (M)', VIEW_W - 40, VIEW_H - 140, 15, 'rgba(255,247,232,0.6)', 'right', 700);
}

// ---- screens ----------------------------------------------------------------------
function drawTitle(ctx, ui) {
  const grad = ctx.createLinearGradient(0, 0, VIEW_W, 0);
  grad.addColorStop(0, 'rgba(10, 16, 38, 0.88)');
  grad.addColorStop(0.58, 'rgba(10, 16, 38, 0.55)');
  grad.addColorStop(1, 'rgba(10, 16, 38, 0.08)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  text(ctx, '🏮 LANTERN CUP KART', 56, 92, 58, '#ffd98a');
  text(ctx, 'Ember Bay Grand Prix — 4 laps, 8 karts, one glowing trophy', 58, 140, 23, '#fff7e8');
  text(ctx, 'Race the harbour circuit at dusk. Drift the bends to charge a boost,', 58, 190, 20, 'rgba(255,247,232,0.92)', 'left', 600);
  text(ctx, 'grab item boxes, and take the boardwalk shortcut if you dare.', 58, 218, 20, 'rgba(255,247,232,0.92)', 'left', 600);

  panel(ctx, 56, 252, 560, 196, 0.78);
  const rows = [
    ['W / ↑', 'accelerate    S / ↓ brake & reverse'],
    ['A D / ← →', 'steer (or hold mouse: steer + go)'],
    ['SHIFT', 'hold + steer to drift → release = boost'],
    ['SPACE / click', 'use item'],
    ['P / Esc', 'pause        M  mute        R  restart'],
  ];
  rows.forEach(([key, what], i) => {
    const y = 286 + i * 34;
    text(ctx, key, 80, y, 19, '#ffd98a');
    text(ctx, what, 252, y, 19, '#fff7e8', 'left', 600);
  });

  panel(ctx, 56, 466, 560, 118, 0.78);
  text(ctx, 'ITEM BOXES', 80, 492, 17, 'rgba(255,247,232,0.75)');
  Object.keys(ITEMS).forEach((item, i) => {
    const x = 112 + i * 138;
    drawItemIcon(ctx, item, x, 532, 46);
    text(ctx, ITEMS[item].name, x, 566, 15, '#fff7e8', 'center', 700);
  });

  const pulse = 0.75 + Math.sin(ui.time * 4) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  text(ctx, '▶  Press ENTER or click to race', 58, 648, 32, '#ffb02e');
  ctx.restore();
  text(ctx, 'You start 6th on the grid. Cross the finish first to lift the Lantern Cup.', 58, 692, 19, 'rgba(255,247,232,0.85)', 'left', 600);
}

function drawFinish(ctx, state, ui) {
  ctx.fillStyle = 'rgba(10, 14, 34, 0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const sorted = [...state.karts].sort((a, b) => a.position - b.position);
  const player = state.player;
  const headline = player.position === 1
    ? '🏆 YOU WIN THE LANTERN CUP!'
    : `You finished ${ordinal(player.position)}`;
  text(ctx, headline, VIEW_W / 2, 74, 52, player.position === 1 ? '#ffd98a' : '#fff7e8', 'center');
  text(ctx, `Ember Bay Grand Prix · ${LAPS} laps · your time ${formatTime(player.finishTime ?? state.time)}`
    + (player.bestLap ? ` · best lap ${formatTime(player.bestLap)}` : ''),
  VIEW_W / 2, 118, 21, 'rgba(255,247,232,0.9)', 'center', 600);

  // Podium with the top three karts.
  const podium = [
    { kart: sorted[1], x: VIEW_W / 2 - 210, h: 86, label: '2' },
    { kart: sorted[0], x: VIEW_W / 2, h: 132, label: '1' },
    { kart: sorted[2], x: VIEW_W / 2 + 210, h: 58, label: '3' },
  ];
  const baseY = 430;
  for (const step of podium) {
    ctx.fillStyle = step.label === '1' ? '#c9922e' : '#5a6a8d';
    roundRect(ctx, step.x - 88, baseY - step.h, 176, step.h, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(step.x - 88, baseY - step.h, 176, 12);
    text(ctx, step.label, step.x, baseY - step.h / 2 + 8, 52, '#ffffff', 'center');
    const display = { ...step.kart, x: step.x, y: baseY - step.h - 42, angle: -0.32, boostT: 0, shieldT: 0, spinT: 0 };
    drawKart(ctx, display, ui.time, 1.25);
    text(ctx, step.kart.name, step.x, baseY - step.h - 102, 24,
      step.kart.isPlayer ? '#ffd98a' : '#fff7e8', 'center');
  }
  if (player.position === 1) text(ctx, '🏮', VIEW_W / 2 - 252, baseY - 132 - 128, 46, '#ffd98a', 'center');
  if (player.position === 1) text(ctx, '🏮', VIEW_W / 2 + 252, baseY - 132 - 128, 46, '#ffd98a', 'center');

  // Full standings.
  panel(ctx, VIEW_W / 2 - 330, 452, 660, 8 * 34 + 24, 0.85);
  sorted.forEach((kart, i) => {
    const y = 452 + 32 + i * 34;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255, 176, 46, 0.32)';
      roundRect(ctx, VIEW_W / 2 - 314, y - 15, 628, 30, 8);
      ctx.fill();
    }
    text(ctx, ordinal(i + 1), VIEW_W / 2 - 268, y, 21, '#ffd98a', 'center');
    ctx.fillStyle = kart.color;
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 - 212, y, 11, 0, 6.29);
    ctx.fill();
    text(ctx, kart.name, VIEW_W / 2 - 188, y, 22, '#fff7e8');
    const when = kart.finished ? formatTime(kart.finishTime) : `+${Math.max(0, Math.round((sorted[0].totalProgress - kart.totalProgress) / 9))} m behind`;
    text(ctx, when, VIEW_W / 2 + 282, y, 20, 'rgba(255,247,232,0.85)', 'right', 700);
  });
  const pulse = 0.75 + Math.sin(ui.time * 4) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER or click to race again', VIEW_W / 2, 764, 25, '#ffb02e', 'center');
  ctx.restore();
}

// ---- frame --------------------------------------------------------------------------
export function render(ctx, state, cam, ui) {
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawWorld(ctx, cam, ui.time);
  for (const pad of state.pads) drawBoostPad(ctx, pad, ui.time);
  for (const oil of state.oils) drawOil(ctx, oil, ui.time);
  for (const box of state.boxes) drawItemBox(ctx, box, ui.time);
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, 6.29);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const drawOrder = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of drawOrder) drawKart(ctx, kart, ui.time);
  for (const shell of state.shells) drawShell(ctx, shell, ui.time);
  if (ui.phase !== 'title') for (const kart of state.karts) drawKartLabel(ctx, kart, ui.time);
  ctx.restore();

  // Dusk vignette.
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vig.addColorStop(0, 'rgba(20, 16, 60, 0)');
  vig.addColorStop(1, 'rgba(20, 16, 60, 0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  if (ui.phase === 'title') {
    drawTitle(ctx, ui);
    drawMinimap(ctx, state, VIEW_W - 252, 20, 230, 168);
    text(ctx, 'EMBER BAY CIRCUIT', VIEW_W - 137, 206, 16, 'rgba(255,247,232,0.85)', 'center');
  } else if (ui.phase === 'finish') {
    drawFinish(ctx, state, ui);
  } else {
    drawHUD(ctx, state, ui);
    if (ui.phase === 'countdown') {
      const n = Math.ceil(ui.countdown);
      const frac = ui.countdown - Math.floor(ui.countdown);
      ctx.save();
      ctx.globalAlpha = Math.min(1, frac * 2.4);
      const size = 150 - frac * 34;
      text(ctx, ui.countdown > 0.15 ? String(Math.max(1, n)) : 'GO!', VIEW_W / 2, VIEW_H / 2 - 90,
        ui.countdown > 0.15 ? size : 132, ui.countdown > 0.15 ? '#ffd98a' : '#7fe7a8', 'center');
      ctx.restore();
      text(ctx, 'Hold W to launch — drift with SHIFT, items with SPACE', VIEW_W / 2, VIEW_H / 2 + 6,
        22, 'rgba(255,247,232,0.92)', 'center', 700);
    }
    if (ui.message && ui.messageT > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ui.messageT);
      text(ctx, ui.message, VIEW_W / 2, 150, 40, '#ffd98a', 'center');
      ctx.restore();
    }
    if (ui.phase === 'paused') {
      ctx.fillStyle = 'rgba(10, 14, 34, 0.55)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      panel(ctx, VIEW_W / 2 - 240, VIEW_H / 2 - 130, 480, 260, 0.9);
      text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 78, 46, '#ffd98a', 'center');
      text(ctx, 'P / Esc — resume', VIEW_W / 2, VIEW_H / 2 - 18, 22, '#fff7e8', 'center', 600);
      text(ctx, 'R — restart race', VIEW_W / 2, VIEW_H / 2 + 22, 22, '#fff7e8', 'center', 600);
      text(ctx, 'M — mute', VIEW_W / 2, VIEW_H / 2 + 62, 22, '#fff7e8', 'center', 600);
    }
  }
}
