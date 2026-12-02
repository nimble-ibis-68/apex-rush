// APEX RUSH entry point: fixed 1/60 loop, screen flow, and the ?shot=
// staging hook the screenshot driver uses. Plain ES modules, no build.
import { FIELD, STEP, TRACKS } from './config.js';
import { seedFromQuery } from './random.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { World, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './world.js';
import { Renderer, TRACK_CARDS } from './render.js';
import { autopilot, stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
canvas.width = FIELD.width;
canvas.height = FIELD.height;

const params = new URLSearchParams(location.search);
const seed = seedFromQuery(location.search);
const shotName = params.get('shot');
const autopilotMode = params.get('autopilot') === '1';
const trackParam = Number(params.get('track'));
const trackIndex = Number.isInteger(trackParam) && trackParam >= 0 && trackParam < TRACKS.length ? trackParam : 0;

const input = new Input(canvas);
const audio = new AudioEngine();
const renderer = new Renderer(canvas);
let world = new World(trackIndex, seed);
let shotScreen = null;

if (shotName) {
  shotScreen = stageShot(shotName, world);
  // A staged scene is a still frame: draw it once and flag readiness.
  renderer.draw(world, input);
  updateStatus();
  window.__shotReady = true;
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    acc += elapsed;
    handleScreens();
    if (!world.paused) {
      while (acc >= STEP) {
        // ?autopilot=1 drives the player with the screenshot autopilot, so a
        // headless play-test can race real laps without a human at the keys.
        const ev = world.step(STEP, autopilotMode ? autopilot(world) : input, audio);
        void ev;
        acc -= STEP;
      }
    } else {
      acc = 0;
    }
    window.__world = world;
    audio.setEngine(Math.abs(world.player.speed) / 560, world.screen === SCREEN_PLAY && !world.paused);
    renderer.draw(world, input);
    if (world.paused) {
      const ctx = renderer.ctx;
      ctx.fillStyle = 'rgba(8,10,18,0.6)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.font = 'bold 64px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.fillText('PAUSED', FIELD.width / 2, 360);
      ctx.font = '22px system-ui, sans-serif';
      ctx.fillText('P / Esc to resume', FIELD.width / 2, 410);
    }
    updateStatus();
    input.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function handleScreens() {
  if (input.pressed('KeyM')) {
    audio.ensure();
    audio.toggleMute();
  }
  if (world.screen === SCREEN_TITLE) {
    for (let i = 0; i < TRACKS.length; i += 1) {
      if (input.pressed(`Digit${i + 1}`) || input.pressed(`Numpad${i + 1}`)) {
        audio.ensure();
        world = new World(i, seed);
        world.startRace();
        return;
      }
    }
    if (input.mouse.clicked) {
      for (let i = 0; i < TRACK_CARDS.length; i += 1) {
        const c = TRACK_CARDS[i];
        if (input.mouse.clickX >= c.x && input.mouse.clickX <= c.x + c.w
          && input.mouse.clickY >= c.y && input.mouse.clickY <= c.y + c.h) {
          audio.ensure();
          world = new World(i, seed);
          world.startRace();
          return;
        }
      }
    }
    return;
  }
  if (world.screen === SCREEN_PLAY || world.screen === SCREEN_COUNTDOWN) {
    if (input.pressed('KeyP') || input.pressed('Escape')) {
      world.paused = !world.paused;
    }
    return;
  }
  if (world.screen === SCREEN_RESULTS || world.screen === SCREEN_OVER) {
    if (input.pressed('Enter')) {
      audio.ensure();
      if (world.screen === SCREEN_RESULTS) world = world.nextTrack();
      else world = new World(world.trackIndex, seed);
      world.startRace();
    } else if (input.pressed('KeyT')) {
      world.toTitle();
    }
  }
}

function updateStatus() {
  if (!statusEl) return;
  const w = world;
  statusEl.textContent = w.screen === SCREEN_TITLE
    ? `APEX RUSH title · ${w.trackDef.name} · best ${w.best}`
    : `${w.trackDef.name} · lap ${w.lap}/3 · P${w.position}/4 · ${w.speedKmh} km/h · score ${w.score} · lives ${w.lives} · ${w.screen}`;
}
