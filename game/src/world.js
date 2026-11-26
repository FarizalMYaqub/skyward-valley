// Skyward Valley — the world: analytic terrain, the ring course, scenery
// placement and the flight model. Pure simulation, no drawing here, so
// the screenshot autopilot can fly the exact same rules.

import { COURSE, PLANE, RUNWAY, WORLD } from './config.js';
import { makeRng, range } from './random.js';

export const EVENT_RING = 'ring';
export const EVENT_CRASH = 'crash';
export const EVENT_LANDED = 'landed';
export const EVENT_TAKEOFF = 'takeoff';
export const EVENT_SPLASH = 'splash';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Rolling hills from layered sines — cheap, smooth and identical everywhere. */
function hills(x, z) {
  return (
    Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6) * 46 +
    Math.sin(x * 0.0042 - 0.4) * Math.sin(z * 0.0038 + 2.1) * 22 +
    Math.sin((x + z) * 0.009) * 7 +
    Math.cos(x * 0.017) * Math.sin(z * 0.015) * 2.5
  );
}

/** Terrain height in metres at (x, z). The valley floor, lake basin and
 *  runway pad are carved out of the hills; a mountain rim closes the edge. */
export function terrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  let h = 34 + hills(x, z);
  // Mountain rim: the world is a bowl so the pilot always sees a horizon.
  const rim = smoothstep(2100, 3300, dist);
  h += rim * rim * 340;
  // Valley floor around the runway and the village.
  const valley = 1 - smoothstep(650, 1250, Math.hypot(x * 0.85, z - 900));
  h = lerp(h, RUNWAY.elevation + 2, valley * 0.85);
  // Lake basin to the south-west (carved after the valley so it stays wet).
  const lakeDist = Math.hypot(x + 1050, z - 950);
  const lake = 1 - smoothstep(420, 780, lakeDist);
  h = lerp(h, -4, lake);
  // Runway pad: perfectly flat rectangle with a soft shoulder.
  const rx = Math.abs(x - RUNWAY.x) - RUNWAY.width / 2;
  const rz = Math.abs(z - RUNWAY.z) - RUNWAY.length / 2;
  const padDist = Math.max(rx, rz);
  const pad = 1 - smoothstep(0, 130, padDist);
  h = lerp(h, RUNWAY.elevation, pad);
  return h;
}

export function groundAt(x, z) {
  return Math.max(terrainHeight(x, z), WORLD.lakeLevel);
}

export function onRunway(x, z) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + 4 &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + 10
  );
}

/** The eight course rings, flown in order. Each ring faces back along the
 *  course so the pilot meets it head-on. */
export function buildCourse() {
  const spots = [
    [0, 120, 420],
    [-520, 170, -60],
    [-980, 240, -620],
    [-420, 320, -1180],
    [380, 300, -1240],
    [980, 230, -760],
    [1120, 180, -120],
    [560, 140, 520],
  ];
  return spots.map(([x, y, z], i) => {
    const prev = i === 0 ? [RUNWAY.x, RUNWAY.elevation + 30, RUNWAY.z] : spots[i - 1];
    const dx = x - prev[0];
    const dz = z - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    return {
      x, y, z,
      nx: dx / len, nz: dz / len, // ring normal, along the direction of travel
      radius: COURSE.ringRadius,
      cleared: false,
    };
  });
}

