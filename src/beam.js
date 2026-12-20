// The lighthouse beam and the lamp glow: additive light in hazy air.
// Everything here only ever makes pixels brighter (data[i] += value; the
// clamped array stops at 255). Alpha is never touched. No Node imports;
// browser-safe. No Math.random.

import { dot, normalize } from './vec3.js';
import { clamp } from './mathutil.js';

// The screen-space extent of the beam, as { x0, y0, x1, y1 }, or null when
// the whole screen must be used. Points along the axis every length / 32
// metres are projected with their radius times cam.focal / depth; when any
// axis point is behind the camera, or the beam passes within 4 beam radii
// of the camera, the projection is not trustworthy and null is returned.
//
// The projected radius is three beam radii, not one: the brightness is a
// Gaussian of gap / r, so at the nominal radius it is still exp(-1) of
// full. Widening to 3r puts the box edge where the Gaussian is exp(-9),
// below the 8-bit quantisation step, so the box never clips visible light
// and leaves a hard edge.
function beamBox(cam, lamp, dir, length, radius0, spread) {
  // Distance from the camera to the beam segment.
  const wx = cam.pos[0] - lamp[0];
  const wy = cam.pos[1] - lamp[1];
  const wz = cam.pos[2] - lamp[2];
  let u = wx * dir[0] + wy * dir[1] + wz * dir[2];
  if (u < 0) u = 0;
  else if (u > length) u = length;
  const gx = wx - u * dir[0];
  const gy = wy - u * dir[1];
  const gz = wz - u * dir[2];
  // The widest radius the beam can have; 4 of those is the safety margin.
  const rMax = radius0 + length * spread;
  if (Math.sqrt(gx * gx + gy * gy + gz * gz) < 4 * rMax) return null;

  const hw = cam.width / 2;
  const hh = cam.height / 2;
  const focal = cam.focal;
  const fx = cam.forward[0];
  const fy = cam.forward[1];
  const fz = cam.forward[2];
  const rx = cam.right[0];
  const ry = cam.right[1];
  const rz = cam.right[2];
  const ux = cam.up[0];
  const uy = cam.up[1];
  const uz = cam.up[2];
  const px = lamp[0];
  const py = lamp[1];
  const pz = lamp[2];
  const bx = dir[0];
  const by = dir[1];
  const bz = dir[2];
  const step = length / 32;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i <= 32; i++) {
    const t = i * step;
    const qx = px + t * bx - cam.pos[0];
    const qy = py + t * by - cam.pos[1];
    const qz = pz + t * bz - cam.pos[2];
    const zc = qx * fx + qy * fy + qz * fz;
    if (zc <= cam.near) return null; // an axis point is behind the camera
    const xc = qx * rx + qy * ry + qz * rz;
    const yc = qx * ux + qy * uy + qz * uz;
    const sx = hw + (focal * xc) / zc;
    const sy = hh - (focal * yc) / zc;
    // Three beam radii, so the Gaussian has faded below the quantisation
    // step by the box edge (see the comment above).
    const rp = (3 * (radius0 + t * spread) * focal) / zc;
    if (sx - rp < x0) x0 = sx - rp;
    if (sx + rp > x1) x1 = sx + rp;
    if (sy - rp < y0) y0 = sy - rp;
    if (sy + rp > y1) y1 = sy + rp;
  }
  return { x0, y0, x1, y1 };
}

