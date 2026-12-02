# APEX RUSH

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/nimble-ibis-68/apex-rush/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/nimble-ibis-68/apex-rush/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down racing game built for the [make.fun best racing game bounty](https://make.fun/bounty/best-racing-game-20261202-2000): three circuits, four cars, three laps, three lives — beat the pack.

## Play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and open http://localhost:8080).

- **Drive:** WASD / arrow keys — or hold the mouse to steer toward the pointer and throttle
- **Pause:** P or Esc — **Mute:** M — **Restart / next circuit:** Enter on the results screen

Three circuits — Sunset Oval, Harbor Hairpins, Mountain Pass — each 3 laps against three rivals (VEX, NOVA, JUNO) with their own pace and racing line. Green boost pads give a speed burst and points, gold stars score, and the walls cost a life: three hard crashes and the race is over. The HUD shows the lap counter, your position (P1–P4), a live speed readout in km/h, race and best-lap times, score, lives, and a minimap with every car on it. Finish the race for a position bonus; the best score per circuit is saved locally.

## Screenshots

| | |
| --- | --- |
| Title screen with circuit select | Mid-race, lap 2, pack racing |
| Lap 3 battle on Harbor Hairpins | Race results with score breakdown |

See `screenshots/` (the first by name is the cover).

## Layout

- `game/` — the playable game as static files, no network requests, no build step
- `game/src/` — the source, one job per file: `config.js` (tuning + the three circuits), `random.js` (seeded RNG), `track.js` (Catmull-Rom loop, centreline lookup), `input.js` (keyboard/mouse), `cars.js` (player + rival physics), `world.js` (race state, laps, score, lives, pickups), `render.js` (track, cars, HUD, minimap, screens), `audio.js` (synthesised WebAudio sounds), `shots.js` (screenshot staging + autopilot), `main.js` (fixed 1/60 loop)
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`
- `shots.json` — the four screenshot scenes (`?shot=start|play|battle|end&seed=N`)
- `shot.mjs` — the screenshot and play-test driver (Chrome DevTools Protocol)

## License

MIT — see `LICENSE`.
