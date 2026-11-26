// Keyboard + mouse controls. Keys held down steer; the mouse, while the
// pointer is over the canvas and no steering key is down, nudges the
// stick toward the cursor. Wheel and R/F move the throttle lever.

import { PLANE } from './config.js';

export function createInput(canvas, onAction) {
  const held = new Set();
  const state = {
    pitch: 0,
    roll: 0,
    throttle: 0,
    mouseX: 0.5,
    mouseY: 0.5,
    mouseActive: false,
    anyKey: false,
  };

  const keyPitch = () => (held.has('ArrowDown') || held.has('KeyS') ? 1 : 0) - (held.has('ArrowUp') || held.has('KeyW') ? 1 : 0);
  const keyRoll = () => (held.has('ArrowRight') || held.has('KeyD') ? 1 : 0) - (held.has('ArrowLeft') || held.has('KeyA') ? 1 : 0);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    state.anyKey = true;
    if (e.code === 'KeyC') onAction('camera');
    if (e.code === 'KeyM') onAction('mute');
    if (e.code === 'KeyP' || e.code === 'Escape') onAction('pause');
    if (e.code === 'KeyR' && e.shiftKey) onAction('restart');
    if (e.code === 'Enter' || e.code === 'Space') onAction('confirm');
    if (e.code === 'KeyH') onAction('help');
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = (e.clientX - rect.left) / rect.width;
    state.mouseY = (e.clientY - rect.top) / rect.height;
    state.mouseActive = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    onAction('click', { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height });
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.throttle = Math.min(1, Math.max(0, state.throttle - Math.sign(e.deltaY) * 0.06));
  }, { passive: false });

  function poll(dt) {
    if (held.has('KeyR') && !held.has('ShiftLeft') && !held.has('ShiftRight')) {
      state.throttle = Math.min(1, state.throttle + PLANE.throttleRate * dt);
    }
    if (held.has('KeyF')) state.throttle = Math.max(0, state.throttle - PLANE.throttleRate * dt);
    if (held.has('Digit0')) state.throttle = 0;
    if (held.has('Digit9')) state.throttle = 1;

    const kp = keyPitch();
    const kr = keyRoll();
    if (kp !== 0 || kr !== 0) {
      state.pitch = kp;
      state.roll = kr;
    } else if (state.mouseActive) {
      // Mouse steer: cursor above centre climbs, left/right banks.
      state.pitch = Math.max(-1, Math.min(1, (0.5 - state.mouseY) * 2.4));
      state.roll = Math.max(-1, Math.min(1, (state.mouseX - 0.5) * 2.4));
    } else {
      state.pitch = 0;
      state.roll = 0;
    }
    return { pitch: state.pitch, roll: state.roll, throttle: state.throttle };
  }

  function resetThrottle(v) {
    state.throttle = v;
  }

  return { poll, resetThrottle, state };
}
