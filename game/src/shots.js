// Screenshot scenes behind ?shot=start|play|battle|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, driven
// by an autopilot that steers at a lookahead point on the centreline, so the
// frame is what a real race looks like and the same seed gives the same frame.
import { STEP } from './config.js';
import { EVENT_OVER, SCREEN_OVER, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './world.js';

const START_SECONDS = 2.5;
const PLAY_SECONDS = 24;
const BATTLE_SECONDS = 34;
const END_LIMIT_SECONDS = 600;
const SAMPLE = STEP;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Autopilot: throttle on, steer toward a lookahead point on the line. */
export function autopilot(world) {
  const player = world.player;
  const track = world.track;
  const look = track.pointAt(player.progress + 110 + player.speed * 0.3);
  const want = Math.atan2(look[1] - player.y, look[0] - player.x);
  let d = want - player.heading;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return {
    up: true,
    down: false,
    left: d < -0.06,
    right: d > 0.06,
    mouse: { down: false, x: 0, y: 0 },
  };
}

/** Step the world while the countdown runs, then hand over to racing. */
function runCountdown(world, audio) {
  for (let i = 0; i < 3.4 / SAMPLE; i += 1) {
    world.step(SAMPLE, { up: false, down: false, left: false, right: false, mouse: { down: false, x: 0, y: 0 } }, audio);
    if (world.screen === SCREEN_PLAY) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * start: title screen after a short idle. play: mid-race, lap 2, pack racing.
 * battle: late race, lap 3, close fight for the lead. end: a finished race
 * (the autopilot is quick enough to win on the oval, so it shows results).
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'battle' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / SAMPLE; i += 1) world.step(SAMPLE, {}, null);
    return { screen: SCREEN_TITLE };
  }
  world.startRace();
  runCountdown(world, null);
  const limit = name === 'end' ? END_LIMIT_SECONDS : name === 'battle' ? BATTLE_SECONDS : PLAY_SECONDS;
  for (let i = 0; i < limit / SAMPLE; i += 1) {
    const ev = world.step(SAMPLE, autopilot(world), null);
    if (ev & EVENT_OVER) break;
    // The play scene wants lap 2 with the pack around: stop early once the
    // player is mid-lap-2 and close to a rival.
    if (name === 'play' && world.lap === 2 && world.player.progress > world.trackLength * 1.5) break;
    if (name === 'battle' && world.lap === 3 && world.player.progress > world.trackLength * 2.6) break;
  }
  if (world.screen === SCREEN_RESULTS || world.screen === SCREEN_OVER) {
    return { screen: world.screen };
  }
  return { screen: SCREEN_PLAY };
}
