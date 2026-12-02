// Car physics shared by the player and the rivals. A car has a position,
// a heading, a speed along its heading, and a lateral velocity that the
// grip bleeds off (so fast steering slides a little before it bites).
import { PLAYER } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Car {
  constructor({ x, y, heading, color, name, isPlayer }) {
    this.x = x;
    this.y = y;
    this.heading = heading;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.color = color;
    this.name = name;
    this.isPlayer = !!isPlayer;
    this.radius = PLAYER.radius;
    // Race progress: lap distance travelled (sums forward movement along the
    // track), current lap, and the nearest-centreline sample for the HUD.
    this.progress = 0;
    this.lap = 1;
    this.lastS = 0;
    this.offTrack = false;
    this.invulnerableUntil = 0;
    this.boostUntil = 0;
    this.spin = 0;
  }

  /** Arcade bicycle-ish model: throttle, brake, steering by speed. */
  drive(dt, { throttle, brake, steer, now, track, offTrackSlow }) {
    const maxSpeed = this.boostUntil > now ? PLAYER.maxSpeed * 1.45 : PLAYER.maxSpeed;
    if (throttle) this.speed += PLAYER.accel * dt;
    if (brake) this.speed -= PLAYER.brake * dt;
    if (!throttle && !brake) this.speed -= Math.sign(this.speed) * PLAYER.drag * 220 * dt;
    if (this.speed < 0 && !brake) this.speed = Math.min(0, this.speed + PLAYER.brake * dt);
    this.speed = clamp(this.speed, -PLAYER.maxReverse, offTrackSlow ? Math.min(maxSpeed, PLAYER.offTrackMax) : maxSpeed);
    if (Math.abs(this.speed) < 4 && !throttle && !brake) this.speed = 0;
    // Steering: less bite at top speed, none when standing still.
    const steerAuthority = clamp(Math.abs(this.speed) / 160, 0, 1) * (this.speed < 0 ? -1 : 1);
    this.heading += steer * PLAYER.steerRate * steerAuthority * dt;
    // Lateral slide: a little drift when steering hard at speed.
    this.lateralSpeed += -steer * Math.abs(this.speed) * 0.35 * dt;
    this.lateralSpeed *= Math.exp(-PLAYER.grip * dt);
    const fx = Math.cos(this.heading);
    const fy = Math.sin(this.heading);
    const nx = -fy;
    const ny = fx;
    this.x += (fx * this.speed + nx * this.lateralSpeed) * dt;
    this.y += (fy * this.speed + ny * this.lateralSpeed) * dt;
    // Track limits: past the outer edge the wall pushes back. Speed is cut
    // only on the first frame of contact, and the wall nudges the heading
    // back toward the track, so a brush with the wall is recoverable.
    const near = track.nearest(this.x, this.y);
    const limit = track.halfWidth + this.radius * 0.6;
    this.offTrack = near.dist > track.halfWidth - 6;
    let wallHit = 0;
    if (near.dist > limit) {
      const over = near.dist - limit;
      const px = this.x - nearPoint(track, near)[0];
      const py = this.y - nearPoint(track, near)[1];
      const d = Math.hypot(px, py) || 1;
      this.x -= (px / d) * over;
      this.y -= (py / d) * over;
      // Component of the heading pointing into the wall (outward normal).
      const vn = (Math.cos(this.heading) * px + Math.sin(this.heading) * py) / d;
      if (vn > 0) {
        if (!this.touchingWall) {
          wallHit = vn * Math.abs(this.speed) * 0.02 + Math.abs(this.speed) * 0.35;
          this.speed *= 0.55;
          this.lateralSpeed *= 0.3;
          // Reflect the heading off the wall a little, toward the track.
          const trackHeading = track.headings[near.index];
          this.heading += angleDiff(trackHeading, this.heading) * 0.35;
        } else {
          this.speed *= 0.985;
        }
      }
      this.touchingWall = true;
    } else {
      this.touchingWall = false;
    }
    // Progress along the lap, from the centreline sample (handles wrap).
    const ds = near.s - this.lastS;
    const wrapped = ds > track.length / 2 ? ds - track.length : ds < -track.length / 2 ? ds + track.length : ds;
    if (Math.abs(wrapped) < track.length / 4) this.progress += wrapped;
    this.lastS = near.s;
    this.near = near;
    return wallHit;
  }

  /** Simple rival brain: chase a lookahead point on the centreline. */
  aiDrive(dt, track, targetSpeed, now, wobble) {
    const look = track.pointAt(this.progress + 90 + this.speed * 0.25);
    const desired = Math.atan2(look[1] - this.y, look[0] - this.x);
    let steer = clamp(angleDiff(desired, this.heading) * 1.6, -1, 1);
    // Wobble: rivals are not on rails, they breathe around the line.
    steer += Math.sin(now * 0.7 + wobble) * 0.12;
    steer = clamp(steer, -1, 1);
    const throttle = this.speed < targetSpeed;
    const brake = this.speed > targetSpeed * 1.12;
    return this.drive(dt, { throttle, brake, steer, now, track, offTrackSlow: false });
  }

  /** Put the car back on the centreline after a crash, facing forward. */
  respawn(track) {
    const p = track.pointAt(this.lastS);
    const h = track.headingAt(this.lastS);
    this.x = p[0];
    this.y = p[1];
    this.heading = h;
    this.speed = 0;
    this.lateralSpeed = 0;
  }
}

function nearPoint(track, near) {
  return track.samples[near.index];
}

export { angleDiff };
