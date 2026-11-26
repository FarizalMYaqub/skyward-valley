// Skyward Valley — entry point. Wires the simulation (world.js), the
// renderer (render.js), the HUD/screens (hud.js), controls (input.js)
// and sound (audio.js) into a fixed-step game loop, and serves the
// deterministic screenshot scenes from shots.js when ?shot= is present.

import { CAMERAS, SCREENS, STEP } from './config.js';
import { buildScenery, newFlight, stepFlight, EVENT_CRASH, EVENT_LANDED, EVENT_RING, EVENT_SPLASH, EVENT_TAKEOFF } from './world.js';
import { renderWorld } from './render.js';
import { drawHud, drawScreen } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { runShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;
const shotName = params.get('shot');

const scenery = buildScenery(seed);
const audio = createAudio();

let screen = SCREENS.TITLE;
let state = newFlight();
let cameraMode = CAMERAS.CHASE;
let smooth = { pos: null };
let buttons = [];
let stallBeepAt = 0;
let simTime = 0;

function announce(msg) {
  statusEl.textContent = msg;
}

function startFlight() {
  state = newFlight();
  smooth = { pos: null };
  input.resetThrottle(0);
  screen = SCREENS.FLY;
  announce('On the runway. Throttle up with R to take off.');
}

const input = createInput(canvas, (action, data) => {
  audio.unlock();
  if (action === 'camera') {
    cameraMode = cameraMode === CAMERAS.CHASE ? CAMERAS.COCKPIT : CAMERAS.CHASE;
    audio.click();
  } else if (action === 'mute') {
    audio.setMuted(!audio.muted);
  } else if (action === 'pause') {
    if (screen === SCREENS.FLY) screen = SCREENS.PAUSE;
    else if (screen === SCREENS.PAUSE) screen = SCREENS.FLY;
  } else if (action === 'restart') {
    startFlight();
  } else if (action === 'help') {
    if (screen === SCREENS.FLY || screen === SCREENS.TITLE) screen = SCREENS.BRIEF;
  } else if (action === 'confirm') {
    advance();
  } else if (action === 'click') {
    const rect = canvas.getBoundingClientRect();
    const px = data.x * rect.width;
    const py = data.y * rect.height;
    for (const b of buttons) {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        advance();
        return;
      }
    }
    if (screen !== SCREENS.FLY) advance();
  }
});

function advance() {
  audio.click();
  if (screen === SCREENS.TITLE) screen = SCREENS.BRIEF;
  else if (screen === SCREENS.BRIEF) startFlight();
  else if (screen === SCREENS.PAUSE) screen = SCREENS.FLY;
  else if (screen === SCREENS.CRASH || screen === SCREENS.LANDED) startFlight();
}

function handleEvents() {
  for (const ev of state.events) {
    if (ev === EVENT_RING) {
      audio.ring();
      announce(`Ring ${state.ringsCleared} of ${state.rings.length} cleared.`);
    } else if (ev === EVENT_TAKEOFF) {
      audio.takeoff();
      announce('Airborne. Follow the arrow to the gold ring.');
    } else if (ev === EVENT_LANDED) {
      audio.landed();
      screen = SCREENS.LANDED;
      announce('Landed safely.');
    } else if (ev === EVENT_CRASH || ev === EVENT_SPLASH) {
      audio.crash();
      screen = SCREENS.CRASH;
      announce(ev === EVENT_SPLASH ? 'Down in the lake.' : 'Crashed.');
    }
  }
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

function frame(now) {
  const width = canvas.width;
  const height = canvas.height;
  renderWorld(ctx, state, scenery, cameraMode, width, height, simTime, smooth);
  buttons = [];
  if (screen === SCREENS.FLY || screen === SCREENS.PAUSE) {
    drawHud(ctx, state, cameraMode, width, height, simTime, audio.muted);
  }
  if (screen !== SCREENS.FLY) {
    buttons = drawScreen(ctx, screen, state, width, height);
    if (screen === SCREENS.TITLE || screen === SCREENS.BRIEF) {
      // Keep the parked aeroplane's HUD off the menu screens.
    }
  }
  void now;
}

if (shotName) {
  const shot = runShot(shotName);
  if (shot) {
    state = shot.state;
    screen = shot.screen;
    cameraMode = shot.camera;
    simTime = state.time;
    frame(0);
    window.__shotReady = true;
  }
} else {
  let last = performance.now();
  let acc = 0;
  const loop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (screen === SCREENS.FLY) {
      acc += dt;
      const controls = input.poll(dt);
      while (acc >= STEP) {
        stepFlight(state, controls, STEP);
        handleEvents();
        acc -= STEP;
        simTime += STEP;
        if (state.finished) break;
      }
      audio.engine(state.throttle, state.speed);
      if (state.stalled && simTime - stallBeepAt > 0.7) {
        stallBeepAt = simTime;
        audio.stall();
      }
    } else {
      audio.silence();
      simTime += dt; // menus still animate (prop, turbines, ring pulse)
    }
    frame(now);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// Playtest hooks (also used by the screenshot driver to verify state).
window.__game = {
  get screen() { return screen; },
  get state() { return state; },
  get camera() { return cameraMode; },
};