// drawBeam(buf, cam, opts) adds a shaft of light from the lamp along dir.
// opts = { lamp, dir, strength, length = 700, radius0 = 1.2,
//          spread = 0.035, colour = [255, 236, 180], depth = null }.
// `lamp` is the world position of the lamp, `dir` a normalized horizontal
// world vector [x, 0, z] (where the beam points), `strength` 0..1. Does
// nothing when strength <= 0.
//
// `depth` is an optional scene depth buffer: { data, width, height } where
// data is a Float32Array of scene distances along each pixel's view ray
// (Infinity = nothing there) for an image k = depth.width / buf.width times
// the size of buf (k is 1 or 2). Beam points behind the scene vanish, with
// a soft 4 m edge. Without it nothing changes.
//
// Each pixel's view ray is compared with the beam axis by closest approach;
// the pixel is lit by a Gaussian of the gap between the two lines, fattened
// when the view ray runs nearly along the beam (the flare when the beam
// points at the camera) and faded towards the end of the beam.
//
// Speed: the screen bounding box of the beam is found first and only that
// box is looped over; every vector component is a plain local number and no
// array is allocated per pixel.
export function drawBeam(buf, cam, opts) {
  const {
    lamp,
    dir,
    strength,
    length = 700,
    radius0 = 1.2,
    spread = 0.035,
    colour = [255, 236, 180],
    depth = null,
  } = opts;
  if (!(strength > 0)) return;

  const box = beamBox(cam, lamp, dir, length, radius0, spread);
  const d = buf.data;
  const width = buf.width;
  const height = buf.height;
  let px0 = 0;
  let px1 = width;
  let py0 = 0;
  let py1 = height;
  if (box) {
    px0 = Math.max(0, Math.floor(box.x0));
    px1 = Math.min(width, Math.ceil(box.x1));
    py0 = Math.max(0, Math.floor(box.y0));
    py1 = Math.min(height, Math.ceil(box.y1));
    if (px0 >= px1 || py0 >= py1) return;
  }

  // Camera, beam and colour as plain numbers, outside the pixel loops.
  const cx = cam.pos[0];
  const cy = cam.pos[1];
  const cz = cam.pos[2];
  const fx = cam.forward[0];
  const fy = cam.forward[1];
  const fz = cam.forward[2];
  const rx = cam.right[0];
  const ry = cam.right[1];
  const rz = cam.right[2];
  const ux = cam.up[0];
  const uy = cam.up[1];
  const uz = cam.up[2];
  const focal = cam.focal;
  const hw = cam.width / 2;
  const hh = cam.height / 2;
  const near = cam.near;
  const bx = dir[0];
  const by = dir[1];
  const bz = dir[2];
  // w = C - P and its projection on the beam axis.
  const wx = cx - lamp[0];
  const wy = cy - lamp[1];
  const wz = cz - lamp[2];
  const e = bx * wx + by * wy + bz * wz;
  const cr = colour[0];
  const cg = colour[1];
  const cb = colour[2];
  const invLength = 1 / length;
  // Scene depth: k = depth.width / buf.width is 1 or 2, and the sample for
  // pixel (px, py) is the centre of its k x k block of the depth image.
  const depthData = depth ? depth.data : null;
  const depthWidth = depth ? depth.width : 0;
  const depthK = depth ? depth.width / width : 0;
  const depthHalf = depthK >> 1;

  for (let py = py0; py < py1; py++) {
    const sy = hh - (py + 0.5);
    // Row-constant part of the ray direction, before right * s.
    const ax = fx * focal + ux * sy;
    const ay = fy * focal + uy * sy;
    const az = fz * focal + uz * sy;
    for (let px = px0; px < px1; px++) {
      const s = px + 0.5 - hw;
      const vx = ax + rx * s;
      const vy = ay + ry * s;
      const vz = az + rz * s;
      const inv = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz);
      const dx = vx * inv;
      const dy = vy * inv;
      const dz = vz * inv;

      // Closest approach of the view ray and the beam axis.
      const b = dx * bx + dy * by + dz * bz;
      const dd = dx * wx + dy * wy + dz * wz;
      const den = Math.max(1e-4, 1 - b * b);
      let u = (e - b * dd) / den;
      if (u < 0) u = 0;
      else if (u > length) u = length;
      // The nearest point on the view ray to that beam point.
      let sc = b * u - dd;
      if (sc < 0) sc = 0;
      if (sc <= near) continue;

      // Gap between C + sc * D and P + u * B.
      const gxp = wx + sc * dx - u * bx;
      const gyp = wy + sc * dy - u * by;
      const gzp = wz + sc * dz - u * bz;
      const gap2 = gxp * gxp + gyp * gyp + gzp * gzp;
      const r = radius0 + u * spread;

      // A view ray nearly along the beam passes through more lit air.
      const thick = Math.min(6, 1 / Math.sqrt(den));
      const f = 1 - u * invLength;
      let bright =
        strength * Math.exp(-gap2 / (r * r)) * thick * f * f * 0.55;

      // Beam points behind the scene vanish, with a soft 4 m edge: sc is
      // the distance along the view ray to the beam point.
      if (depthData) {
        const sceneDepth =
          depthData[(py * depthK + depthHalf) * depthWidth + px * depthK + depthHalf];
        const occl = clamp((sceneDepth - sc) / 4 + 1, 0, 1);
        if (occl <= 0) continue;
        bright *= occl;
      }

      const i4 = (py * width + px) * 4;
      d[i4] += cr * bright;
      d[i4 + 1] += cg * bright;
      d[i4 + 2] += cb * bright;
    }
  }
}

