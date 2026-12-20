// The surf: a band of white water where the swell washes against the
// headland. Bright at the instantaneous water surface, rising and falling
// with the swell, broken up by a drifting three-octave value-noise texture
// and broken into patches so it is foam and not a stripe, fading as it goes
// up the rock. Changes only pixels whose face (faces[ids[i] - 1]) has
// ground: true, exactly like drawGroundFx.
// No Node imports; browser-safe. No Math.random.
//
// Speed: as in src/groundfx.js — the plane of every ground face is computed
// once and cached in a flat Float64Array indexed by face index; pixels far
// from the water are rejected before any wave work; plain numbers inside
// the loops; nothing is allocated per pixel.

import { faceNormal, faceCentre } from './mesh.js';
import { waveHeight } from './sea.js';
import { hash2 } from './color.js';
import { smoothstep } from './mathutil.js';

// Value noise: the bilinear blend of hash2 at the four corners of the unit
// cell containing (x, y), with smoothstep weights, so it is continuous in
// x and y (unlike the raw cell hash). No allocation, no Math.random.
export function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const e = hash2(xi + 1, yi + 1);
  const top = a + (b - a) * ux;
  const bottom = c + (e - c) * ux;
  return top + (bottom - top) * uy;
}

// Plane cache for one face: normal (nx, ny, nz) and offset c with N . X = c,
// plus the numerator c - N . cam.pos precomputed (plane[5 * fi + 4]) so the
// pixel loop does one dot product less. Only ground faces are cached.
function fillPlaneCache(faces, cache, cam) {
  const nf = faces.length;
  for (let i = 0; i < nf; i++) {
    if (!faces[i].ground) continue;
    const n = faceNormal(faces[i]);
    const c = faceCentre(faces[i]);
    const off = n[0] * c[0] + n[1] * c[1] + n[2] * c[2];
    cache[i * 5] = n[0];
    cache[i * 5 + 1] = n[1];
    cache[i * 5 + 2] = n[2];
    cache[i * 5 + 3] = off;
    cache[i * 5 + 4] = off - (n[0] * cam.pos[0] + n[1] * cam.pos[1] + n[2] * cam.pos[2]);
  }
}

// Brightens the ground faces near the water with a band of foam.
// opts = { t, level = 0, band = 1.4, colour = [240, 248, 252],
// strength = 0.9, texScale = 2.5, drop = 0.45 }; t is the time in seconds.
// Does nothing when strength <= 0. Alpha is not changed.
export function drawSurf(buf, cam, faces, ids, opts) {
  const {
    t,
    level = 0,
    band = 1.4,
    colour = [240, 248, 252],
    strength = 0.9,
    texScale = 2.5,
    drop = 0.45,
  } = opts;
  if (strength <= 0) return;

  // Which faces are ground, and the plane of each ground face, once.
  const nf = faces.length;
  const isGround = new Uint8Array(nf);
  const plane = new Float64Array(nf * 5);
  for (let i = 0; i < nf; i++) {
    if (faces[i].ground) isGround[i] = 1;
  }
  fillPlaneCache(faces, plane, cam);

  const data = buf.data;
  const width = buf.width;
  const height = buf.height;
  const hw = cam.width / 2;
  const hh = cam.height / 2;
  const focal = cam.focal;
  const cx = cam.pos[0];
  const cy = cam.pos[1];
  const cz = cam.pos[2];
  const fvx = cam.forward[0];
  const fvy = cam.forward[1];
  const fvz = cam.forward[2];
  const rx = cam.right[0];
  const ry = cam.right[1];
  const rz = cam.right[2];
  const ux = cam.up[0];
  const uy = cam.up[1];
  const uz = cam.up[2];
  const cr = colour[0];
  const cg = colour[1];
  const cb = colour[2];
  // 1.2 is a little more than the total swell amplitude, so a pixel more
  // than band + 1.2 from the water can never be in the band.
  const reach = band + 1.2;
  // The texture and the patches drift with the time; these are the
  // constant parts of each drift.
  const tu = 1.7 * t;
  const tw = -1.3 * t;
  const tu2 = -0.9 * t;
  const tw2 = 1.1 * t;
  const tu3 = 0.4 * t;
  const tw3 = -0.6 * t;
  const ptx = 0.3 * t;
  const ptz = -0.2 * t;

  for (let py = 0; py < height; py++) {
    const sy = py + 0.5;
    // Row-constant part of the ray direction, before right * s.
    const ax = fvx * focal + ux * (hh - sy);
    const ay = fvy * focal + uy * (hh - sy);
    const az = fvz * focal + uz * (hh - sy);
    const rowBase = py * width;
    for (let px = 0; px < width; px++) {
      const i = rowBase + px;
      const id = ids[i];
      if (id === 0 || isGround[id - 1] === 0) continue;
      const fi = id - 1;
      const sx = px + 0.5 - hw;
      const vx = ax + rx * sx;
      const vy = ay + ry * sx;
      const vz = az + rz * sx;
      // Intersect the view ray with the plane of the face: N . X = c.
      const denom = plane[fi * 5] * vx + plane[fi * 5 + 1] * vy + plane[fi * 5 + 2] * vz;
      if (denom === 0) continue;
      const tr = plane[fi * 5 + 4] / denom;
      const Px = cx + tr * vx;
      const Py = cy + tr * vy;
      const Pz = cz + tr * vz;

      // Cheap reject, before any wave work: outside band + 1.2 of the
      // water the foam cannot reach.
      const dy = Py - level;
      if (dy > reach || dy < -reach) continue;

      // The water surface here and the height of the rock above it.
      const h = level + waveHeight(Px, Pz, t);
      const d = Py - h;

      // Vertical shape: foam sits at and just above the water, and only a
      // little below it.
      const s = d >= 0 ? d / band : -d / (drop * band);
      const v = Math.exp(-s * s);

      // Three octaves of drifting value noise, so it is foam and not a
      // painted stripe.
      const u = Px * texScale;
      const w = Pz * texScale;
      const n1 = vnoise(u + tu, w + tw);
      const n2 = vnoise(u * 2.3 + tu2, w * 2.3 + tw2);
      const n3 = vnoise(u * 5.1 + tu3, w * 5.1 + tw3);
      const tex = 0.25 + 0.75 * (0.5 * n1 + 0.33 * n2 + 0.17 * n3);

      // Break the wall into drifting patches of foam and gaps of bare rock.
      const patch = smoothstep(0.35, 0.75, vnoise(Px * 0.12 + ptx, Pz * 0.12 + ptz));

      // Add the foam to the three channels; alpha is not touched.
      const a = strength * v * tex * (0.35 + 0.65 * patch);
      const i4 = i * 4;
      data[i4] += cr * a;
      data[i4 + 1] += cg * a;
      data[i4 + 2] += cb * a;
    }
  }
}