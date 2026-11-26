// Skyward Valley — shared tuning constants. Everything is in metres,
// seconds and radians inside the simulation; the HUD converts to knots
// and feet for display.

export const WORLD = {
  halfSize: 3400, // playable square is 2*halfSize across, centred on 0,0
  lakeLevel: 6, // water plane height
  cell: 55, // terrain render cell size
  viewCells: 30, // terrain cells drawn each way from the camera cell
};

export const RUNWAY = {
  x: 0,
  z: 1150, // centre of the strip
  length: 520,
  width: 34,
  heading: 0, // strip runs north (toward -z)
  elevation: 22,
};

export const PLANE = {
  maxSpeed: 72, // m/s at full throttle, level
  cruiseSpeed: 46,
  stallSpeed: 17,
  rotateSpeed: 24, // speed at which the nose can lift off the strip
  pitchRate: 0.85, // rad/s at full deflection
  rollRate: 1.7,
  maxPitch: 0.62,
  maxBank: 1.15,
  turnFactor: 0.62, // yaw rate per radian of bank at cruise
  throttleRate: 0.55, // throttle travel per second on the keys
};

export const COURSE = {
  ringRadius: 26,
  ringCount: 8,
};

export const STEP = 1 / 120; // fixed simulation step

export const SCREENS = {
  TITLE: 'title',
  BRIEF: 'brief',
  FLY: 'fly',
  PAUSE: 'pause',
  CRASH: 'crash',
  LANDED: 'landed',
};

export const CAMERAS = { CHASE: 'chase', COCKPIT: 'cockpit' };

export const MS_TO_KT = 1.94384;
export const M_TO_FT = 3.28084;
