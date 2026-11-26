// Skyward Valley — software 3D renderer on a 2D canvas. A painter's-
// algorithm heightfield world: sky, terrain quads, lake, runway, rings,
// village, pines, turbines, clouds and a low-poly aeroplane, projected
// through a chase or cockpit camera. No libraries, no images.

import { CAMERAS, RUNWAY, WORLD } from './config.js';
import { terrainHeight } from './world.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mixColor(a, b, t) {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}
function css(c, alpha = 1) {
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

const SKY_TOP = [52, 110, 190];
const SKY_HORIZON = [176, 216, 240];
const FOG = [168, 205, 232];

function terrainColor(h, slope, tone, patch) {
  let c;
  if (h < WORLD.lakeLevel + 0.4) c = [46, 110, 168]; // lake bed under water
  else if (h < 14) c = [196, 178, 120]; // sandy shore
  else if (h < 70) {
    // Farmland patchwork on the valley floor: meadow greens, wheat, ploughed earth.
    const fields = [[86, 158, 74], [120, 178, 82], [172, 164, 92], [140, 116, 78], [98, 166, 96]];
    c = fields[Math.floor(patch * fields.length) % fields.length];
    c = mixColor(c, [120, 178, 82], tone * 0.35);
  }
  else if (h < 130) c = mixColor([64, 128, 66], [96, 140, 70], tone); // forest green
  else if (h < 210) c = mixColor([120, 104, 78], [140, 122, 92], tone); // rocky
  else c = mixColor([196, 200, 206], [240, 244, 248], tone); // snow
  const shade = clamp(1 - slope * 0.55, 0.55, 1.08);
  return [Math.round(c[0] * shade), Math.round(c[1] * shade), Math.round(c[2] * shade)];
}

/** Build the camera for this frame. Returns position + orthonormal basis. */
export function makeCamera(state, mode, width, height, smooth) {
  const fwd = [
    Math.sin(state.yaw) * Math.cos(state.pitch),
    Math.sin(state.pitch),
    Math.cos(state.yaw) * Math.cos(state.pitch),
  ];
  let pos;
  let look;
  let rollAmt;
  if (mode === CAMERAS.COCKPIT) {
    pos = [state.x, state.y + 1.1, state.z];
    look = [state.x + fwd[0] * 30, state.y + 1.1 + fwd[1] * 30, state.z + fwd[2] * 30];
    rollAmt = state.bank;
  } else {
    const back = 19;
    const up = 5.2;
    const target = [
      state.x - fwd[0] * back,
      state.y + up - fwd[1] * back * 0.4,
      state.z - fwd[2] * back,
    ];
    if (smooth.pos) {
      const k = 0.16;
      smooth.pos = [
        lerp(smooth.pos[0], target[0], k),
        lerp(smooth.pos[1], target[1], k),
        lerp(smooth.pos[2], target[2], k),
      ];
    } else smooth.pos = target;
    pos = smooth.pos;
    look = [state.x + fwd[0] * 30, state.y + fwd[1] * 30, state.z + fwd[2] * 30];
    rollAmt = state.bank * 0.55;
  }
  // Basis: forward, right, up — then roll the frame around forward.
  let f = [look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]];
  const fl = Math.hypot(f[0], f[1], f[2]) || 1;
  f = [f[0] / fl, f[1] / fl, f[2] / fl];
  let r = [-f[2], 0, f[0]]; // right = forward × world-up, normalised below
  const rl = Math.hypot(r[0], r[1], r[2]) || 1;
  r = [r[0] / rl, r[1] / rl, r[2] / rl];
  let u = [
    r[1] * f[2] - r[2] * f[1],
    r[2] * f[0] - r[0] * f[2],
    r[0] * f[1] - r[1] * f[0],
  ];
  const cr = Math.cos(rollAmt);
  const sr = Math.sin(rollAmt);
  const r2 = [r[0] * cr + u[0] * sr, r[1] * cr + u[1] * sr, r[2] * cr + u[2] * sr];
  const u2 = [u[0] * cr - r[0] * sr, u[1] * cr - r[1] * sr, u[2] * cr - r[2] * sr];
  const focal = height * 0.92;
  return { pos, f, r: r2, u: u2, focal, cx: width / 2, cy: height / 2 };
}

function project(cam, x, y, z) {
  const dx = x - cam.pos[0];
  const dy = y - cam.pos[1];
  const dz = z - cam.pos[2];
  const cz = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
  if (cz < 1.2) return null;
  const cx = dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2];
  const cy = dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2];
  return { x: cam.cx + (cx / cz) * cam.focal, y: cam.cy - (cy / cz) * cam.focal, z: cz };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function fogged(color, depth) {
  const t = clamp((depth - 350) / 2400, 0, 0.82);
  return css(mixColor(color, FOG, t));
}

