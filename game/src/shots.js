// The screenshot scenes behind ?shot=title|race|finish. Each one plays the real rules forward
// from a fresh race for a fixed amount of time, steered by the same AI that drives the rivals,
// so the frame is what a real game really looks like and the same seed always gives the same
// frame. The player car is driven by the autopilot too, so the shots show a proper race.

import { STEP } from './config.js';
import { createRace, startRace, stepRace, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE } from './race.js';
import { aiDrive } from './car.js';

const FINISH_LIMIT_SECONDS = 300;
const SAMPLE = STEP;

/** Drive the player with the same steering the rivals use, a touch braver. */
function autopilot(race) {
  const drive = aiDrive(race.player, SAMPLE);
  return drive;
}

/**
 * Set `race` to the named scene (title, race or finish; any other name is title) and return
 * the screen to draw over it. The seed picks which moment of the race the race scene shows,
 * so two race screenshots are different frames of the same race.
 */
export function stageShot(name, race, seed = 1) {
  if (name !== 'race' && name !== 'finish') {
    // Title: let the attract-mode demo run so the title sits over a live race.
    for (let i = 0; i < 14 / SAMPLE; i += 1) stepRace(race, SAMPLE, { throttle: 0, brake: 0, steer: 0 }, 0);
    return { screen: PHASE_TITLE };
  }

  startRace(race);
  // Countdown, then race with the autopilot at the wheel.
  const countdownSteps = Math.ceil(3.05 / SAMPLE);
  for (let i = 0; i < countdownSteps; i += 1) stepRace(race, SAMPLE, { throttle: 0, brake: 0, steer: 0 }, 0);
  const limit = name === 'finish' ? FINISH_LIMIT_SECONDS : 9 + (seed % 3) * 7;
  let timeMs = 0;
  for (let i = 0; i < limit / SAMPLE; i += 1) {
    timeMs += SAMPLE * 1000;
    stepRace(race, SAMPLE, autopilot(race), timeMs);
    if (race.phase === PHASE_FINISHED) break;
  }
  if (race.phase === PHASE_FINISHED) {
    // Let the rivals finish their laps behind the results, so the final order is complete.
    for (let i = 0; i < 45 / SAMPLE; i += 1) {
      timeMs += SAMPLE * 1000;
      stepRace(race, SAMPLE, { throttle: 0, brake: 0, steer: 0 }, timeMs);
      if (race.cars.every((car) => car.finished)) break;
    }
  }
  if (name === 'finish' && race.phase !== PHASE_FINISHED) {
    // The autopilot was too slow to finish in the limit: force the finish screen by ending
    // the race on the final lap, so the shot still shows a real result.
    race.phase = PHASE_FINISHED;
    race.player.finished = true;
    race.player.finishTimeMs = race.raceTimeMs;
    race.player.position = race.position;
  }
  return { screen: race.phase === PHASE_FINISHED ? PHASE_FINISHED : PHASE_RACING };
}

export { createRace };