// drawGlow(buf, cam, pos, opts) adds a round glow centred on the projection
// of the world point pos. opts = { strength, radius = 3,
// colour = [255, 230, 170], minPixels = 5, maxPixels = 220,
// coreWeight = 1, haloWeight = 0.35 }. Does nothing when pos is behind the
// camera or strength <= 0. The glow is drawn out to 6 * R pixels and fades
// to exactly 0 at that edge. coreWeight scales the bright core and
// haloWeight the wide halo, so a softer, wider flare is coreWeight 0 with a
// bigger haloWeight; the defaults give the usual lamp glow.
export function drawGlow(buf, cam, pos, opts) {
  const {
    strength,
    radius = 3,
    colour = [255, 230, 170],
    minPixels = 5,
    maxPixels = 220,
    coreWeight = 1,
    haloWeight = 0.35,
  } = opts;
  if (!(strength > 0)) return;

  // Project pos into camera space.
  const dxw = pos[0] - cam.pos[0];
  const dyw = pos[1] - cam.pos[1];
  const dzw = pos[2] - cam.pos[2];
  const depth = dot([dxw, dyw, dzw], cam.forward);
  if (depth <= cam.near) return; // behind the camera (or at the near plane)
  const xc = dot([dxw, dyw, dzw], cam.right);
  const yc = dot([dxw, dyw, dzw], cam.up);
  const cx = cam.width / 2 + (cam.focal * xc) / depth;
  const cy = cam.height / 2 - (cam.focal * yc) / depth;

  let R = (radius * cam.focal) / depth;
  if (R < minPixels) R = minPixels;
  else if (R > maxPixels) R = maxPixels;
  const reach = 6 * R;

  const d = buf.data;
  const width = buf.width;
  const height = buf.height;
  const px0 = Math.max(0, Math.floor(cx - reach));
  const px1 = Math.min(width, Math.ceil(cx + reach));
  const py0 = Math.max(0, Math.floor(cy - reach));
  const py1 = Math.min(height, Math.ceil(cy + reach));
  const cr = colour[0];
  const cg = colour[1];
  const cb = colour[2];
  const core = 0.08 * R * R; // width of the bright core
  const halfR = 0.5 * R; // width of the halo

  for (let py = py0; py < py1; py++) {
    const dy = py + 0.5 - cy;
    const dy2 = dy * dy;
    for (let px = px0; px < px1; px++) {
      const dx = px + 0.5 - cx;
      const q2 = dx * dx + dy2;
      if (q2 >= reach * reach) continue; // unchanged beyond 6 * R
      const q = Math.sqrt(q2);
      const h = q / halfR;
      const bright =
        strength *
        (coreWeight * Math.exp(-q2 / core) + haloWeight / (1 + h * h)) *
        (1 - q / reach);
      const i4 = (py * width + px) * 4;
      d[i4] += cr * bright;
      d[i4 + 1] += cg * bright;
      d[i4 + 2] += cb * bright;
    }
  }
}

// beamFacing(cam, lamp, dir) -> 0..1: how directly the beam points at the
// camera. 1 when it points straight at it, 0 when it points away. The scene
// uses it to scale the lamp glow.
export function beamFacing(cam, lamp, dir) {
  const to = normalize([cam.pos[0] - lamp[0], 0, cam.pos[2] - lamp[2]]);
  const f = Math.max(0, dot(dir, to));
  return Math.pow(f, 60);
}