// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between four screens: title, countdown, racing and finished.
//
// ?seed=N fixes the race for screenshots. ?shot=title|race|finish (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.

import { BEST_KEY, STEP } from './config.js';
import { createRace, startRace, stepRace, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE } from './race.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
void seed;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace();
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race, seed);
  const best = readBest();
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = PHASE_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCountdownShown = 3;
  let finishAnnounced = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function beginRace() {
    audio.unlock();
    startRace(race);
    screen = PHASE_COUNTDOWN;
    lastCountdownShown = 3;
    finishAnnounced = false;
    announce('Countdown. Three, two, one, go.');
  }

  function endRace() {
    screen = PHASE_FINISHED;
    audio.finish();
    if (race.bestLapMs > 0 && (best === 0 || race.bestLapMs < best)) {
      best = race.bestLapMs;
      saveBest(best);
    }
    announce(`Finish. You placed ${race.player.position} of 4. Total time ${race.player.finishTimeMs} milliseconds.`);
  }

  function step() {
    if (screen === PHASE_TITLE) {
      stepRace(race, STEP, { throttle: 0, brake: 0, steer: 0 }, race.raceTimeMs);
      return;
    }
    if (screen === PHASE_COUNTDOWN) {
      stepRace(race, STEP, { throttle: 0, brake: 0, steer: 0 }, race.raceTimeMs);
      if (race.countdownShown !== lastCountdownShown && race.countdownShown > 0) {
        lastCountdownShown = race.countdownShown;
        audio.countdownTick();
      }
      if (race.phase === PHASE_RACING) {
        screen = PHASE_RACING;
        audio.go();
        announce('Go! Race.');
      }
      return;
    }
    const events = stepRace(race, STEP, input.drive(), race.raceTimeMs);
    void events;
    audio.engine(race.player.speed, screen === PHASE_RACING);
    audio.scrape(race.player.scraping);
    if (race.phase === PHASE_FINISHED && !finishAnnounced) {
      finishAnnounced = true;
      endRace();
    }
  }

  function handleConfirm() {
    if (!input.takeConfirm()) return;
    audio.unlock();
    if (screen === PHASE_TITLE || screen === PHASE_FINISHED) beginRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleConfirm();
    if (screen === PHASE_TITLE || screen === PHASE_COUNTDOWN || screen === PHASE_RACING) {
      while (accumulator >= STEP && (screen === PHASE_TITLE || screen === PHASE_COUNTDOWN || screen === PHASE_RACING)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      stepRace(race, STEP, { throttle: 0, brake: 0, steer: 0 }, race.raceTimeMs);
    }
    renderer.draw(race, screen, best);
  }

  // Leaving the tab pauses a running race: requestAnimationFrame stops while hidden, so the
  // loop simply resumes where it left off when the player comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === PHASE_RACING) announce('Paused.');
  });

  announce('Sunset Ridge Grand Prix. Press Enter or click Start to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
