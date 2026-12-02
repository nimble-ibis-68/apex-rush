// APEX RUSH — tuning and track definitions. All distances are in world units
// (1 unit = 1 pixel at the game's 1280x720 field); speeds are units/second.
export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const TRACK_HALF_WIDTH = 52;
export const LAPS = 3;
export const START_COUNTDOWN = 3.2;

// Player car tuning: quick off the line, top speed ~ 560 u/s (~200 km/h on
// the HUD's scale), steering that bites harder the slower you go.
export const PLAYER = {
  accel: 420,
  brake: 620,
  reverseAccel: 220,
  maxSpeed: 560,
  maxReverse: 160,
  drag: 0.55,
  offTrackDrag: 2.4,
  offTrackMax: 260,
  steerRate: 2.9,
  grip: 8.5,
  radius: 13,
};

// The three circuits: control points for a closed Catmull-Rom loop, a name,
// a sky/ground palette, and how quick the rivals are on it.
export const TRACKS = [
  {
    id: 'sunset-oval',
    name: 'SUNSET OVAL',
    sub: 'Fast sweepers · learn the line',
    difficulty: 1,
    sky: ['#2b1e4d', '#7a2d5e'],
    ground: '#3d7a4a',
    groundAlt: '#35704a',
    asphalt: '#3a3f4a',
    edge: '#e8e8e8',
    kerbA: '#e33f2f',
    kerbB: '#f5f5f5',
    aiSpeed: 0.86,
    points: [
      [220, 180], [460, 120], [760, 115], [1020, 170], [1100, 330],
      [1030, 520], [800, 600], [520, 605], [260, 560], [170, 380],
    ],
  },
  {
    id: 'harbor-hairpins',
    name: 'HARBOR HAIRPINS',
    sub: 'Tight 180s · brake late, win early',
    difficulty: 2,
    sky: ['#0f2a4a', '#1c5a7a'],
    ground: '#4a6a8a',
    groundAlt: '#42607e',
    asphalt: '#33373f',
    edge: '#f2c94c',
    kerbA: '#2f80ed',
    kerbB: '#f5f5f5',
    aiSpeed: 0.9,
    points: [
      [200, 360], [300, 160], [520, 130], [700, 260], [640, 420],
      [820, 460], [1010, 380], [1080, 200], [980, 120], [1120, 300],
      [1060, 540], [820, 600], [560, 560], [380, 620], [220, 540],
    ],
  },
  {
    id: 'mountain-pass',
    name: 'MOUNTAIN PASS',
    sub: 'Blind S-curves · one mistake costs a life',
    difficulty: 3,
    sky: ['#1d2b1e', '#3c5a3a'],
    ground: '#5a6e46',
    groundAlt: '#51653f',
    asphalt: '#3d3a38',
    edge: '#e8e8e8',
    kerbA: '#e33f2f',
    kerbB: '#f2c94c',
    aiSpeed: 0.94,
    points: [
      [180, 500], [260, 260], [420, 170], [640, 220], [560, 380],
      [760, 420], [980, 330], [1080, 480], [900, 600], [660, 560],
      [480, 620], [300, 600],
    ],
  },
];

// Rivals: name, colour, and a skill multiplier on the track's aiSpeed.
export const RIVALS = [
  { name: 'VEX', color: '#e33f2f', skill: 1.0 },
  { name: 'NOVA', color: '#2f80ed', skill: 0.96 },
  { name: 'JUNO', color: '#f2c94c', skill: 0.92 },
];

// Pickups placed along each lap: boost pads (speed burst + points) and
// coins (points). Positions are fractions of the lap, lateral offsets in units.
export const BOOST_SPOTS = [0.18, 0.52, 0.83];
export const COIN_SPOTS = [0.08, 0.27, 0.38, 0.61, 0.74, 0.93];
export const BOOST_POINTS = 100;
export const COIN_POINTS = 50;
export const LAP_TIME_BONUS_BASE = 1200; // best-lap bonus scale (points)
export const FINISH_POSITION_BONUS = [1500, 900, 500, 200]; // by P1..P4
export const CRASH_SPEED = 300; // hitting the wall above this costs a life
export const BEST_KEY = 'apex-rush-best';
