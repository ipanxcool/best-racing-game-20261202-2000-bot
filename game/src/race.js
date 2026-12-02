// The race itself: the state machine (title → countdown → racing → finished), lap counting
// off the start/finish line, timing, positions, and the dust and spark particles that make a
// drift and a scrape read on screen.

import { COUNTDOWN_SECONDS, FIELD_SIZE, PALETTE, TOTAL_LAPS } from './config.js';
import { aiDrive, createCar, rubberBand, stepCar } from './car.js';
import { distanceOf, TRACK_LENGTH, TRACK_SAMPLES } from './track.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

const PLAYER_COLOR = PALETTE.player;
const PLAYER_DARK = PALETTE.playerDark;

/** Grid slots: staggered pairs behind the start line, player at the back of the front row. */
const GRID = [
  { s: -40, lateral: -34, skill: 0.97, lineOffset: -26, name: 'YOU' },
  { s: -40, lateral: 34, skill: 0.99, lineOffset: 26, name: 'VEX' },
  { s: -95, lateral: -34, skill: 0.95, lineOffset: -14, name: 'NOVA' },
  { s: -95, lateral: 34, skill: 1.0, lineOffset: 14, name: 'ORIN' },
];

function wrapDistance(s) {
  return ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
}

/** A fresh race: four cars on the grid, clock stopped, no laps done. */
export function createRace() {
  const cars = [];
  for (let i = 0; i < FIELD_SIZE; i += 1) {
    const slot = GRID[i];
    const isPlayer = i === 0;
    cars.push(
      createCar({
        s: wrapDistance(slot.s),
        lateral: slot.lateral,
        color: isPlayer ? PLAYER_COLOR : PALETTE.rivals[i - 1],
        dark: isPlayer ? PLAYER_DARK : PALETTE.rivalDark[i - 1],
        isPlayer,
        skill: slot.skill,
        name: slot.name,
      }),
    );
    cars[i].lineOffset = slot.lineOffset;
    cars[i].gridSlot = i;
  }
  return {
    phase: PHASE_TITLE,
    cars,
    player: cars[0],
    countdown: COUNTDOWN_SECONDS,
    countdownShown: COUNTDOWN_SECONDS,
    raceTimeMs: 0,
    lap: 1,
    lapStartMs: 0,
    lapTimesMs: [],
    bestLapMs: 0,
    playerLap: 1,
    lastProgress: cars[0].progress,
    position: 4,
    finishedOrder: [],
    particles: [],
    demoTime: 0,
    message: '',
    messageUntilMs: 0,
  };
}

/** Keep cars from driving through each other: overlapping pairs are pushed apart sideways. */
function separateCars(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist === 0 || dist >= 46) continue;
      const push = (46 - dist) / 2 / dist;
      a.x -= dx * push;
      a.y -= dy * push;
      b.x += dx * push;
      b.y += dy * push;
    }
  }
}

function spawnParticles(race, car, kind, count) {
  for (let i = 0; i < count; i += 1) {
    race.particles.push({
      x: car.x + (Math.random() - 0.5) * 20,
      y: car.y + (Math.random() - 0.5) * 20,
      vx: (Math.random() - 0.5) * 120 - Math.cos(car.heading) * car.speed * 0.15,
      vy: (Math.random() - 0.5) * 120 - Math.sin(car.heading) * car.speed * 0.15,
      life: kind === 'spark' ? 0.35 : 0.8,
      maxLife: kind === 'spark' ? 0.35 : 0.8,
      kind,
    });
  }
  if (race.particles.length > 240) race.particles.splice(0, race.particles.length - 240);
}

function stepParticles(race, dt) {
  for (let i = race.particles.length - 1; i >= 0; i -= 1) {
    const p = race.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 2.2 * dt;
    p.vy *= 1 - 2.2 * dt;
    if (p.life <= 0) race.particles.splice(i, 1);
  }
}

/** Where each car stands: total distance covered (laps × length + progress), best first.
 *  A finished car keeps its place by finish time, earliest first. */
function computePositions(race) {
  const scored = race.cars.map((car) => ({
    car,
    score: car.finished ? 1e12 - car.finishTimeMs : car.lapDistance,
  }));
  scored.sort((a, b) => b.score - a.score);
  scored.forEach((entry, index) => {
    entry.car.position = index + 1;
  });
  race.position = race.player.position;
}

/** Crossed the start/finish line forward: progress jumped from near the end to near the start. */
function crossedLine(lastProgress, progress) {
  return lastProgress > TRACK_LENGTH * 0.75 && progress < TRACK_LENGTH * 0.25;
}

/**
 * Advance the race one fixed step. `drive` is the player's input; during the title the cars
 * run an attract-mode demo so the title screen shows a live race behind it.
 */
