// Everything the player sees: the ridge circuit (grass, asphalt, kerbs, start line), the cars
// with their drift and scrape particles, the HUD (lap, position, speed, times, minimap), and
// the title, countdown and finish screens. The camera follows the player, north-up, so the
// circuit's shape stays recognisable in a single screenshot.

import { FONT, PALETTE, TOTAL_LAPS, TRACK_HALF_WIDTH, WORLD } from './config.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE, formatTime } from './race.js';
import { TRACK_LENGTH, TRACK_SAMPLES, sampleAt } from './track.js';

/** Logical view size the camera frames; the canvas scales to the window. */
const VIEW_W = 1280;
const VIEW_H = 720;

/** Deterministic grass speckles: a tiny LCG so every run paints the same meadow. */
function makeSpeckles(count, seed) {
  let s = seed;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      x: next() * WORLD.width,
      y: next() * WORLD.height,
      r: 3 + next() * 14,
      shade: next(),
      tree: next() < 0.16,
    });
  }
  return out;
}
const SPECKLES = makeSpeckles(260, 20261203);

/** The centreline as a path, rebuilt once for drawing. */
function trackPath() {
  const pts = [];
  for (let i = 0; i < TRACK_SAMPLES; i += 1) {
    const p = sampleAt((i / TRACK_SAMPLES) * TRACK_LENGTH);
    pts.push(p);
  }
  return pts;
}
const CENTRE = trackPath();

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  function drawTrack(camera) {
    // Meadow: two greens in big soft patches, then speckles.
    ctx.fillStyle = PALETTE.grassLight;
    ctx.fillRect(camera.x - 40, camera.y - 40, camera.w + 80, camera.h + 80);
    for (const s of SPECKLES) {
      if (s.x < camera.x - 40 || s.x > camera.x + camera.w + 40 || s.y < camera.y - 40 || s.y > camera.y + camera.h + 40) continue;
      if (s.tree) {
        ctx.fillStyle = '#2f5d28';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r + 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3f7a33';
        ctx.beginPath();
        ctx.arc(s.x - 3, s.y - 3, s.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = s.shade < 0.5 ? PALETTE.grassDark : PALETTE.grassFar;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Asphalt: one thick stroke along the centreline.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2;
    ctx.beginPath();
    CENTRE.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();

    // Edge lines, left and right of the centreline.
    ctx.strokeStyle = 'rgba(245, 242, 232, 0.85)';
    ctx.lineWidth = 4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      CENTRE.forEach((p, i) => {
        const nx = Math.cos(p.heading + Math.PI / 2) * side * (TRACK_HALF_WIDTH - 4);
        const ny = Math.sin(p.heading + Math.PI / 2) * side * (TRACK_HALF_WIDTH - 4);
        if (i === 0) ctx.moveTo(p.x + nx, p.y + ny);
        else ctx.lineTo(p.x + nx, p.y + ny);
      });
      ctx.closePath();
      ctx.stroke();
    }

    // Centre dashes down the middle of the road.
    ctx.strokeStyle = 'rgba(245, 242, 232, 0.35)';
    ctx.lineWidth = 5;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    CENTRE.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    // Red/white kerbs at the hairpin and the S-bend, so corners read at a glance.
    drawKerbs(0.30, 0.36);
    drawKerbs(0.52, 0.58);
    drawKerbs(0.78, 0.84);

    // The start/finish line: a chequered band across the asphalt at lap distance zero.
    drawStartLine();
  }

  function drawKerbs(fromFrac, toFrac) {
    const from = Math.floor(fromFrac * TRACK_SAMPLES);
    const to = Math.floor(toFrac * TRACK_SAMPLES);
    for (let i = from; i < to; i += 2) {
      const p = CENTRE[i];
      const nx = Math.cos(p.heading + Math.PI / 2);
      const ny = Math.sin(p.heading + Math.PI / 2);
      for (const side of [-1, 1]) {
        ctx.fillStyle = (Math.floor(i / 2) % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite);
        ctx.save();
        ctx.translate(p.x + nx * side * (TRACK_HALF_WIDTH + 5), p.y + ny * side * (TRACK_HALF_WIDTH + 5));
        ctx.rotate(p.heading);
        ctx.fillRect(-7, -7, 14, 14);
        ctx.restore();
      }
    }
  }

  function drawStartLine() {
    const p = CENTRE[0];
    const nx = Math.cos(p.heading + Math.PI / 2);
    const ny = Math.sin(p.heading + Math.PI / 2);
    const rows = 2;
    const cols = 8;
    const cellW = (TRACK_HALF_WIDTH * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : PALETTE.startLine;
        ctx.save();
        ctx.translate(p.x - nx * TRACK_HALF_WIDTH + nx * c * cellW + Math.cos(p.heading) * (r - 0.5) * 12,
          p.y - ny * TRACK_HALF_WIDTH + ny * c * cellW + Math.sin(p.heading) * (r - 0.5) * 12);
        ctx.rotate(p.heading);
        ctx.fillRect(0, 0, 12, cellW);
        ctx.restore();
      }
    }
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.heading);
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 26, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body: a long-nose silhouette, told apart by colour.
    ctx.fillStyle = car.dark;
    roundRect(-24, -13, 48, 26, 7);
    ctx.fill();
    ctx.fillStyle = car.color;
    roundRect(-24, -11, 48, 22, 6);
    ctx.fill();
    // Cockpit and nose stripe.
    ctx.fillStyle = '#1d2733';
    roundRect(-6, -8, 16, 16, 4);
    ctx.fill();
    ctx.fillStyle = car.dark;
    ctx.fillRect(14, -3, 9, 6);
    // Wheels: four black blocks, the rears kicking out when the car drifts.
    ctx.fillStyle = '#101216';
    const slideKick = car.drifting ? 4 : 0;
    ctx.fillRect(-18, -14, 12, 5);
    ctx.fillRect(-18, 9, 12, 5);
    ctx.fillRect(10, -14, 12, 5);
    ctx.fillRect(10, 9, 12, 5);
    if (car.drifting) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.fillRect(-20, -14 + slideKick, 4, 5);
    }
    // Player marker: a small gold triangle above the player's car.
    if (car.isPlayer) {
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(-7, -36);
      ctx.lineTo(7, -36);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawParticles(race) {
    for (const p of race.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        ctx.fillStyle = `rgba(255, 214, 90, ${a})`;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      } else {
        ctx.fillStyle = `rgba(190, 170, 130, ${a * 0.55})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5 + (1 - a) * 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawMinimap(race, x, y, w, h) {
    const scale = Math.min(w / WORLD.width, h / WORLD.height);
    const ox = x + (w - WORLD.width * scale) / 2;
    const oy = y + (h - WORLD.height * scale) / 2;
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(x - 8, y - 8, w + 16, h + 16, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 242, 232, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    CENTRE.forEach((p, i) => {
      const px = ox + p.x * scale;
      const py = oy + p.y * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function drawHud(race, bestLapMs) {
    const player = race.player;
    const speedKmh = Math.round(Math.abs(player.speed) * 0.36);
    ctx.textBaseline = 'alphabetic';

    // Top left: lap and position.
    panel(18, 16, 210, 86);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('LAP', 34, 40);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`${Math.min(race.playerLap, TOTAL_LAPS)} / ${TOTAL_LAPS}`, 34, 72);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = `800 30px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(`P${race.position}`, 208, 72);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('OF 4', 208, 40);
    ctx.textAlign = 'left';

    // Top right: speed.
    panel(VIEW_W - 228, 16, 210, 86);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 40px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(speedKmh), VIEW_W - 66, 62);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 14px ${FONT}`;
    ctx.fillText('km/h', VIEW_W - 34, 62);
    // Speed bar.
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(VIEW_W - 212, 82, 178, 6);
    ctx.fillStyle = speedKmh > 190 ? PALETTE.danger : PALETTE.hudAccent;
    ctx.fillRect(VIEW_W - 212, 82, 178 * Math.min(speedKmh / 230, 1), 6);
    ctx.textAlign = 'left';

    // Bottom left: race time, best lap, last lap.
    panel(18, VIEW_H - 92, 300, 76);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('TIME', 34, VIEW_H - 68);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(formatTime(race.raceTimeMs), 34, VIEW_H - 42);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('BEST LAP', 168, VIEW_H - 68);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(formatTime(race.bestLapMs || bestLapMs), 168, VIEW_H - 42);

    // Bottom right: the minimap.
    drawMinimap(race, VIEW_W - 218, VIEW_H - 178, 180, 112);

    // Off-track warning.
    if (player.offTrack && race.phase === PHASE_RACING) {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = `800 22px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING DOWN', VIEW_W / 2, VIEW_H - 120);
      ctx.textAlign = 'left';
    }

    // Centre flash message (LAP 2, FINISH!).
    if (race.message && race.raceTimeMs < race.messageUntilMs && race.phase === PHASE_RACING) {
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.font = `800 54px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(race.message, VIEW_W / 2, 190);
      ctx.textAlign = 'left';
    }

    // Countdown lights.
    if (race.phase === PHASE_COUNTDOWN) {
      const shown = race.countdownShown;
      ctx.fillStyle = 'rgba(10, 12, 16, 0.45)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.font = `800 150px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = shown > 0 ? PALETTE.hudAccent : '#7ee787';
      ctx.fillText(shown > 0 ? String(shown) : 'GO!', VIEW_W / 2, VIEW_H / 2 + 50);
      ctx.font = `600 22px ${FONT}`;
      ctx.fillStyle = PALETTE.hudText;
      ctx.fillText('GET READY — HOLD ↑ TO LAUNCH', VIEW_W / 2, VIEW_H / 2 + 110);
      ctx.textAlign = 'left';
    }
  }

  function drawTitle(race, bestLapMs) {
    ctx.fillStyle = 'rgba(10, 14, 10, 0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.titleGold;
    ctx.font = `800 84px ${FONT}`;
    ctx.fillText('SUNSET RIDGE', VIEW_W / 2, 250);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 44px ${FONT}`;
    ctx.fillText('GRAND PRIX', VIEW_W / 2, 305);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('3 LAPS  •  4 CARS  •  ONE RIDGE AT GOLDEN HOUR', VIEW_W / 2, 350);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('↑ / W accelerate    ↓ / S brake    ← → / A D steer    SPACE brake', VIEW_W / 2, 410);
    ctx.fillText('Beat the three ridge rivals — brake early for the hairpin.', VIEW_W / 2, 442);
    if (bestLapMs > 0) {
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.font = `700 22px ${FONT}`;
      ctx.fillText(`BEST LAP  ${formatTime(bestLapMs)}`, VIEW_W / 2, 486);
    }
    // Start button.
    const pulse = 0.75 + Math.sin(Date.now() / 350) * 0.25;
    ctx.fillStyle = `rgba(255, 207, 61, ${pulse})`;
    roundRect(VIEW_W / 2 - 170, 520, 340, 64, 12);
    ctx.fill();
    ctx.fillStyle = '#1a1a12';
    ctx.font = `800 28px ${FONT}`;
    ctx.fillText('START RACE', VIEW_W / 2, 562);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText('or press ENTER', VIEW_W / 2, 620);
    ctx.textAlign = 'left';
  }

  function drawFinished(race) {
    ctx.fillStyle = 'rgba(10, 14, 10, 0.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.titleGold;
    ctx.font = `800 64px ${FONT}`;
    ctx.fillText('FINISH!', VIEW_W / 2, 180);
    const player = race.player;
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(`You finished P${player.position} of 4`, VIEW_W / 2, 240);
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText(`TOTAL TIME   ${formatTime(player.finishTimeMs)}`, VIEW_W / 2, 300);
    ctx.fillText(`BEST LAP   ${formatTime(race.bestLapMs)}`, VIEW_W / 2, 340);
    // Lap times.
    ctx.font = `600 20px ${FONT}`;
    ctx.fillStyle = PALETTE.hudMuted;
    race.lapTimesMs.forEach((t, i) => {
      ctx.fillText(`Lap ${i + 1} — ${formatTime(t)}${t === race.bestLapMs ? '  ★ best' : ''}`, VIEW_W / 2, 392 + i * 32);
    });
    // Final order.
    const order = [...race.cars].sort((a, b) => a.position - b.position);
    ctx.font = `700 20px ${FONT}`;
    order.forEach((car, i) => {
      ctx.fillStyle = car.color;
      ctx.fillText(`${i + 1}.  ${car.name}  —  ${car.finished ? formatTime(car.finishTimeMs) : `lap ${Math.min(car.lap, TOTAL_LAPS)}`}`, VIEW_W / 2, 520 + i * 30);
    });
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Press ENTER or click to race again', VIEW_W / 2, 668);
    ctx.textAlign = 'left';
  }

  function draw(race, screen, bestLapMs) {
    const scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
    const offsetX = (canvas.width - VIEW_W * scale) / 2;
    const offsetY = (canvas.height - VIEW_H * scale) / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1a2b1e';
    ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);

    // Camera: centred on the player, zooming out a touch at speed.
    const player = race.player;
    const zoom = 1 - Math.min(Math.abs(player.speed) / CAR_TOP_SPEED_FOR_ZOOM, 1) * 0.16;
    const camW = VIEW_W / zoom;
    const camH = VIEW_H / zoom;
    const camX = player.x - camW / 2;
    const camY = player.y - camH / 2;
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-player.x, -player.y);
    drawTrack({ x: camX, y: camY, w: camW, h: camH });
    // Cars behind-to-front so the player draws last.
    const ordered = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of ordered) drawCar(car);
    drawParticles(race);
    ctx.restore();

    if (screen === PHASE_TITLE) drawTitle(race, bestLapMs);
    else if (screen === PHASE_FINISHED) drawFinished(race);
    else drawHud(race, bestLapMs);
  }

  return { draw, resize };
}

const CAR_TOP_SPEED_FOR_ZOOM = 470;

export { PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE };
