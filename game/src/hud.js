// Skyward Valley — heads-up display and screens. Instruments are lit
// glass-cockpit style: speed and altitude tapes, a heading compass, an
// artificial horizon, throttle and vertical-speed readouts, an objective
// arrow and a minimap. The cockpit camera adds a full panel with round
// gauges. Screens (title, brief, pause, crash, landed) live here too.

import { CAMERAS, COURSE, M_TO_FT, MS_TO_KT, RUNWAY, SCREENS } from './config.js';
import { gradeRun, headingDeg, terrainHeight } from './world.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function panel(ctx, x, y, w, h, radius = 8) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = 'rgba(8,18,30,0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#eaf4ff', align = 'left', weight = '600') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function compassStrip(ctx, state, width) {
  const w = Math.min(460, width * 0.44);
  const x = (width - w) / 2;
  const y = 14;
  panel(ctx, x, y, w, 34, 8);
  const hdg = headingDeg(state);
  const pxPerDeg = w / 90;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, w - 6, 28, 6);
  ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    let deg = Math.round(hdg / 5) * 5 + d;
    const offset = ((deg - hdg + 540) % 360) - 180;
    const tx = width / 2 + offset * pxPerDeg;
    deg = ((deg % 360) + 360) % 360;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#cfe8ff' : 'rgba(207,232,255,0.45)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + (major ? 6 : 10));
    ctx.lineTo(tx, y + 16);
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
      text(ctx, label, tx, y + 25, 11, deg === 0 ? '#ffd76a' : '#cfe8ff', 'center', '700');
    }
  }
  ctx.restore();
  // Centre bug + numeric heading.
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 6, y + 2);
  ctx.lineTo(width / 2 + 6, y + 2);
  ctx.lineTo(width / 2, y + 10);
  ctx.closePath();
  ctx.fill();
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, width / 2, y + 46, 13, '#ffd76a', 'center', '700');
}

function tape(ctx, x, y, h, value, step, label, unit, color) {
  panel(ctx, x, y, 74, h, 8);
  text(ctx, label, x + 37, y + 12, 10, '#9fc6e8', 'center', '700');
  const mid = y + h / 2;
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 20, 68, h - 40, 6);
  ctx.clip();
  const first = Math.floor((value - step * 3) / step) * step;
  for (let v = first; v <= value + step * 3; v += step) {
    if (v < 0) continue;
    const ty = mid - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(207,232,255,0.6)';
    ctx.beginPath();
    ctx.moveTo(x + 8, ty);
    ctx.lineTo(x + 22, ty);
    ctx.stroke();
    text(ctx, String(Math.round(v)), x + 48, ty, 11, '#cfe8ff', 'center');
  }
  ctx.restore();
  // Current value box.
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 10, mid - 13, 54, 26, 5);
  ctx.fill();
  text(ctx, `${Math.round(value)}`, x + 37, mid - 3, 15, '#0a1626', 'center', '800');
  text(ctx, unit, x + 37, mid + 8, 8, '#0a1626', 'center', '700');
}

function horizon(ctx, state, cx, cy, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-state.bank);
  const pitchPx = state.pitch * r * 1.6;
  ctx.fillStyle = '#3f7fc4';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.6, pitchPx);
  ctx.lineTo(r * 1.6, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(160,220,255,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy);
  ctx.lineTo(cx - r * 0.16, cy);
  ctx.lineTo(cx, cy + r * 0.1);
  ctx.lineTo(cx + r * 0.16, cy);
  ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
}

function minimap(ctx, state, x, y, size) {
  panel(ctx, x, y, size, size, 8);
  const scale = size / 6800;
  const mx = (wx) => x + size / 2 + wx * scale;
  const mz = (wz) => y + size / 2 + wz * scale;
  // Lake blob + runway.
  ctx.fillStyle = 'rgba(64,138,196,0.55)';
  ctx.beginPath();
  ctx.ellipse(mx(-1050), mz(950), 700 * scale, 620 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e8ecf0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mx(RUNWAY.x), mz(RUNWAY.z - RUNWAY.length / 2));
  ctx.lineTo(mx(RUNWAY.x), mz(RUNWAY.z + RUNWAY.length / 2));
  ctx.stroke();
  state.rings.forEach((ring, i) => {
    ctx.fillStyle = ring.cleared ? '#51e07a' : i === state.nextRing ? '#ffc440' : 'rgba(150,220,255,0.7)';
    ctx.beginPath();
    ctx.arc(mx(ring.x), mz(ring.z), i === state.nextRing ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  });
  // Aircraft triangle, rotated to heading.
  const px = mx(state.x);
  const py = mz(state.z);
  const hdg = (headingDeg(state) * Math.PI) / 180;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(hdg);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(4.4, 5);
  ctx.lineTo(0, 2.6);
  ctx.lineTo(-4.4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, 'VALLEY', x + size / 2, y + size - 9, 9, '#9fc6e8', 'center', '700');
}

function objective(ctx, state, width) {
  const ring = state.rings[state.nextRing];
  const target = ring
    ? { x: ring.x, y: ring.y, z: ring.z, label: `RING ${state.nextRing + 1}/${COURSE.ringCount}` }
    : { x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.z, label: 'LAND ON THE RUNWAY' };
  const dx = target.x - state.x;
  const dz = target.z - state.z;
  const dist = Math.hypot(dx, target.y - state.y, dz);
  const bearing = Math.atan2(dx, -dz);
  const rel = bearing - (headingDeg(state) * Math.PI) / 180;
  const cx = width / 2;
  const cy = 96;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rel);
  ctx.fillStyle = ring ? '#ffc440' : '#51e07a';
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(7, 7);
  ctx.lineTo(0, 3);
  ctx.lineTo(-7, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, `${target.label} · ${dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`}`, cx, cy + 22, 12, ring ? '#ffd76a' : '#8df0a8', 'center', '700');
}

function cockpitPanel(ctx, state, width, height, time) {
  // Nose + glareshield + panel with round gauges (cockpit camera only).
  const panelH = height * 0.3;
  const top = height - panelH;
  ctx.fillStyle = '#141a22';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, top + panelH * 0.32);
  ctx.quadraticCurveTo(width * 0.5, top - panelH * 0.1, width, top + panelH * 0.32);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,160,200,0.25)';
  ctx.stroke();
  // Engine cowling nose.
  ctx.fillStyle = '#232c38';
  ctx.beginPath();
  ctx.ellipse(width / 2, top + panelH * 0.1, width * 0.09, panelH * 0.22, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  const gauge = (gx, gy, r, frac, label, value, color) => {
    ctx.fillStyle = '#0a0f16';
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,220,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i <= 10; i += 1) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(207,232,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * (r - 5), gy + Math.sin(a) * (r - 5));
      ctx.lineTo(gx + Math.cos(a) * (r - 1), gy + Math.sin(a) * (r - 1));
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(a) * (r - 7), gy + Math.sin(a) * (r - 7));
    ctx.stroke();
    ctx.fillStyle = '#eaf4ff';
    ctx.beginPath();
    ctx.arc(gx, gy, 3, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, label, gx, gy + r * 0.52, Math.max(8, r * 0.24), '#9fc6e8', 'center', '700');
    text(ctx, value, gx, gy - r * 0.42, Math.max(9, r * 0.3), '#eaf4ff', 'center', '800');
  };

  const gy = top + panelH * 0.55;
  const r = Math.min(52, panelH * 0.34);
  const kt = state.speed * MS_TO_KT;
  const ft = state.y * M_TO_FT;
  gauge(width * 0.3, gy, r, kt / 180, 'KNOTS', String(Math.round(kt)), '#ffd76a');
  gauge(width * 0.7, gy, r, (ft % 1000) / 1000, 'FEET', String(Math.round(ft)), '#8df0a8');
  horizon(ctx, state, width * 0.5, gy, r * 0.92);
  // Annunciators: stall / gear / rings.
  const lamp = (lx, on, label, onColor) => {
    ctx.fillStyle = on ? onColor : 'rgba(60,72,86,0.7)';
    ctx.beginPath();
    ctx.roundRect(lx - 30, top + panelH * 0.86, 60, 18, 4);
    ctx.fill();
    text(ctx, label, lx, top + panelH * 0.86 + 9, 9, on ? '#0a1626' : '#8aa4ba', 'center', '800');
  };
  lamp(width * 0.3, state.stalled && Math.floor(time * 3) % 2 === 0, 'STALL', '#ff5a4e');
  lamp(width * 0.5, state.nextRing >= COURSE.ringCount, 'LAND', '#51e07a');
  lamp(width * 0.7, state.onGround, 'GROUND', '#ffd76a');
}

export function drawHud(ctx, state, cameraMode, width, height, time, muted) {
  const kt = state.speed * MS_TO_KT;
  const ft = state.y * M_TO_FT;
  const agl = Math.max(0, state.y - terrainHeight(state.x, state.z)) * M_TO_FT;

  compassStrip(ctx, state, width);
  tape(ctx, 16, height * 0.28, height * 0.44, kt, 10, 'AIRSPEED', 'KT', '#ffd76a');
  tape(ctx, width - 90, height * 0.28, height * 0.44, ft, 100, 'ALTITUDE', 'FT', '#8df0a8');
  text(ctx, `AGL ${Math.round(agl)} FT`, width - 53, height * 0.28 + height * 0.44 + 16, 11, '#9fc6e8', 'center', '700');

  if (cameraMode === CAMERAS.CHASE) horizon(ctx, state, width / 2, height * 0.83, 34);
  objective(ctx, state, width);
  minimap(ctx, state, width - 148, 64, 132);

  // Score block, top-left.
  panel(ctx, 16, 14, 168, 76, 8);
  const mm = Math.floor(state.time / 60);
  const ss = Math.floor(state.time % 60);
  text(ctx, `SCORE ${state.score}`, 28, 34, 15, '#eaf4ff', 'left', '800');
  text(ctx, `RINGS ${state.ringsCleared}/${COURSE.ringCount}`, 28, 54, 12, '#ffd76a', 'left', '700');
  text(ctx, `TIME ${mm}:${String(ss).padStart(2, '0')}`, 28, 72, 12, '#9fc6e8', 'left', '700');

  // Throttle + VSI, bottom-left.
  const tx = 16;
  const ty = height - 64;
  panel(ctx, tx, ty, 168, 50, 8);
  text(ctx, 'THROTTLE', tx + 12, ty + 13, 10, '#9fc6e8', 'left', '700');
  ctx.fillStyle = 'rgba(120,160,200,0.25)';
  ctx.beginPath();
  ctx.roundRect(tx + 12, ty + 22, 110, 12, 4);
  ctx.fill();
  ctx.fillStyle = state.throttle > 0.85 ? '#ff9a4e' : '#51c8e0';
  ctx.beginPath();
  ctx.roundRect(tx + 12, ty + 22, 110 * state.throttle, 12, 4);
  ctx.fill();
  text(ctx, `${Math.round(state.throttle * 100)}%`, tx + 130, ty + 28, 12, '#eaf4ff', 'left', '800');
  const vsi = Math.round(state.vy * M_TO_FT * 60);
  text(ctx, `V/S ${vsi >= 0 ? '+' : ''}${vsi} FPM`, tx + 12, ty + 44, 10, '#9fc6e8', 'left', '700');

  if (state.onGround && state.speed < 2) {
    text(ctx, 'R / F or mouse wheel — throttle up to take off', width / 2, height * 0.78, 15, '#eaf4ff', 'center', '700');
  }
  if (state.stalled && Math.floor(time * 3) % 2 === 0) {
    text(ctx, 'STALL — nose down, add power', width / 2, height * 0.4, 20, '#ff5a4e', 'center', '800');
  }
  if (cameraMode === CAMERAS.COCKPIT) cockpitPanel(ctx, state, width, height, time);
  text(ctx, muted ? 'M — sound off' : 'M — sound on · C — camera · P — pause', width - 16, height - 14, 10, 'rgba(207,232,255,0.6)', 'right', '600');
}

function bigTitle(ctx, width, height, title, sub) {
  ctx.fillStyle = 'rgba(6,14,24,0.45)';
  ctx.fillRect(0, 0, width, height);
  text(ctx, title, width / 2, height * 0.3, Math.min(64, width * 0.07), '#ffffff', 'center', '900');
  text(ctx, sub, width / 2, height * 0.3 + 48, Math.min(20, width * 0.024), '#cfe8ff', 'center', '600');
}

function button(ctx, width, y, label) {
  const w = 280;
  const x = (width - w) / 2;
  ctx.fillStyle = '#ffc440';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 46, 10);
  ctx.fill();
  text(ctx, label, width / 2, y + 23, 17, '#241a04', 'center', '800');
  return { x, y, w, h: 46 };
}

export function drawScreen(ctx, screen, state, width, height) {
  if (screen === SCREENS.TITLE) {
    bigTitle(ctx, width, height, 'SKYWARD VALLEY', 'Ring-run flight over a mountain valley');
    const b = button(ctx, width, height * 0.52, '▶  FLY  (Enter)');
    text(ctx, 'Take off · thread all 8 rings · land on the runway', width / 2, height * 0.52 + 76, 14, '#cfe8ff', 'center', '600');
    text(ctx, 'Arrows / WASD or mouse steer · R/F throttle · C camera · H help', width / 2, height * 0.52 + 100, 13, '#9fc6e8', 'center', '600');
    return [b];
  }
  if (screen === SCREENS.BRIEF) {
    bigTitle(ctx, width, height, 'FLIGHT BRIEF', 'How to fly Skyward Valley');
    const lines = [
      'Throttle up with R (or the mouse wheel) and pull back at 45 kt to lift off.',
      'Steer with arrow keys / WASD, or move the mouse. Bank to turn.',
      'Fly through the gold ring — the beacon column and arrow point to it.',
      'Watch airspeed: below 33 kt the wing stalls and the nose drops.',
      'After ring 8, line up on the runway, slow down, flare gently and touch down.',
      'C switches chase / cockpit camera · P pauses · Shift+R restarts · M mutes.',
    ];
    lines.forEach((line, i) => text(ctx, line, width / 2, height * 0.42 + i * 26, 15, '#eaf4ff', 'center', '600'));
    return [button(ctx, width, height * 0.42 + lines.length * 26 + 18, '▶  TAKE OFF  (Enter)')];
  }
  if (screen === SCREENS.PAUSE) {
    bigTitle(ctx, width, height, 'PAUSED', 'P or Esc to keep flying');
    return [button(ctx, width, height * 0.5, '▶  RESUME')];
  }
  if (screen === SCREENS.CRASH) {
    const splash = state.finished === 'splash';
    bigTitle(ctx, width, height, splash ? 'IN THE LAKE' : 'CRASHED', splash ? 'The valley lake is not a runway.' : 'The valley keeps this one. Walk away, fly again.');
    text(ctx, `Rings ${state.ringsCleared}/${COURSE.ringCount} · Score ${state.score}`, width / 2, height * 0.44, 17, '#ffd76a', 'center', '800');
    return [button(ctx, width, height * 0.52, '↻  FLY AGAIN  (Enter)')];
  }
  if (screen === SCREENS.LANDED) {
    const grade = gradeRun(state);
    bigTitle(ctx, width, height, 'LANDED!', `${grade.label}`);
    const mm = Math.floor(state.time / 60);
    const ss = Math.floor(state.time % 60);
    text(ctx, `GRADE  ${grade.letter}`, width / 2, height * 0.42, 34, '#ffd76a', 'center', '900');
    text(ctx, `Rings ${state.ringsCleared}/${COURSE.ringCount} · Score ${state.score} · Time ${mm}:${String(ss).padStart(2, '0')}`, width / 2, height * 0.42 + 44, 16, '#eaf4ff', 'center', '700');
    if (state.touchdown) {
      text(ctx, `Touchdown ${Math.round(state.touchdown.speed * MS_TO_KT)} kt · sink ${Math.abs(Math.round(state.touchdown.sink * M_TO_FT * 60))} fpm`, width / 2, height * 0.42 + 70, 13, '#9fc6e8', 'center', '600');
    }
    return [button(ctx, width, height * 0.58, '↻  FLY AGAIN  (Enter)')];
  }
  return [];
}
