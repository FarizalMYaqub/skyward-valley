// Screenshot scenes behind ?shot=title|chase|cockpit|land. Each scene
// flies the real simulation with a simple autopilot for a fixed number
// of steps, so the captured frame is what a short real flight looks
// like — same seed, same frame, every time.

import { CAMERAS, RUNWAY, SCREENS, STEP } from './config.js';
import { newFlight, stepFlight } from './world.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Stick inputs that steer toward a target point at a target speed. */
export function autopilot(state, target, targetSpeed) {
  const dx = target.x - state.x;
  const dy = target.y - state.y;
  const dz = target.z - state.z;
  const distFlat = Math.hypot(dx, dz) || 1;
  const desiredYaw = Math.atan2(dx, dz);
  const yawErr = wrapAngle(desiredYaw - state.yaw);
  const roll = clamp(yawErr * 1.4, -1, 1);
  const desiredPitch = clamp(Math.atan2(dy, distFlat), -0.32, 0.38);
  const pitch = clamp((desiredPitch - state.pitch) * 2.2, -1, 1);
  const throttle = clamp(0.55 + (targetSpeed - state.speed) * 0.03 - Math.sin(state.pitch) * 0.25, 0.08, 1);
  return { pitch, roll, throttle };
}

function flyTo(state, target, targetSpeed, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps && !state.finished; i += 1) {
    stepFlight(state, autopilot(state, target, targetSpeed), STEP);
  }
}

/** Final-approach autopilot: intercept the centreline south of the strip,
 *  ride a shallow glide slope, then flare so the touchdown is gentle. */
export function landAutopilot(state) {
  const agl = state.y - RUNWAY.elevation;
  const south = state.z - RUNWAY.z; // positive while south of strip centre
  const aligned = Math.abs(state.x - RUNWAY.x) < 180;
  const headingOk = Math.abs(wrapAngle(state.yaw - Math.PI)) < 0.55;
  let target;
  let speed;
  if (south > 1250 || south < -300 || !aligned || !headingOk) {
    // Intercept (or go around): head for the approach fix south of the strip.
    target = { x: RUNWAY.x, y: RUNWAY.elevation + 110, z: RUNWAY.z + 1250 };
    speed = 40;
  } else if (agl > 10) {
    // Glide slope: aim at a point past the threshold, below ground, so
    // the nose stays down a touch; speed bleeds off on the way in.
    target = { x: RUNWAY.x, y: RUNWAY.elevation - 26, z: RUNWAY.z - 60 };
    speed = south > 420 ? 34 : 29;
  } else {
    // Flare: hold a whisper of power, nose near level, let it settle,
    // steering back to the centreline as it sinks.
    const pitch = clamp((-0.07 - state.pitch) * 2.4, -1, 1);
    const desiredYaw = Math.PI + clamp((state.x - RUNWAY.x) * 0.004, -0.45, 0.45);
    const roll = clamp(wrapAngle(desiredYaw - state.yaw) * 1.6, -1, 1);
    return { pitch, roll, throttle: 0.3 };
  }
  return autopilot(state, target, speed);
}

function flyLanding(state, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps && !state.finished; i += 1) {
    stepFlight(state, landAutopilot(state), STEP);
  }
}

function airborne(x, y, z, yaw, speed, throttle) {
  const state = newFlight();
  state.x = x;
  state.y = y;
  state.z = z;
  state.yaw = yaw;
  state.speed = speed;
  state.throttle = throttle;
  state.onGround = false;
  state.airborneOnce = true;
  return state;
}

/** Returns {state, screen, camera} for a shot name, or null. */
export function runShot(name) {
  if (name === 'title') {
    // Title over a live valley backdrop: airborne, settled toward ring 1.
    const state = airborne(-60, 165, 760, Math.PI + 0.5, 44, 0.62);
    flyTo(state, state.rings[0], 46, 4);
    return { state, screen: SCREENS.TITLE, camera: CAMERAS.CHASE };
  }
  if (name === 'chase') {
    // Airborne over the meadow, settled on course for ring 1.
    const state = airborne(-60, 165, 760, Math.PI + 0.5, 44, 0.62);
    flyTo(state, state.rings[0], 46, 6);
    return { state, screen: SCREENS.FLY, camera: CAMERAS.CHASE };
  }
  if (name === 'cockpit') {
    // On final approach: runway ahead, instruments lit, course complete.
    const state = airborne(30, RUNWAY.elevation + 150, RUNWAY.z + 1650, Math.PI, 36, 0.34);
    state.rings.forEach((r) => { r.cleared = true; });
    state.nextRing = state.rings.length;
    state.ringsCleared = state.rings.length;
    state.score = 2000;
    flyLanding(state, 26);
    return { state, screen: SCREENS.FLY, camera: CAMERAS.COCKPIT };
  }
  if (name === 'land') {
    // Short final in chase view: low over the threshold, flaring.
    const state = airborne(-14, RUNWAY.elevation + 64, RUNWAY.z + 760, Math.PI, 34, 0.3);
    state.rings.forEach((r) => { r.cleared = true; });
    state.nextRing = state.rings.length;
    state.ringsCleared = state.rings.length;
    state.score = 2000;
    flyLanding(state, 13);
    return { state, screen: SCREENS.FLY, camera: CAMERAS.CHASE };
  }
  return null;
}