export function stepRace(race, dt, drive, nowMs) {
  if (race.phase === PHASE_TITLE) {
    race.demoTime += dt;
    for (const car of race.cars) {
      const d = aiDrive(car, dt);
      stepCar(car, dt, d);
      car.lapDistance = car.progress;
    }
    separateCars(race.cars);
    stepParticles(race, dt);
    return;
  }

  if (race.phase === PHASE_COUNTDOWN) {
    race.countdown -= dt;
    const shown = Math.ceil(race.countdown);
    if (shown !== race.countdownShown && shown > 0) race.countdownShown = shown;
    if (race.countdown <= 0) {
      race.phase = PHASE_RACING;
      race.raceTimeMs = 0;
      race.lapStartMs = 0;
      race.lastProgress = race.player.progress;
    }
    return;
  }

  if (race.phase === PHASE_RACING) {
    race.raceTimeMs += dt * 1000;
    for (const car of race.cars) {
      if (car.finished) continue;
      const d = car.isPlayer ? drive : aiDrive(car, dt);
      if (!car.isPlayer) {
        // Rubber-band the rivals a touch so the field stays close for the whole race.
        const band = rubberBand(race.player.lapDistance, car.lapDistance);
        const saved = car.skill;
        car.skill = saved * band;
        stepCar(car, dt, d);
        car.skill = saved;
      } else {
        stepCar(car, dt, d);
      }
      if (car.drifting && Math.abs(car.speed) > 260) spawnParticles(race, car, 'dust', 1);
      if (car.scraping) spawnParticles(race, car, 'spark', 2);
      if (car.offTrack && Math.abs(car.speed) > 200) spawnParticles(race, car, 'dust', 1);
      car.lapDistance = (car.lap - 1) * TRACK_LENGTH + car.progress;
    }
    separateCars(race.cars);

    // Lap counting: a crossing only counts once the car has driven through the lap's
    // halfway mark since the last crossing (a rising pass of half distance arms the lap),
    // so the green-flag crossing from the grid is the start, not a lap.
    const player = race.player;
    if (!player.lapArmed && race.lastProgress < TRACK_LENGTH * 0.5 && player.progress >= TRACK_LENGTH * 0.5) player.lapArmed = true;
    if (player.lapArmed && crossedLine(race.lastProgress, player.progress)) {
      player.lapArmed = false;
      const lapMs = race.raceTimeMs - race.lapStartMs;
      race.lapTimesMs.push(lapMs);
      if (race.bestLapMs === 0 || lapMs < race.bestLapMs) race.bestLapMs = lapMs;
      race.lapStartMs = race.raceTimeMs;
      race.playerLap += 1;
      player.lap = race.playerLap;
      race.message = race.playerLap > TOTAL_LAPS ? 'FINISH!' : `LAP ${race.playerLap}`;
      race.messageUntilMs = race.raceTimeMs + 1600;
      if (race.playerLap > TOTAL_LAPS) {
        player.finished = true;
        player.finishTimeMs = race.raceTimeMs;
        race.finishedOrder.push(player);
        race.phase = PHASE_FINISHED;
      }
    }
    race.lastProgress = player.progress;

    countRivalCrossings(race);

    computePositions(race);
    stepParticles(race, dt);
    return;
  }

  // Finished: the clock keeps running and every car cruises on behind the results, so the
  // screen stays alive — and the rivals still finish their own laps, so the final order
  // fills in honestly.
  if (race.phase === PHASE_FINISHED) {
    race.raceTimeMs += dt * 1000;
    for (const car of race.cars) {
      stepCar(car, dt, aiDrive(car, dt));
      car.lapDistance = (car.lap - 1) * TRACK_LENGTH + car.progress;
    }
    separateCars(race.cars);
    countRivalCrossings(race);
    computePositions(race);
    stepParticles(race, dt);
  }
}

/** Rivals cross the line on their own laps too, so the final order is honest. */
function countRivalCrossings(race) {
  for (const car of race.cars) {
    if (car.isPlayer || car.finished) continue;
    if (!car.lapArmed && car.lastProgress < TRACK_LENGTH * 0.5 && car.progress >= TRACK_LENGTH * 0.5) car.lapArmed = true;
    if (car.lapArmed && crossedLine(car.lastProgress, car.progress)) {
      car.lapArmed = false;
      car.lap += 1;
      if (car.lap > TOTAL_LAPS) {
        car.finished = true;
        car.finishTimeMs = race.raceTimeMs;
        race.finishedOrder.push(car);
      }
    }
    car.lastProgress = car.progress;
  }
}

/** Start the race from the title: cars back on the grid, lights counting down. */
export function startRace(race) {
  const fresh = createRace();
  Object.assign(race, fresh);
  race.phase = PHASE_COUNTDOWN;
  race.countdown = COUNTDOWN_SECONDS;
  race.countdownShown = COUNTDOWN_SECONDS;
  for (const car of race.cars) {
    car.lap = 1;
    car.lapDistance = car.progress;
    car.lastProgress = car.progress;
  }
  race.playerLap = 1;
  race.lastProgress = race.player.progress;
}

/** Format a millisecond time as M:SS.mmm. */
export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export { TRACK_SAMPLES, distanceOf };
