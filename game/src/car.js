// Car physics and the AI driver. One arcade model drives every car: throttle and brake build
// forward speed, steering turns the heading (less at high speed), and a sideways velocity that
// grip bleeds away gives the drift feel — steer hard at speed and the tail steps out, with
// sparks and dust when the car scrapes the track edge or slides on the grass.

import { CAR, TRACK_HALF_WIDTH } from './config.js';
import { distanceOf, nearestSample, sampleAt, TRACK_LENGTH, TRACK_SAMPLES } from './track.js';

/** Create a car on the grid at lap distance `s`, offset sideways by `lateral`. */
export function createCar({ s, lateral, color, dark, isPlayer, skill, name }) {
  const p = sampleAt(s);
  const nx = Math.cos(p.heading + Math.PI / 2);
  const ny = Math.sin(p.heading + Math.PI / 2);
  return {
    x: p.x + nx * lateral,
    y: p.y + ny * lateral,
    heading: p.heading,
    speed: 0,
    // Sideways velocity, in the car's own frame: what makes a drift visible.
    slide: 0,
    sampleIndex: 0,
    progress: s,
    color,
    dark,
    name: name ?? 'RIVAL',
    isPlayer,
    skill: skill ?? 1,
    // Racing line offset the AI aims for, so rivals do not all queue on the centreline.
    lineOffset: 0,
    offTrack: false,
    scraping: false,
    drifting: false,
    finished: false,
    finishTimeMs: 0,
    // Lap bookkeeping: a lap only counts once the car has passed the lap's halfway mark,
    // so the grid's start-line crossing at the green flag is not a lap.
    lap: 1,
    lapArmed: false,
    lastProgress: s,
    lapDistance: s,
    position: 4,
    // How far the car has travelled in total, for rubber-banding and positions.
    totalDistance: s,
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Advance one car a fixed step. `drive` is { throttle: 0..1, brake: 0..1, steer: -1..1 }.
 * Returns nothing; the car's fields are updated in place.
 */
export function stepCar(car, dt, drive) {
  // Throttle, brake and reverse.
  if (drive.throttle > 0) car.speed += CAR.accel * drive.throttle * dt;
  if (drive.brake > 0) {
    car.speed -= (car.speed > 20 ? CAR.brake : CAR.accel * 0.55) * drive.brake * dt;
  }
  // Drag and the off-track speed limit.
  const top = car.offTrack ? CAR.offTrackTop : CAR.topSpeed;
  car.speed -= car.speed * (car.offTrack ? CAR.offTrackDrag : 0.12) * dt;
  car.speed = clamp(car.speed, -CAR.reverseTop, top);

  // Steering: full lock at low speed, gentler as the car goes faster; a hard steer at speed
  // throws the tail out (slide) instead of turning the car cleanly.
  const speedFactor = 1 / (1 + Math.abs(car.speed) / 320);
  const steerAmount = drive.steer * CAR.steerRate * speedFactor;
  const drift = Math.abs(drive.steer) > 0.75 && Math.abs(car.speed) > 300;
  car.drifting = drift;
  car.heading += steerAmount * dt * (car.speed >= 0 ? 1 : -1);
  if (drift) car.slide += steerAmount * 140 * dt;
  const grip = drift ? CAR.driftGrip : CAR.grip;
  car.slide -= car.slide * grip * dt;
  car.slide = clamp(car.slide, -260, 260);

  // Move: forward along the heading plus the sideways slide.
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = Math.cos(car.heading + Math.PI / 2);
  const ry = Math.sin(car.heading + Math.PI / 2);
  car.x += (fx * car.speed + rx * car.slide) * dt;
  car.y += (fy * car.speed + ry * car.slide) * dt;

  // Track limits: the nearest sample tells us how far off the centreline we are. Past the edge
  // the car is pushed back in along the track normal, loses speed and scrapes (sparks);
  // beyond the asphalt it is grass.
  const near = nearestSample(car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  const over = Math.abs(near.lateral) - TRACK_HALF_WIDTH;
  car.scraping = false;
  if (over > 0) {
    const tnx = Math.cos(near.point.heading + Math.PI / 2);
    const tny = Math.sin(near.point.heading + Math.PI / 2);
    const push = Math.min(over, 26);
    car.x -= tnx * Math.sign(near.lateral) * push * 0.5;
    car.y -= tny * Math.sign(near.lateral) * push * 0.5;
    if (Math.abs(car.speed) > 120) {
      car.speed *= 1 - 0.55 * dt;
      car.scraping = true;
    }
  }
  car.offTrack = Math.abs(near.lateral) > TRACK_HALF_WIDTH + 6;

  // Progress along the lap, from the sample distance (monotone while the car goes forward).
  car.progress = distanceOf(near.index);
  car.totalDistance += Math.max(0, car.speed) * dt;
}

/**
 * The AI driver: aim at a point ahead on the racing line, brake for corners, and keep a
 * per-car target speed so the field spreads out but stays close. `targetSpeed` is the car's
 * own top speed for this stretch; `lookAhead` grows with speed.
 */
export function aiDrive(car, dt) {
  const ahead = sampleAt(car.progress + 60 + Math.abs(car.speed) * 0.45);
  const nx = Math.cos(ahead.heading + Math.PI / 2);
  const ny = Math.sin(ahead.heading + Math.PI / 2);
  const tx = ahead.x + nx * car.lineOffset;
  const ty = ahead.y + ny * car.lineOffset;
  const dx = tx - car.x;
  const dy = ty - car.y;
  const wantHeading = Math.atan2(dy, dx);
  let diff = wantHeading - car.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = clamp(diff * 2.4, -1, 1);

  // Corner ahead? Sample the curvature further up the road and brake before it.
  const far = sampleAt(car.progress + 260);
  const turn = Math.abs(((far.heading - ahead.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  const cornerSpeed = CAR.topSpeed - Math.min(turn * 700, 300);
  const targetSpeed = Math.min(CAR.topSpeed * car.skill, cornerSpeed);
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 40 ? 1 : 0;
  return { throttle, brake, steer };
}

/** Rubber-band: a rival behind the player gains a little top speed, one ahead loses a little.
 *  `playerTotal` and `carTotal` are total distances covered, laps included. */
export function rubberBand(playerTotal, carTotal) {
  const behind = playerTotal - carTotal;
  return clamp(1 + behind / 9000, 0.94, 1.06);
}

export { TRACK_SAMPLES };
