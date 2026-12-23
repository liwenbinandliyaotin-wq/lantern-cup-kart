# lantern-cup-kart
[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/liwenbinandliyaotin-wq/lantern-cup-kart/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/liwenbinandliyaotin-wq/lantern-cup-kart/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Lantern Cup Kart — Ember Bay Grand Prix.** A top-down kart racer around a
harbour circuit at dusk: eight karts on the grid, four laps, item boxes,
drift boosts, and a narrow boardwalk shortcut across the northern bay for
drivers feeling brave. You start 6th; cross the finish first to lift the
Lantern Cup.

All art is drawn in code on a canvas (water, island, lanterns, boats, karts);
all sound is synthesized with WebAudio (engine, drift screech, item jingles).
No build step, no network, no external assets — open `game/index.html` via any
static server (`node serve.ts`, then http://localhost:8080).

## The race

- **Track** — a closed-loop spline circuit with kerbs, sand shoulders, grass
  and bay water that all slow you down differently, boost pads on the
  straights, and a signed boardwalk shortcut that cuts the northern dip.
- **Rivals** — seven AI drivers (Pip, Marlow, Sable, Juno, Otis, Vera, Bram)
  who follow racing lines, drift the long bends, dodge oil, spend items with
  intent, and rubber-band just enough to keep the pack honest.
- **Items** — item boxes hand out comeback-weighted gear: **Ember Boost**
  (lantern-fire burst), **Tide Shield** (blocks one hit), **Oil Slick**
  (dropped behind you), and **Spark Shell** (homes on the kart ahead).
  Leaders get defensive gear; trailers get fireworks.
- **Drifting** — hold SHIFT while steering to slide and charge; release for a
  mini-turbo, hold longer for the blue-flame version.
- **Race craft** — live position and lap counter, standings tower, minimap,
  speedometer, lap timing, countdown start, podium and full results.

## Controls

- **W / ↑** accelerate · **S / ↓** brake & reverse · **A D / ← →** steer
- **SHIFT** hold while steering to drift, release for boost
- **SPACE / click** use item · hold mouse to steer and go
- **P / Esc** pause · **M** mute · **R** restart

## Layout

- `game/` — the static game (`index.html` + ES modules in `game/src/`:
  `track.js` circuit geometry, `race.js` simulation, `render.js` drawing,
  `audio.js` synthesized sound, `main.js` input and phases)
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json`
- `tests/game.test.mjs` — `node --test tests/game.test.mjs` covers track geometry, lap
  counting, ranking, item effects and a full AI race simulation
- `shots.json` — the deterministic screenshot poses (`?shot=start|play|end`)
