// APEX RUSH race state: countdown, racing, results. One world per race;
// the render layer reads `state` and draws the screen for it.
import {
  BEST_KEY, BOOST_POINTS, BOOST_SPOTS, COIN_POINTS, COIN_SPOTS,
  CRASH_SPEED, FINISH_POSITION_BONUS, LAP_TIME_BONUS_BASE, LAPS,
  PLAYER, RIVALS, START_COUNTDOWN, TRACKS,
} from './config.js';
import { Track } from './track.js';
import { Car } from './cars.js';
import { makeRng } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_RESULTS = 'results';
export const EVENT_OVER = 1;

const PLAYER_COLOR = '#ff5a3c';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function bestScores() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveBest(trackId, score) {
  const all = bestScores();
  if (!all[trackId] || score > all[trackId]) {
    all[trackId] = score;
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(all));
    } catch {
      // Private mode: bests just do not persist.
    }
  }
  return all[trackId];
}

export class World {
  constructor(trackIndex = 0, seed = 1) {
    this.trackIndex = trackIndex;
    this.seed = seed;
    this.rng = makeRng(seed * 7919 + trackIndex * 131);
    this.trackDef = TRACKS[trackIndex];
    this.track = new Track(this.trackDef);
    this.reset();
  }

  reset() {
    this.screen = SCREEN_TITLE;
    this.time = 0;
    this.raceTime = 0;
    this.countdown = START_COUNTDOWN;
    this.lastCount = Math.ceil(START_COUNTDOWN);
    this.score = 0;
    this.lives = 3;
    this.finished = false;
    this.finishPosition = 0;
    this.results = null;
    this.message = '';
    this.messageUntil = 0;
    this.best = bestScores()[this.trackDef.id] || 0;
    this.lapTimes = [];
    this.lapStart = 0;
    this.bestLap = null;
    this.lastLapShown = 1;
    this.cars = [];
    // Player starts at the back of the grid; rivals ahead of it.
    const slots = [
      { lateral: -24, isPlayer: true },
      { lateral: 24, isPlayer: false },
      { lateral: -24, isPlayer: false },
      { lateral: 24, isPlayer: false },
    ];
    const defs = [null, ...RIVALS];
    for (let i = 0; i < 4; i += 1) {
      const pose = this.track.startPose(i, slots[i].lateral);
      const car = new Car({
        x: pose.x,
        y: pose.y,
        heading: pose.heading,
        color: i === 0 ? PLAYER_COLOR : RIVALS[i - 1].color,
        name: i === 0 ? 'YOU' : RIVALS[i - 1].name,
        isPlayer: i === 0,
      });
      car.lastS = this.track.nearest(pose.x, pose.y).s;
      car.progress = car.lastS - this.track.length; // behind the line: lap 1
      car.wobble = this.rng() * Math.PI * 2;
      car.skill = i === 0 ? 1 : RIVALS[i - 1].skill;
      this.cars.push(car);
    }
    this.player = this.cars[0];
    // Boost pads and coins are fixed spots on the lap; each is live until
    // collected, then comes back next lap.
    this.boosts = BOOST_SPOTS.map((f) => ({ frac: f, taken: false }));
    this.coins = COIN_SPOTS.map((f, i) => ({
      frac: f,
      lateral: i % 2 === 0 ? -26 : 26,
      taken: false,
    }));
    this.pickupFlash = 0;
  }

  get trackLength() {
    return this.track.length;
  }

  get lap() {
    return clamp(Math.floor(this.player.progress / this.trackLength) + 1, 1, LAPS);
  }

  /** Race position of a car (1..4) by total progress. */
  positionOf(car) {
    let pos = 1;
    for (const other of this.cars) {
      if (other !== car && other.progress > car.progress) pos += 1;
    }
    return pos;
  }

  get position() {
    return this.positionOf(this.player);
  }

  get speedKmh() {
    return Math.round(Math.abs(this.player.speed) * 0.36);
  }

  startRace() {
    this.reset();
    this.screen = SCREEN_COUNTDOWN;
    this.countdown = START_COUNTDOWN;
    this.lastCount = Math.ceil(START_COUNTDOWN);
  }

  toTitle() {
    this.reset();
    this.screen = SCREEN_TITLE;
  }

  nextTrack() {
    return new World((this.trackIndex + 1) % TRACKS.length, this.seed);
  }

  showMessage(text, seconds = 1.6) {
    this.message = text;
    this.messageUntil = this.time + seconds;
  }

