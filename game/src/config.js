// Sunset Ridge Grand Prix — every tuning number, colour and the circuit shape in one place.
// The world is a fixed 2400x1500 logical area; the renderer follows the player car with a
// camera, so no rule below depends on the screen size.

export const WORLD = { width: 2400, height: 1500 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A race is this many laps of the ridge circuit. */
export const TOTAL_LAPS = 3;

/** How many cars line up on the grid, the player included. */
export const FIELD_SIZE = 4;

/** Half the drivable width of the asphalt, in world units. */
export const TRACK_HALF_WIDTH = 78;

export const CAR = {
  /** Length and width of a car, in world units. */
  length: 46,
  width: 24,
  /** Top speed, world units per second. */
  topSpeed: 470,
  /** Acceleration and braking, world units per second squared. */
  accel: 360,
  brake: 700,
  reverseTop: 160,
  /** Steering rate at full lock, radians per second, scaled down as speed rises. */
  steerRate: 2.6,
  /** Grip: how fast sideways velocity bleeds away. Lower grip while drifting. */
  grip: 7.5,
  driftGrip: 2.6,
  /** Off the asphalt the car drags and its top speed drops to this. */
  offTrackTop: 200,
  offTrackDrag: 1.6,
};

/** Seconds the lights count down before the green flag. */
export const COUNTDOWN_SECONDS = 3;

/** The ridge circuit, as control points for a closed Catmull-Rom loop. The shape is a lopsided
 *  loop with a long sunset straight, a hairpin at the quarry, an S-bend through the pines and a
 *  fast sweeper back to the start: memorable from a single screenshot. */
export const TRACK_POINTS = [
  [300, 1150],
  [700, 1250],
  [1150, 1230],
  [1600, 1180],
  [1980, 1050],
  [2150, 800],
  [2050, 520],
  [1750, 330],
  [1350, 300],
  [1000, 380],
  [820, 600],
  [950, 850],
  [700, 1000],
  [420, 950],
];

export const PALETTE = {
  grassLight: '#4d8a3f',
  grassDark: '#437a37',
  grassFar: '#3c6e32',
  asphalt: '#3a3d44',
  asphaltEdge: '#2c2f36',
  kerbRed: '#d8443a',
  kerbWhite: '#f2ede2',
  startLine: '#f5f2e8',
  dirt: '#8a6b42',
  player: '#ffcf3d',
  playerDark: '#c79a12',
  rivals: ['#e84a3f', '#3f8fe8', '#9b5de5'],
  rivalDark: ['#a92e26', '#2a66ad', '#6c3fb0'],
  hudPanel: 'rgba(12, 16, 22, 0.78)',
  hudText: '#f5f2e8',
  hudAccent: '#ffcf3d',
  hudMuted: '#b8c0b2',
  sky: '#ff9a5c',
  titleGold: '#ffcf3d',
  danger: '#ff5a4a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-ridge-grand-prix.best-lap-ms';