/** Seeded scenery: pines, village houses, a lighthouse, turbines, clouds. */
export function buildScenery(seed) {
  const rng = makeRng(seed * 7919 + 13);
  const trees = [];
  for (let i = 0; i < 520; i += 1) {
    const x = range(rng, -WORLD.halfSize, WORLD.halfSize);
    const z = range(rng, -WORLD.halfSize, WORLD.halfSize);
    const h = terrainHeight(x, z);
    if (h < WORLD.lakeLevel + 1 || h > 210) continue;
    if (onRunway(x, z)) continue;
    if (Math.hypot(x, z - RUNWAY.z) < 190) continue; // keep the strip clear
    trees.push({ x, z, h, s: range(rng, 0.8, 1.7), tone: rng() });
  }
  const houses = [];
  for (let i = 0; i < 26; i += 1) {
    const x = 190 + (i % 6) * 46 + range(rng, -8, 8);
    const z = 820 + Math.floor(i / 6) * 52 + range(rng, -8, 8);
    houses.push({ x, z, h: terrainHeight(x, z), rot: range(rng, -0.3, 0.3), tone: rng(), tall: range(rng, 0.85, 1.3) });
  }
  const turbines = [];
  for (let i = 0; i < 5; i += 1) {
    const x = -1500 + i * 190;
    const z = -1520 + (i % 2) * 120;
    turbines.push({ x, z, h: terrainHeight(x, z), phase: rng() * Math.PI * 2 });
  }
  const clouds = [];
  for (let i = 0; i < 46; i += 1) {
    clouds.push({
      x: range(rng, -WORLD.halfSize, WORLD.halfSize),
      y: range(rng, 330, 520),
      z: range(rng, -WORLD.halfSize, WORLD.halfSize),
      s: range(rng, 90, 230),
      puffs: 3 + Math.floor(rng() * 3),
      seed: Math.floor(rng() * 1e9),
    });
  }
  const lighthouse = { x: -560, z: 640 };
  lighthouse.h = terrainHeight(lighthouse.x, lighthouse.z);
  return { trees, houses, turbines, clouds, lighthouse };
}

