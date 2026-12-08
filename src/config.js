// World constants. Metres, seconds. +x is the player's right, +y up, the ball travels toward -z.
export const G = 9.81;

export const LANE = {
  width: 1.0668, // 41.5 in
  length: 18.288, // 60 ft, foul line (z = 0) to the ramp
  approach: 4.2,
  gutterWidth: 0.235,
  oilEnd: 12.2, // oil for the first 40 ft
  muOil: 0.04,
  muDry: 0.14,
  bumperRestitution: 0.72,
};

export const RAMP = {
  radius: 2.2,
  angle: (40 * Math.PI) / 180,
  spread: 2.1, // the crowned lip kicks the ball outward: lateral speed gained per metre off-centre
};
RAMP.run = RAMP.radius * Math.sin(RAMP.angle);
RAMP.height = RAMP.radius * (1 - Math.cos(RAMP.angle));
RAMP.startZ = -LANE.length;
RAMP.endZ = RAMP.startZ - RAMP.run;

export const BOARD = {
  radius: 1.1, // outer edge of the double ring
  rim: 1.42, // outer edge of the number ring (scores nothing)
  centerY: 2.05,
  gap: 5.5, // ramp lip to board face
  // ring radii as fractions of `radius` (slightly fattened from regulation for a 21 cm ball)
  bull: 0.06,
  outerBull: 0.14,
  tripleIn: 0.56,
  tripleOut: 0.64,
  doubleIn: 0.92,
  order: [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5],
};
BOARD.z = RAMP.endZ - BOARD.gap;

export const PIT_FLOOR_Y = -0.35;

// The cornhole side mode: a tilted slab of goo in the pit, where the dartboard hangs in every
// other mode. Positions on it are (x across, s up the slope from the front edge).
export const CORN = {
  width: 1.7,
  length: 2.8,
  tilt: (18 * Math.PI) / 180,
  frontY: 0.55, // height of the playing surface at its front edge
  gap: 2.5, // ramp lip to the front edge
  hole: 0.27, // radius
  holeS: 2.05, // hole centre, measured up the slope
  sink: 0.03, // how deep a ball sits in the goo
};
CORN.frontZ = RAMP.endZ - CORN.gap;

// Every ball is described by the same stat block; the shop balls are in balls.js.
export const DEFAULT_BALL = {
  id: 'house',
  radius: 0.1085,
  minSpeed: 6.5,
  maxSpeed: 14,
  hook: 3.2, // side slip (m/s) at full spin
  rev: 0.55, // fraction of full forward roll at release
  grip: 1, // lane friction multiplier
};

export const AIM = {
  maxAngle: (7 * Math.PI) / 180,
  minZ: 0.35,
  maxZ: 3.2,
};

export const DT = 1 / 240;

export const SEAT_COLORS = ['#ffd23f', '#ff3d7f', '#27e0c8', '#7b5cff', '#ff8a3d', '#4cd964'];