function drawSky(ctx, cam, width, height, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, css(SKY_TOP));
  grad.addColorStop(0.55, css(mixColor(SKY_TOP, SKY_HORIZON, 0.55)));
  grad.addColorStop(1, css(SKY_HORIZON));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Sun: fixed direction, drawn where it projects.
  const sunDir = [0.45, 0.62, -0.64];
  const sp = project(cam, cam.pos[0] + sunDir[0] * 4000, cam.pos[1] + sunDir[1] * 4000, cam.pos[2] + sunDir[2] * 4000);
  if (sp) {
    const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 130);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.25, 'rgba(255,236,170,0.55)');
    glow.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sp.x - 130, sp.y - 130, 260, 260);
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 17, 0, Math.PI * 2);
    ctx.fill();
  }
  void time;
}

function drawTerrain(ctx, cam, width, height) {
  const cell = WORLD.cell;
  const n = WORLD.viewCells;
  const ccx = Math.round(cam.pos[0] / cell);
  const ccz = Math.round(cam.pos[2] / cell);
  const quads = [];
  // Corner height cache for this frame.
  const heights = new Map();
  const hAt = (gx, gz) => {
    const key = gx * 100000 + gz;
    let v = heights.get(key);
    if (v === undefined) {
      v = terrainHeight(gx * cell, gz * cell);
      heights.set(key, v);
    }
    return v;
  };
  for (let gz = ccz - n; gz < ccz + n; gz += 1) {
    for (let gx = ccx - n; gx < ccx + n; gx += 1) {
      const x0 = gx * cell;
      const z0 = gz * cell;
      const h00 = hAt(gx, gz);
      const h10 = hAt(gx + 1, gz);
      const h11 = hAt(gx + 1, gz + 1);
      const h01 = hAt(gx, gz + 1);
      const p0 = project(cam, x0, h00, z0);
      const p1 = project(cam, x0 + cell, h10, z0);
      const p2 = project(cam, x0 + cell, h11, z0 + cell);
      const p3 = project(cam, x0, h01, z0 + cell);
      if (!p0 || !p1 || !p2 || !p3) continue;
      if ((p0.x < -80 && p1.x < -80 && p2.x < -80 && p3.x < -80) ||
          (p0.x > width + 80 && p1.x > width + 80 && p2.x > width + 80 && p3.x > width + 80) ||
          (p0.y < -80 && p1.y < -80 && p2.y < -80 && p3.y < -80) ||
          (p0.y > height + 80 && p1.y > height + 80 && p2.y > height + 80 && p3.y > height + 80)) continue;
      const avgH = (h00 + h10 + h11 + h01) / 4;
      const slope = (Math.abs(h10 - h00) + Math.abs(h01 - h00)) / cell;
      const tone = ((gx * 73856093) ^ (gz * 19349663)) % 100 / 100;
      // Field patches change every few cells, not every cell.
      const patch = ((Math.floor(gx / 3) * 2654435761) ^ (Math.floor(gz / 3) * 40503)) % 100 / 100;
      quads.push({ pts: [p0, p1, p2, p3], depth: (p0.z + p2.z) / 2, color: terrainColor(avgH, slope, Math.abs(tone), Math.abs(patch)) });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) poly(ctx, q.pts, fogged(q.color, q.depth));
}

function drawLake(ctx, cam) {
  // One broad water sheet over the basin; terrain pokes through at shores.
  const cx = -1050;
  const cz = 950;
  const r = 760;
  const corners = [
    [cx - r, cz - r], [cx + r, cz - r], [cx + r, cz + r], [cx - r, cz + r],
  ].map(([x, z]) => project(cam, x, WORLD.lakeLevel, z));
  if (corners.some((p) => !p)) return;
  poly(ctx, corners, 'rgba(64,138,196,0.82)');
}

function drawRunway(ctx, cam) {
  const y = RUNWAY.elevation + 0.35;
  const hw = RUNWAY.width / 2;
  const hl = RUNWAY.length / 2;
  const strip = [
    [RUNWAY.x - hw, RUNWAY.z - hl], [RUNWAY.x + hw, RUNWAY.z - hl],
    [RUNWAY.x + hw, RUNWAY.z + hl], [RUNWAY.x - hw, RUNWAY.z + hl],
  ].map(([x, z]) => project(cam, x, y, z));
  if (strip.some((p) => !p)) return;
  poly(ctx, strip, '#3c4148');
  // Threshold stripes + centreline dashes.
  ctx.fillStyle = '#e8ecf0';
  for (let i = -2; i <= 2; i += 1) {
    if (i === 0) continue;
    for (const end of [-1, 1]) {
      const zc = RUNWAY.z + end * (hl - 16);
      const pts = [
        [RUNWAY.x + i * 5 - 1.4, zc - 7], [RUNWAY.x + i * 5 + 1.4, zc - 7],
        [RUNWAY.x + i * 5 + 1.4, zc + 7], [RUNWAY.x + i * 5 - 1.4, zc + 7],
      ].map(([x, z]) => project(cam, x, y + 0.05, z));
      if (pts.every((p) => p)) poly(ctx, pts, '#e8ecf0');
    }
  }
  for (let d = -hl + 40; d < hl - 30; d += 34) {
    const pts = [
      [RUNWAY.x - 0.8, RUNWAY.z + d], [RUNWAY.x + 0.8, RUNWAY.z + d],
      [RUNWAY.x + 0.8, RUNWAY.z + d + 16], [RUNWAY.x - 0.8, RUNWAY.z + d + 16],
    ].map(([x, z]) => project(cam, x, y + 0.05, z));
    if (pts.every((p) => p)) poly(ctx, pts, '#dfe5ea');
  }
  // Edge lights.
  ctx.fillStyle = '#ffd76a';
  for (let d = -hl; d <= hl; d += 40) {
    for (const side of [-1, 1]) {
      const p = project(cam, RUNWAY.x + side * (hw + 1.5), y + 0.6, RUNWAY.z + d);
      if (p && p.z < 1600) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.2, 90 / p.z), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawRings(ctx, cam, state, time) {
  state.rings.forEach((ring, idx) => {
    const isNext = idx === state.nextRing;
    const segs = 28;
    // Ring plane basis: up is world up unless the normal is vertical.
    const up = [0, 1, 0];
    const side = [ring.nz * up[1] - 0, 0, -ring.nx * up[1]];
    const sl = Math.hypot(side[0], side[2]) || 1;
    side[0] /= sl; side[2] /= sl;
    const pts = [];
    let depth = 0;
    let ok = true;
    for (let i = 0; i <= segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a) * ring.radius;
      const sa = Math.sin(a) * ring.radius;
      const p = project(cam,
        ring.x + side[0] * ca,
        ring.y + sa,
        ring.z + side[2] * ca);
      if (!p) { ok = false; break; }
      pts.push(p);
      depth += p.z;
    }
    if (!ok) return;
    depth /= pts.length;
    const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 5) : 1;
    const color = ring.cleared
      ? 'rgba(110,220,140,0.35)'
      : isNext
        ? `rgba(255,196,64,${0.95 * pulse})`
        : 'rgba(150,220,255,0.5)';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = color;
    ctx.lineWidth = clamp(320 / depth, 1.4, 7);
    ctx.stroke();
    if (isNext) {
      // Beacon column so the next ring is findable from anywhere.
      const top = project(cam, ring.x, ring.y + 260, ring.z);
      const bot = project(cam, ring.x, ring.y - ring.radius, ring.z);
      if (top && bot) {
        ctx.beginPath();
        ctx.moveTo(bot.x, bot.y);
        ctx.lineTo(top.x, top.y);
        ctx.strokeStyle = 'rgba(255,196,64,0.28)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  });
}

function drawTrees(ctx, cam, scenery) {
  for (const t of scenery.trees) {
    const base = project(cam, t.x, t.h, t.z);
    if (!base || base.z > 1500) continue;
    const hgt = (9 * t.s * cam.focal) / base.z;
    const wid = hgt * 0.34;
    const green = mixColor([34, 96, 44], [58, 132, 58], t.tone);
    ctx.fillStyle = fogged(green, base.z);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y - hgt);
    ctx.lineTo(base.x - wid, base.y);
    ctx.lineTo(base.x + wid, base.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = fogged([92, 64, 40], base.z);
    ctx.fillRect(base.x - wid * 0.1, base.y - hgt * 0.08, wid * 0.2, hgt * 0.12);
  }
}

function drawBox(ctx, cam, x, y, z, w, h, d, rot, wall, roof) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const corner = (lx, ly, lz) => project(cam, x + lx * c - lz * s, y + ly, z + lx * s + lz * c);
  const hw = w / 2;
  const hd = d / 2;
  const b = [corner(-hw, 0, -hd), corner(hw, 0, -hd), corner(hw, 0, hd), corner(-hw, 0, hd)];
  const t = [corner(-hw, h, -hd), corner(hw, h, -hd), corner(hw, h, hd), corner(-hw, h, hd)];
  if ([...b, ...t].some((p) => !p)) return;
  const depth = b[0].z;
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    poly(ctx, [b[i], b[j], t[j], t[i]], fogged(wall, depth));
  }
  const ridge = [corner(0, h * 1.55, -hd), corner(0, h * 1.55, hd)];
  if (ridge.every((p) => p)) {
    poly(ctx, [t[0], t[1], ridge[0]], fogged(roof, depth));
    poly(ctx, [t[1], t[2], ridge[1], ridge[0]], fogged(roof, depth));
    poly(ctx, [t[2], t[3], ridge[1]], fogged(roof, depth));
    poly(ctx, [t[3], t[0], ridge[0], ridge[1]], fogged(roof, depth));
  }
}

function drawScenery(ctx, cam, scenery, time) {
  for (const house of scenery.houses) {
    const wall = mixColor([226, 214, 196], [206, 188, 168], house.tone);
    const roof = mixColor([150, 66, 52], [120, 54, 46], house.tone);
    drawBox(ctx, cam, house.x, house.h, house.z, 11, 6.5 * house.tall, 9, house.rot, wall, roof);
  }
  // Lighthouse on the shore.
  const lh = scenery.lighthouse;
  for (let i = 0; i < 5; i += 1) {
    const band = i % 2 === 0 ? [238, 240, 242] : [196, 60, 52];
    const y0 = lh.h + i * 4.4;
    const a = project(cam, lh.x - 2.6, y0, lh.z);
    const b = project(cam, lh.x + 2.6, y0, lh.z);
    const c2 = project(cam, lh.x + 2.2, y0 + 4.4, lh.z);
    const d = project(cam, lh.x - 2.2, y0 + 4.4, lh.z);
    if (a && b && c2 && d) poly(ctx, [a, b, c2, d], fogged(band, a.z));
  }
  const lamp = project(cam, lh.x, lh.h + 24, lh.z);
  if (lamp) {
    ctx.fillStyle = 'rgba(255,240,170,0.9)';
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, Math.max(1.5, 260 / lamp.z), 0, Math.PI * 2);
    ctx.fill();
  }
  // Wind turbines on the north ridge.
  for (const t of scenery.turbines) {
    const base = project(cam, t.x, t.h, t.z);
    const hub = project(cam, t.x, t.h + 34, t.z);
    if (!base || !hub || base.z > 2600) continue;
    ctx.strokeStyle = fogged([225, 230, 235], base.z);
    ctx.lineWidth = clamp(140 / base.z, 1, 3.4);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(hub.x, hub.y);
    ctx.stroke();
    const blade = (15 * cam.focal) / base.z;
    for (let i = 0; i < 3; i += 1) {
      const a = t.phase + time * 0.9 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(hub.x, hub.y);
      ctx.lineTo(hub.x + Math.cos(a) * blade, hub.y + Math.sin(a) * blade);
      ctx.stroke();
    }
  }
}

function drawClouds(ctx, cam, scenery) {
  for (const cloud of scenery.clouds) {
    const p = project(cam, cloud.x, cloud.y, cloud.z);
    if (!p || p.z > 4200) continue;
    const s = (cloud.s * cam.focal) / p.z;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    for (let i = 0; i < cloud.puffs; i += 1) {
      const off = (i - (cloud.puffs - 1) / 2) * s * 0.42;
      const w = s * (0.5 - Math.abs(i - (cloud.puffs - 1) / 2) * 0.07);
      ctx.beginPath();
      ctx.ellipse(p.x + off, p.y + (i % 2) * s * 0.06, w, w * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** The aeroplane itself, low-poly, for the chase camera. */
function drawPlane(ctx, cam, state, time) {
  const cy = Math.cos(state.yaw);
  const sy = Math.sin(state.yaw);
  const cp = Math.cos(state.pitch);
  const sp = Math.sin(state.pitch);
  const cb = Math.cos(state.bank);
  const sb = Math.sin(state.bank);
  // Local frame: +z forward, +x right, +y up. Rotate bank→pitch→yaw.
  const xf = (lx, ly, lz) => {
    let x = lx * cb - ly * sb;
    let y = lx * sb + ly * cb;
    let z = lz;
    const y2 = y * cp + z * sp;
    const z2 = -y * sp + z * cp;
    y = y2; z = z2;
    return project(cam, state.x + x * cy + z * sy, state.y + y, state.z - x * sy + z * cy);
  };
  const faces = [];
  const quad = (a, b, c, d, color) => {
    const pts = [xf(...a), xf(...b), xf(...c), xf(...d)];
    if (pts.some((p) => !p)) return;
    faces.push({ pts, depth: pts.reduce((s, p) => s + p.z, 0) / 4, color });
  };
  const tri = (a, b, c, color) => {
    const pts = [xf(...a), xf(...b), xf(...c)];
    if (pts.some((p) => !p)) return;
    faces.push({ pts, depth: pts.reduce((s, p) => s + p.z, 0) / 3, color });
  };
  const body = [216, 222, 228];
  const belly = [150, 160, 172];
  const accent = [214, 84, 48];
  const dark = [52, 60, 70];
  // Fuselage (tapered box), nose at +z.
  quad([-0.55, -0.5, -2.6], [0.55, -0.5, -2.6], [0.42, -0.42, 2.2], [-0.42, -0.42, 2.2], belly);
  quad([-0.55, 0.5, -2.6], [0.55, 0.5, -2.6], [0.42, 0.42, 2.2], [-0.42, 0.42, 2.2], body);
  quad([-0.55, -0.5, -2.6], [-0.55, 0.5, -2.6], [-0.42, 0.42, 2.2], [-0.42, -0.42, 2.2], body);
  quad([0.55, -0.5, -2.6], [0.55, 0.5, -2.6], [0.42, 0.42, 2.2], [0.42, -0.42, 2.2], body);
  quad([-0.42, -0.42, 2.2], [0.42, -0.42, 2.2], [0.42, 0.42, 2.2], [-0.42, 0.42, 2.2], accent);
  // Canopy.
  quad([-0.34, 0.42, 0.1], [0.34, 0.42, 0.1], [0.3, 0.42, 1.1], [-0.3, 0.42, 1.1], dark);
  // Main wing (with a leading edge so it reads as a wing, not a line) + tail.
  quad([-4.6, 0.05, 0.55], [4.6, 0.05, 0.55], [4.6, 0.05, -0.5], [-4.6, 0.05, -0.5], accent);
  quad([-4.6, 0.05, 0.55], [4.6, 0.05, 0.55], [4.6, -0.1, 0.55], [-4.6, -0.1, 0.55], dark);
  quad([-4.6, -0.1, 0.55], [4.6, -0.1, 0.55], [4.6, -0.1, -0.5], [-4.6, -0.1, -0.5], belly);
  quad([-1.7, 0.12, -2.5], [1.7, 0.12, -2.5], [1.7, 0.12, -3.1], [-1.7, 0.12, -3.1], accent);
  tri([0, 0.4, -2.2], [0, 0.4, -3.1], [0, 1.5, -3.0], accent);
  faces.sort((a, b) => b.depth - a.depth);
  for (const f of faces) poly(ctx, f.pts, css(f.color));
  // Propeller disc, spinning with throttle.
  const hub = xf(0, 0, 2.45);
  if (hub) {
    const r = (1.05 * cam.focal) / hub.z;
    ctx.fillStyle = 'rgba(40,46,54,0.22)';
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, r, 0, Math.PI * 2);
    ctx.fill();
    const a = time * (6 + state.throttle * 40);
    ctx.strokeStyle = 'rgba(30,34,40,0.8)';
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(hub.x - Math.cos(a) * r, hub.y - Math.sin(a) * r);
    ctx.lineTo(hub.x + Math.cos(a) * r, hub.y + Math.sin(a) * r);
    ctx.stroke();
  }
  // Wingtip lights.
  const left = xf(-4.6, 0.05, 0);
  const right = xf(4.6, 0.05, 0);
  if (left) { ctx.fillStyle = '#ff5a4e'; ctx.beginPath(); ctx.arc(left.x, left.y, 2.4, 0, Math.PI * 2); ctx.fill(); }
  if (right) { ctx.fillStyle = '#51e07a'; ctx.beginPath(); ctx.arc(right.x, right.y, 2.4, 0, Math.PI * 2); ctx.fill(); }
}

/** Render one frame of the 3D world (HUD is drawn separately). */
export function renderWorld(ctx, state, scenery, cameraMode, width, height, time, smooth) {
  const cam = makeCamera(state, cameraMode, width, height, smooth);
  drawSky(ctx, cam, width, height, time);
  drawClouds(ctx, cam, scenery);
  drawTerrain(ctx, cam, width, height);
  drawLake(ctx, cam);
  drawRunway(ctx, cam);
  drawScenery(ctx, cam, scenery, time);
  drawTrees(ctx, cam, scenery);
  drawRings(ctx, cam, state, time);
  if (cameraMode === CAMERAS.CHASE) drawPlane(ctx, cam, state, time);
  return cam;
}