export function newFlight() {
  return {
    x: RUNWAY.x,
    y: RUNWAY.elevation + 1.6,
    z: RUNWAY.z + RUNWAY.length / 2 - 40, // lined up at the south end
    yaw: Math.PI, // facing north (-z) down the strip
    pitch: 0,
    bank: 0,
    speed: 0,
    throttle: 0,
    vy: 0,
    onGround: true,
    airborneOnce: false,
    rings: buildCourse(),
    nextRing: 0,
    ringsCleared: 0,
    time: 0,
    score: 0,
    stalled: false,
    finished: null, // 'landed' | 'crash' | 'splash'
    touchdown: null,
    events: [],
  };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Advance the flight by dt. input: {pitch, roll, throttle} each -1..1
 *  (throttle is the target setting 0..1). Events are pushed to state.events. */
export function stepFlight(state, input, dt) {
  if (state.finished) return;
  state.events.length = 0;
  state.time += dt;

  // Throttle spools toward the lever setting.
  state.throttle = clamp(input.throttle, 0, 1);

  // Attitude: pitch and bank chase the stick, bank bleeds back to level.
  const pitchTarget = clamp(input.pitch, -1, 1) * PLANE.maxPitch;
  state.pitch += clamp(pitchTarget - state.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
  const bankTarget = clamp(input.roll, -1, 1) * PLANE.maxBank;
  state.bank += clamp(bankTarget - state.bank, -PLANE.rollRate * dt, PLANE.rollRate * dt);
  if (Math.abs(input.roll) < 0.05) state.bank -= state.bank * Math.min(1, dt * 1.6);

  // Speed: thrust against drag, gravity trades speed for climb.
  const thrust = state.throttle * PLANE.maxSpeed;
  const dragTarget = state.onGround ? thrust * 0.92 : thrust - Math.sin(state.pitch) * 26;
  const accel = state.onGround ? 0.55 : 0.38;
  state.speed += (dragTarget - state.speed) * Math.min(1, accel * dt * 2.2);
  state.speed = clamp(state.speed, 0, 96);

  state.stalled = !state.onGround && state.speed < PLANE.stallSpeed;
  if (state.stalled) state.pitch -= 0.55 * dt; // nose drops

  // Turn: banked lift yaws the nose; faster flight turns slower per bank.
  if (!state.onGround) {
    const turnRate = Math.sin(state.bank) * PLANE.turnFactor * clamp(46 / Math.max(18, state.speed), 0.45, 1.6);
    state.yaw = wrapAngle(state.yaw + turnRate * dt);
  } else {
    state.yaw = wrapAngle(state.yaw + clamp(input.roll, -1, 1) * 0.22 * dt * clamp(state.speed / 12, 0, 1));
  }

  // Velocity from attitude.
  const climb = Math.sin(state.pitch) * state.speed * (state.stalled ? 0.35 : 1);
  state.vy = state.onGround ? 0 : climb - (state.stalled ? 6.5 : 0);
  const flat = Math.cos(state.pitch) * state.speed;
  state.x += Math.sin(state.yaw) * flat * dt;
  state.z += Math.cos(state.yaw) * flat * dt;
  state.y += state.vy * dt;

  // World edge: a gentle push back toward the valley.
  const edge = WORLD.halfSize - 120;
  if (Math.abs(state.x) > edge || Math.abs(state.z) > edge) {
    state.x = clamp(state.x, -edge, edge);
    state.z = clamp(state.z, -edge, edge);
  }
  state.y = Math.min(state.y, 900);

  const ground = groundAt(state.x, state.z);
  const gear = 1.6;

  if (state.onGround) {
    state.y = ground + gear;
    if (state.speed >= PLANE.rotateSpeed && state.pitch > 0.1) {
      state.onGround = false;
      state.airborneOnce = true;
      state.y += 0.5;
      state.events.push(EVENT_TAKEOFF);
    }
    if (!onRunway(state.x, state.z) && state.speed > 14) {
      state.finished = 'crash'; // ran off the strip into the rough
      state.events.push(EVENT_CRASH);
    }
    return;
  }

  // Ring capture: cross the ring plane inside its radius.
  const ring = state.rings[state.nextRing];
  if (ring) {
    const dx = state.x - ring.x;
    const dy = state.y - ring.y;
    const dz = state.z - ring.z;
    const along = dx * ring.nx + dz * ring.nz;
    const radial = Math.hypot(dx - along * ring.nx, dy, dz - along * ring.nz);
    if (Math.abs(along) < Math.max(6, state.speed * dt * 1.6) && radial < ring.radius) {
      ring.cleared = true;
      state.nextRing += 1;
      state.ringsCleared += 1;
      state.score += 250;
      state.events.push(EVENT_RING);
    }
  }

  // Touchdown / terrain contact.
  if (state.y <= ground + gear) {
    const inWater = terrainHeight(state.x, state.z) < WORLD.lakeLevel - 0.5;
    if (inWater) {
      state.finished = 'splash';
      state.events.push(EVENT_SPLASH);
      return;
    }
    const gentle = state.vy > -4.2 && Math.abs(state.bank) < 0.38 && state.speed < 46;
    if (onRunway(state.x, state.z) && gentle && state.airborneOnce) {
      state.finished = 'landed';
      state.touchdown = { sink: state.vy, speed: state.speed, bank: state.bank };
      const smooth = clamp(1 - Math.abs(state.vy) / 4.2, 0, 1);
      state.score += Math.round(400 + smooth * 600);
      state.events.push(EVENT_LANDED);
    } else {
      state.finished = 'crash';
      state.events.push(EVENT_CRASH);
    }
  }
}

/** Heading in degrees 0..360 for the compass (0 = north = -z). */
export function headingDeg(state) {
  let deg = (Math.atan2(Math.sin(state.yaw), -Math.cos(state.yaw)) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

/** Letter grade for a finished run. */
export function gradeRun(state) {
  if (state.finished !== 'landed') return { letter: '—', label: 'Did not land' };
  const all = state.ringsCleared === state.rings.length;
  const fast = state.time < 240;
  if (all && fast && state.score >= 3200) return { letter: 'S', label: 'Skyward ace' };
  if (all) return { letter: 'A', label: 'Full course, clean landing' };
  if (state.ringsCleared >= 5) return { letter: 'B', label: 'Strong run, course unfinished' };
  if (state.ringsCleared >= 2) return { letter: 'C', label: 'Back on the ground in one piece' };
  return { letter: 'D', label: 'Landed — the rings are still waiting' };
}
