// Rock detail on the headland: per-pixel mottling and horizontal strata on
// the steep faces, so the cliff reads as rock and not as a flat brown wall
// of large triangles. Changes only pixels whose face (faces[ids[i] - 1])
// has ground: true, exactly like drawGroundFx. The flat grass on top is
// untouched: its steepness is 0, so the pixel is skipped before any noise
// work and pays almost nothing. The detail fades with distance too: the
// whole effect is multiplied by exp(-dist / detailFar) and far pixels are
// skipped, so the strata cannot line up into hard stripes across the frame.
// No Node imports; browser-safe. No Math.random.
//
// Speed: as in src/groundfx.js — the plane of every ground face is computed
// once and cached in a flat Float64Array indexed by face index; plain numbers
// inside the loops; nothing is allocated per pixel.

import { faceNormal, faceCentre } from './mesh.js';
import { vnoise } from './surf.js';
import { smoothstep } from './mathutil.js';

// Plane cache for one face: normal (nx, ny, nz) and offset c with N . X = c,
// plus the numerator c - N . cam.pos precomputed (plane[5 * fi + 4]) so the
// pixel loop does one dot product less. When `centreDist` is given, it also
// receives the distance from the camera to the face centre, for the rays
// that are nearly parallel to the plane.
function fillPlaneCache(faces, cache, cam, onlyGround, centreDist = null) {
  const nf = faces.length;
  const have = new Uint8Array(nf);
  for (let i = 0; i < nf; i++) {
    if (onlyGround && !faces[i].ground) continue;
    const n = faceNormal(faces[i]);
    const c = faceCentre(faces[i]);
    const off = n[0] * c[0] + n[1] * c[1] + n[2] * c[2];
    cache[i * 5] = n[0];
    cache[i * 5 + 1] = n[1];
    cache[i * 5 + 2] = n[2];
    cache[i * 5 + 3] = off;
    cache[i * 5 + 4] = off - (n[0] * cam.pos[0] + n[1] * cam.pos[1] + n[2] * cam.pos[2]);
    have[i] = 1;
    if (centreDist !== null) {
      const dx = c[0] - cam.pos[0];
      const dy = c[1] - cam.pos[1];
      const dz = c[2] - cam.pos[2];
      centreDist[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
  }
  return have;
}

// Mottles the rock and lays horizontal strata over it. Changes only pixels
// whose face is ground: true. opts = { strength = 0.55, scale = 0.35,
// steep = 0.5, strataScale = 0.9, mottle = 0.8, detailFar = 220 }: strength
// is the overall amount, scale the size of the mottling in 1/m, steep the
// steepness (from the face normal, 0 flat to 1 vertical) where the rock
// starts to show, strataScale the frequency of the horizontal bands in 1/m,
// mottle the mix between mottling (1) and strata (0), detailFar the distance
// in metres over which the detail fades. The whole effect is multiplied by
// det = exp(-dist / detailFar), dist being the camera-to-point distance, and
// a pixel is skipped when det < 0.01, so far rock costs almost nothing and
// is left alone. Does nothing when strength <= 0. Alpha is not changed.
export function drawRockFx(buf, cam, faces, ids, opts = {}) {
  const {
    strength = 0.55,
    scale = 0.35,
    steep = 0.5,
    strataScale = 0.9,
    mottle = 0.8,
    detailFar = 220,
  } = opts;
  if (strength <= 0) return;

  // Which faces are ground, and the plane of each ground face, once.
  const nf = faces.length;
  const isGround = new Uint8Array(nf);
  const plane = new Float64Array(nf * 5);
  for (let i = 0; i < nf; i++) {
    if (faces[i].ground) isGround[i] = 1;
  }
  fillPlaneCache(faces, plane, cam, true);

  const d = buf.data;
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
  // The smoothstep band around the steep threshold, and the strata mix.
  const e0 = steep - 0.15;
  const e1 = steep + 0.15;
  const strataMix = 1 - mottle;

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
      const s = px + 0.5 - hw;
      const vx = ax + rx * s;
      const vy = ay + ry * s;
      const vz = az + rz * s;
      // 1. Intersect the view ray with the plane of the face: N . X = c.
      const denom = plane[fi * 5] * vx + plane[fi * 5 + 1] * vy + plane[fi * 5 + 2] * vz;
      if (denom === 0) continue;
      const t = plane[fi * 5 + 4] / denom;
      const Px = cx + t * vx;
      const Py = cy + t * vy;
      const Pz = cz + t * vz;

      // 2. The detail fades with distance: far rock keeps none of it, so
      // the bands cannot line up across the whole headland from there.
      const dist = Math.hypot(Px - cx, Py - cy, Pz - cz);
      const det = Math.exp(-dist / detailFar);
      if (det < 0.01) continue;

      // 3. Steepness from the face normal: 0 on flat ground, 1 on a
      // vertical wall. The grass on top fails this and is skipped.
      const steepness = 1 - Math.abs(plane[fi * 5 + 1]);
      const rock = smoothstep(e0, e1, steepness) * det;
      if (rock <= 0) continue;

      // 4. Mottling in three octaves. The cliff varies with height as much
      // as it does along its length, so the noise takes a horizontal
      // coordinate q and a vertical one r.
      const q = (Px + Pz) * scale;
      const r = Py * scale;
      const n =
        0.5 * vnoise(q, r) +
        0.3 * vnoise(q * 2.7, r * 2.7) +
        0.2 * vnoise(q * 6.1, r * 6.1);

      // 5. Horizontal strata, warped by the mottling so the bands bend and
      // break instead of running straight across every face.
      const strata = 0.5 + 0.5 * Math.sin(Py * strataScale + 6 * n);

      // 6. The shade, centred on 1: detail without a tint. rock already
      // carries det, so the fade multiplies the whole effect.
      const shade = 1 + rock * strength * (mottle * (n - 0.5) + strataMix * (strata - 0.5));

      // 7. Multiply the three channels; alpha is not touched.
      const i4 = i * 4;
      d[i4] = d[i4] * shade;
      d[i4 + 1] = d[i4 + 1] * shade;
      d[i4 + 2] = d[i4 + 2] * shade;
    }
  }
}