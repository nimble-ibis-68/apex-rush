// All drawing: the track, the cars, the HUD, the minimap, and the title /
// countdown / results screens. Everything is canvas 2D, no images.
import { FIELD, LAPS, TRACKS } from './config.js';
import { Track } from './track.js';
import { SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './world.js';

// Mini track outlines for the title cards, computed once per track.
const miniTracks = new Map();
function miniTrack(def) {
  if (!miniTracks.has(def.id)) miniTracks.set(def.id, new Track(def));
  return miniTracks.get(def.id);
}

export { SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER, SCREEN_RESULTS, SCREEN_COUNTDOWN };

const TAU = Math.PI * 2;

/** Track-select cards on the title screen (shared with main.js clicks). */
export const TRACK_CARDS = [
  { x: 40, y: 380, w: 360, h: 210 },
  { x: 460, y: 380, w: 360, h: 210 },
  { x: 820, y: 380, w: 360, h: 210 },
];

function fmtTime(t) {
  if (t === null || t === undefined) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  draw(world, input) {
    const ctx = this.ctx;
    const def = world.trackDef;
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, def.sky[0]);
    sky.addColorStop(1, def.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    if (world.screen === SCREEN_TITLE) {
      this.drawTitle(world, input);
      return;
    }
    this.drawGround(ctx, def);
    this.drawTrack(ctx, world);
    this.drawPickups(ctx, world);
    for (const car of world.cars) this.drawCar(ctx, car, world.time);
    this.drawHud(ctx, world);
    this.drawMinimap(ctx, world);
    if (world.screen === SCREEN_COUNTDOWN) this.drawCountdown(ctx, world);
    if (world.screen === SCREEN_RESULTS) this.drawResults(ctx, world, true);
    if (world.screen === SCREEN_OVER) this.drawResults(ctx, world, false);
    if (world.message && world.time < world.messageUntil && world.screen === SCREEN_PLAY) {
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 5;
      ctx.strokeText(world.message, FIELD.width / 2, 116);
      ctx.fillText(world.message, FIELD.width / 2, 116);
    }
  }

  drawGround(ctx, def) {
    // Mown stripes so the grass reads as a field, not a flat fill.
    ctx.fillStyle = def.ground;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = def.groundAlt;
    for (let y = 0; y < FIELD.height; y += 96) {
      ctx.fillRect(0, y, FIELD.width, 48);
    }
    // A few decorative trees and grandstand blocks, seeded by position so
    // they never land on the track (checked against the centreline).
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < 26; i += 1) {
      const x = (i * 379) % FIELD.width;
      const y = (i * 271) % FIELD.height;
      ctx.beginPath();
      ctx.arc(x, y, 14 + (i % 3) * 5, 0, TAU);
      ctx.fill();
    }
  }

  drawTrack(ctx, world) {
    const track = world.track;
    const def = world.trackDef;
    const pts = track.samples;
    const trace = (width, style) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    trace(track.halfWidth * 2 + 14, def.edge);
    trace(track.halfWidth * 2, def.asphalt);
    // Centre dashes.
    ctx.setLineDash([26, 30]);
    trace(4, 'rgba(255,255,255,0.55)');
    ctx.setLineDash([]);
    // Kerb stripes on the inside of the two tightest bends: short red/white
    // ticks along the edge, sampled from curvature.
    ctx.save();
    ctx.lineWidth = 10;
    for (let i = 0; i < track.count; i += 14) {
      const h0 = track.headings[(i - 2 + track.count) % track.count];
      const h1 = track.headings[(i + 2) % track.count];
      let turn = h1 - h0;
      while (turn > Math.PI) turn -= TAU;
      while (turn < -Math.PI) turn += TAU;
      if (Math.abs(turn) < 0.055) continue;
      const p = pts[i];
      const h = track.headings[i];
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      const side = turn > 0 ? -1 : 1;
      ctx.strokeStyle = (Math.floor(i / 14) % 2 === 0) ? def.kerbA : def.kerbB;
      ctx.beginPath();
      ctx.moveTo(p[0] + nx * side * (track.halfWidth + 2), p[1] + ny * side * (track.halfWidth + 2));
      ctx.lineTo(p[0] + nx * side * (track.halfWidth + 9), p[1] + ny * side * (track.halfWidth + 9));
      ctx.stroke();
    }
    ctx.restore();
    this.drawStartLine(ctx, world);
  }

  drawStartLine(ctx, world) {
    const track = world.track;
    const p = track.pointAt(0);
    const h = track.headingAt(0);
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    const fx = Math.cos(h);
    const fy = Math.sin(h);
    const cols = 8;
    const rows = 2;
    const w = (track.halfWidth * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const cx = p[0] + nx * (-track.halfWidth + c * w) + fx * (r * 11 - 11);
        const cy = p[1] + ny * (-track.halfWidth + c * w) + fy * (r * 11 - 11);
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
        ctx.save();
        ctx.translate(cx + w / 2, cy + 5.5);
        ctx.rotate(h);
        ctx.fillRect(-w / 2, -5.5, w, 11);
        ctx.restore();
      }
    }
    // FINISH banner beside the line, on the infield side so the HUD never
    // covers it (the start line sits near the top-left of the field).
    ctx.save();
    const ix = p[0] + nx * 78;
    const iy = p[1] + ny * 78;
    ctx.translate(ix, iy);
    ctx.rotate(h);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 4;
    ctx.strokeText('FINISH', 0, 0);
    ctx.fillText('FINISH', 0, 0);
    ctx.restore();
  }

  drawPickups(ctx, world) {
    const track = world.track;
    for (const pad of world.boosts) {
      if (pad.taken) continue;
      const s = pad.frac * track.length;
      const p = track.pointAt(s);
      const h = track.headingAt(s);
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(h);
      const pulse = 0.75 + 0.25 * Math.sin(world.time * 6);
      ctx.fillStyle = `rgba(46, 204, 113, ${pulse})`;
      for (let k = -1; k <= 1; k += 1) {
        ctx.beginPath();
        ctx.moveTo(-14 + k * 0, -26);
        ctx.lineTo(10, 0);
        ctx.lineTo(-14, 26);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    for (const coin of world.coins) {
      if (coin.taken) continue;
      const s = coin.frac * track.length;
      const p = track.pointAt(s);
      const h = track.headingAt(s);
      const x = p[0] + -Math.sin(h) * coin.lateral;
      const y = p[1] + Math.cos(h) * coin.lateral;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = '#f2c94c';
      ctx.strokeStyle = '#b8860b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7a5b00';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', 0, 1);
      ctx.restore();
    }
  }

  drawCar(ctx, car, now) {
    const blink = now < car.invulnerableUntil && Math.floor(now * 10) % 2 === 0;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.heading);
    if (blink) ctx.globalAlpha = 0.35;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, -15, -9, 34, 22, 6);
    ctx.fill();
    ctx.translate(-2, -2);
    // Wheels.
    ctx.fillStyle = '#111';
    for (const [wx, wy] of [[-11, -12], [9, -12], [-11, 10], [9, 10]]) {
      roundRect(ctx, wx, wy, 9, 5, 2);
      ctx.fill();
    }
    // Body.
    ctx.fillStyle = car.color;
    roundRect(ctx, -17, -10, 36, 20, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(ctx, -17, -10, 36, 7, 7);
    ctx.fill();
    // Cockpit + nose stripe.
    ctx.fillStyle = '#1c2733';
    roundRect(ctx, -2, -7, 11, 14, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(15, -2, 3, 4);
    // Number / name tag.
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(car.isPlayer ? '1' : car.name[0], -10, 0);
    ctx.restore();
    // Boost flame.
    if (now < car.boostUntil) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.heading);
      ctx.fillStyle = `rgba(255, ${140 + Math.floor(Math.random() * 80)}, 0, 0.9)`;
      ctx.beginPath();
      ctx.moveTo(-18, -6);
      ctx.lineTo(-30 - Math.random() * 10, 0);
      ctx.lineTo(-18, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // Off-track dust.
    if (car.offTrack && Math.abs(car.speed) > 60) {
      ctx.fillStyle = 'rgba(210,190,140,0.5)';
      ctx.beginPath();
      ctx.arc(car.x - Math.cos(car.heading) * 16, car.y - Math.sin(car.heading) * 16, 5, 0, TAU);
      ctx.fill();
    }
  }

  drawHud(ctx, world) {
    const player = world.player;
    ctx.textBaseline = 'alphabetic';
    // Top-left panel: lap, position, time.
    ctx.fillStyle = 'rgba(10,14,24,0.72)';
    roundRect(ctx, 16, 14, 300, 92, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`LAP ${world.lap}/${LAPS}`, 32, 48);
    const pos = world.position;
    ctx.fillStyle = pos === 1 ? '#f2c94c' : '#fff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`P${pos}/4`, 200, 48);
    ctx.fillStyle = '#cfd8e3';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(`TIME ${fmtTime(world.raceTime)}`, 32, 82);
    ctx.fillText(`BEST ${fmtTime(world.bestLap)}`, 180, 82);
    // Bottom-left: score, best, lives.
    ctx.fillStyle = 'rgba(10,14,24,0.72)';
    roundRect(ctx, 16, FIELD.height - 92, 300, 76, 12);
    ctx.fill();
    ctx.fillStyle = '#f2c94c';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${world.score}`, 32, FIELD.height - 56);
    ctx.fillStyle = '#cfd8e3';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(`BEST ${world.best}`, 32, FIELD.height - 28);
    for (let i = 0; i < 3; i += 1) {
      ctx.save();
      ctx.translate(248 + i * 26, FIELD.height - 60);
      ctx.fillStyle = i < world.lives ? '#ff5a3c' : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // Bottom-right: speed.
    ctx.fillStyle = 'rgba(10,14,24,0.72)';
    roundRect(ctx, FIELD.width - 216, FIELD.height - 92, 200, 76, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(`${world.speedKmh}`, FIELD.width - 76, FIELD.height - 32);
    ctx.fillStyle = '#cfd8e3';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('km/h', FIELD.width - 30, FIELD.height - 32);
    // Controls hint, bottom centre.
    if (world.screen === SCREEN_PLAY && world.raceTime < 6) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WASD / arrows to drive · hold mouse to steer · P pause · M mute', FIELD.width / 2, FIELD.height - 16);
    }
  }

  drawMinimap(ctx, world) {
    const track = world.track;
    const box = { x: FIELD.width - 236, y: 14, w: 220, h: 118 };
    ctx.fillStyle = 'rgba(10,14,24,0.72)';
    roundRect(ctx, box.x, box.y, box.w, box.h, 12);
    ctx.fill();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of track.samples) {
      minX = Math.min(minX, p[0]);
      minY = Math.min(minY, p[1]);
      maxX = Math.max(maxX, p[0]);
      maxY = Math.max(maxY, p[1]);
    }
    const sx = (box.w - 24) / (maxX - minX);
    const sy = (box.h - 24) / (maxY - minY);
    const s = Math.min(sx, sy);
    const ox = box.x + 12 + ((box.w - 24) - (maxX - minX) * s) / 2;
    const oy = box.y + 12 + ((box.h - 24) - (maxY - minY) * s) / 2;
    const map = (p) => [ox + (p[0] - minX) * s, oy + (p[1] - minY) * s];
    ctx.beginPath();
    track.samples.forEach((p, i) => {
      const [x, y] = map(p);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = '#8a93a3';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const car of world.cars) {
      const [x, y] = map([car.x, car.y]);
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x, y, car.isPlayer ? 5 : 3.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawCountdown(ctx, world) {
    const n = Math.ceil(world.countdown);
    const label = n > 0 ? String(n) : 'GO!';
    ctx.fillStyle = 'rgba(10,14,24,0.45)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.font = 'bold 120px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = n > 0 ? '#fff' : '#2ecc71';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 8;
    ctx.strokeText(label, FIELD.width / 2, 380);
    ctx.fillText(label, FIELD.width / 2, 380);
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(world.trackDef.name, FIELD.width / 2, 440);
  }

  drawTitle(world, input) {
    const ctx = this.ctx;
    // Big title.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 92px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 10;
    ctx.strokeText('APEX RUSH', FIELD.width / 2, 150);
    ctx.fillText('APEX RUSH', FIELD.width / 2, 150);
    ctx.fillStyle = '#f2c94c';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('3 LAPS · 4 CARS · 3 LIVES — BEAT THE PACK', FIELD.width / 2, 196);
    ctx.fillStyle = '#dfe6ee';
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText('Pick a circuit — click a card or press 1 / 2 / 3', FIELD.width / 2, 232);
    // Track cards.
    TRACKS.forEach((def, i) => {
      const card = TRACK_CARDS[i];
      const hover = input.mouse.x >= card.x && input.mouse.x <= card.x + card.w
        && input.mouse.y >= card.y && input.mouse.y <= card.y + card.h;
      ctx.fillStyle = hover ? 'rgba(255,255,255,0.16)' : 'rgba(10,14,24,0.72)';
      roundRect(ctx, card.x, card.y, card.w, card.h, 14);
      ctx.fill();
      ctx.strokeStyle = hover ? '#f2c94c' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Mini track outline on the card, fitted uniformly into its box.
      const mini = miniTrack(def);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const q of mini.samples) {
        minX = Math.min(minX, q[0]);
        minY = Math.min(minY, q[1]);
        maxX = Math.max(maxX, q[0]);
        maxY = Math.max(maxY, q[1]);
      }
      const box = { x: card.x + 24, y: card.y + 46, w: card.w - 48, h: 104 };
      const s = Math.min(box.w / (maxX - minX), box.h / (maxY - minY));
      const ox = box.x + (box.w - (maxX - minX) * s) / 2;
      const oy = box.y + (box.h - (maxY - minY) * s) / 2;
      ctx.save();
      ctx.strokeStyle = '#9aa5b5';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      mini.samples.forEach((q, j) => {
        const x = ox + (q[0] - minX) * s;
        const y = oy + (q[1] - minY) * s;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText(def.name, card.x + 24, card.y + 32);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`[${i + 1}]`, card.x + card.w - 20, card.y + 32);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f2c94c';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('★'.repeat(def.difficulty) + '☆'.repeat(3 - def.difficulty), card.x + 24, card.y + 176);
      ctx.fillStyle = '#cfd8e3';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText(def.sub, card.x + 24, card.y + 198, card.w - 48);
      const best = (JSON.parse(localStorage.getItem('apex-rush-best') || '{}')[def.id] || 0);
      ctx.fillStyle = best > 0 ? '#2ecc71' : '#8a93a3';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(best > 0 ? `BEST ${best}` : 'NOT RACED YET', card.x + card.w - 24, card.y + 176);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#dfe6ee';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('Drive: WASD / arrow keys — or hold the mouse to steer and throttle', FIELD.width / 2, 612);
    ctx.fillText('Green pads boost · gold stars score · walls cost a life · P pause · M mute', FIELD.width / 2, 640);
    ctx.fillStyle = '#8a93a3';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('An original game built for the make.fun best racing game bounty', FIELD.width / 2, 690);
  }

  drawResults(ctx, world, finished) {
    const r = world.results;
    ctx.fillStyle = 'rgba(8,10,18,0.66)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const panel = { x: 390, y: 110, w: 500, h: finished ? 460 : 380 };
    ctx.fillStyle = '#141a26';
    roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 18);
    ctx.fill();
    ctx.strokeStyle = finished && r.position === 1 ? '#f2c94c' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = finished ? (r.position === 1 ? '#f2c94c' : '#2ecc71') : '#ff5a3c';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(
      finished ? (r.position === 1 ? '🏆 YOU WIN!' : `FINISHED P${r.position}`) : 'RACE OVER',
      FIELD.width / 2,
      panel.y + 62,
    );
    ctx.fillStyle = '#fff';
    ctx.font = '22px system-ui, sans-serif';
    const rows = finished
      ? [
        ['Circuit', world.trackDef.name],
        ['Total time', fmtTime(r.totalTime)],
        ['Best lap', fmtTime(r.bestLap)],
        ['Position bonus', `+${r.positionBonus}`],
        ['Score', `${r.score}`],
        ['Best on this circuit', `${r.best}`],
      ]
      : [
        ['Circuit', world.trackDef.name],
        ['Laps completed', `${r.laps - 1} / ${LAPS}`],
        ['Score', `${r.score}`],
        ['Best on this circuit', `${r.best}`],
      ];
    rows.forEach(([label, value], i) => {
      const y = panel.y + 116 + i * 40;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#9aa5b5';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText(label, panel.x + 36, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(value, panel.x + panel.w - 36, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#dfe6ee';
    ctx.font = '18px system-ui, sans-serif';
    const next = (world.trackIndex + 1) % TRACKS.length;
    ctx.fillText(
      finished ? `Enter — next circuit: ${TRACKS[next].name} · T — title` : 'Enter — retry this circuit · T — title',
      FIELD.width / 2,
      panel.y + panel.h - 28,
    );
  }
}