  /** One fixed step. `input` is { throttle, brake, steer, mouse } for the player. Returns event flags. */
  step(dt, input, audio) {
    this.time += dt;
    if (this.screen === SCREEN_COUNTDOWN) {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount && n > 0) {
        this.lastCount = n;
        if (audio) audio.count(false);
      }
      if (this.countdown <= 0) {
        this.screen = SCREEN_PLAY;
        this.raceTime = 0;
        this.lapStart = 0;
        if (audio) audio.count(true);
      }
      return 0;
    }
    if (this.screen !== SCREEN_PLAY) return 0;
    this.raceTime += dt;
    const now = this.time;
    const player = this.player;
    // Steering from the mouse: hold the button and the car aims at the
    // pointer; keys override the mouse while any of them is held.
    let steer = 0;
    if (input.left) steer -= 1;
    if (input.right) steer += 1;
    let throttle = input.up;
    let brake = input.down;
    if (input.mouse && input.mouse.down && !input.left && !input.right) {
      const dx = input.mouse.x - player.x;
      const dy = input.mouse.y - player.y;
      const want = Math.atan2(dy, dx);
      let d = want - player.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      steer = clamp(d * 1.8, -1, 1);
      throttle = true;
    }
    const wallHit = player.drive(dt, {
      throttle,
      brake,
      steer,
      now,
      track: this.track,
      offTrackSlow: player.offTrack,
    });
    if (wallHit > 0 && now > player.invulnerableUntil) this.crash(player, wallHit, audio);
    // Rivals: target speed scales with the track and their skill; a little
    // rubber-banding keeps the pack honest without feeling scripted.
    for (let i = 1; i < this.cars.length; i += 1) {
      const car = this.cars[i];
      const gap = player.progress - car.progress;
      const band = clamp(gap / 800, -0.06, 0.08);
      const target = PLAYER.maxSpeed * this.trackDef.aiSpeed * car.skill * (1 + band);
      const hit = car.aiDrive(dt, this.track, target, now, car.wobble);
      if (hit > CRASH_SPEED * 1.4) {
        car.speed *= 0.5;
      }
    }
    this.checkPickups(audio);
    this.checkLap(audio);
    // Car-to-car bumps: a nudge, not a pile-up.
    for (let i = 0; i < this.cars.length; i += 1) {
      for (let j = i + 1; j < this.cars.length; j += 1) {
        const a = this.cars[i];
        const b = this.cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = a.radius + b.radius + 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const hard = Math.abs(a.speed - b.speed) > 240;
          if (hard && now > player.invulnerableUntil && (a.isPlayer || b.isPlayer)) {
            this.crash(player, 320, audio);
          }
        }
      }
    }
    if (this.lives <= 0) {
      this.endRace(false, audio);
      return EVENT_OVER;
    }
    if (this.finished) {
      this.endRace(true, audio);
      return EVENT_OVER;
    }
    return 0;
  }

  crash(player, severity, audio) {
    if (severity < CRASH_SPEED) return;
    this.lives -= 1;
    player.invulnerableUntil = this.time + 2;
    player.respawn(this.track);
    this.showMessage(this.lives > 0 ? 'CRASH! — a life lost' : 'CRASH!');
    if (audio) audio.crash();
  }

  checkPickups(audio) {
    const player = this.player;
    const s = ((player.progress % this.trackLength) + this.trackLength) % this.trackLength;
    const frac = s / this.trackLength;
    for (const pad of this.boosts) {
      if (pad.taken) continue;
      if (Math.abs(frac - pad.frac) < 0.012 && Math.abs(player.near.lateral) < 30) {
        pad.taken = true;
        player.boostUntil = this.time + 1.6;
        this.score += BOOST_POINTS;
        this.pickupFlash = this.time + 0.5;
        this.showMessage(`BOOST! +${BOOST_POINTS}`);
        if (audio) audio.boost();
      }
    }
    for (const coin of this.coins) {
      if (coin.taken) continue;
      if (Math.abs(frac - coin.frac) < 0.01 && Math.abs(player.near.lateral - coin.lateral) < 22) {
        coin.taken = true;
        this.score += COIN_POINTS;
        this.showMessage(`+${COIN_POINTS}`);
        if (audio) audio.pickup();
      }
    }
  }

  checkLap(audio) {
    const lap = this.lap;
    if (lap > this.lastLapShown) {
      const t = this.raceTime - this.lapStart;
      this.lapTimes.push(t);
      this.lapStart = this.raceTime;
      if (this.bestLap === null || t < this.bestLap) this.bestLap = t;
      // A quick lap pays: the faster the lap, the bigger the bonus.
      const bonus = Math.max(100, Math.round(LAP_TIME_BONUS_BASE - t * 12));
      this.score += bonus;
      this.showMessage(`LAP ${lap - 1} DONE · ${t.toFixed(1)}s · +${bonus}`);
      if (audio) audio.lap();
      // Pickups come back every lap.
      this.boosts.forEach((b) => {
        b.taken = false;
      });
      this.coins.forEach((c) => {
        c.taken = false;
      });
      this.lastLapShown = lap;
    }
    if (this.player.progress >= LAPS * this.trackLength) {
      this.finished = true;
      this.finishPosition = this.position;
    }
  }

  endRace(finished, audio) {
    const total = this.raceTime;
    let positionBonus = 0;
    if (finished) {
      positionBonus = FINISH_POSITION_BONUS[this.finishPosition - 1] || 0;
      this.score += positionBonus;
      if (this.bestLap !== null && this.lapTimes.length === 0) this.lapTimes.push(total);
    }
    this.best = saveBest(this.trackDef.id, this.score);
    this.results = {
      finished,
      position: finished ? this.finishPosition : this.position,
      totalTime: total,
      bestLap: this.bestLap,
      lapTimes: [...this.lapTimes],
      positionBonus,
      score: this.score,
      best: this.best,
      laps: this.lap,
    };
    this.screen = finished ? SCREEN_RESULTS : SCREEN_OVER;
    if (audio) {
      if (finished) audio.finish();
      else audio.crash();
    }
  }
}
