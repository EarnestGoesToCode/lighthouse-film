// Soft shadows and light pools on the ground, done per pixel over the ids
// map that drawFaces writes. No Node imports; browser-safe. No Math.random.
//
// Speed: the plane of every face that is touched is computed once and cached
// in flat Float64Arrays indexed by face index; occluders and point lights are
// copied into flat typed arrays before the pixel loop; plain numbers inside
// the loops; nothing is allocated per pixel.

import { faceNormal, faceCentre } from './mesh.js';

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

// Changes only pixels whose face (faces[ids[i] - 1]) has ground: true.
// fx = { occluders, ao = 0.55, shadowDir = null, shadowStrength = 0,
// points = [] }: shadowDir is a normalized horizontal [x, z] pointing AWAY
// from the sun; points are { pos: [x, y, z], colour: [r, g, b], strength,
// radius }. Alpha is not changed.
export function drawGroundFx(buf, cam, faces, ids, fx) {
  const occluders = fx.occluders || [];
  const ao = fx.ao === undefined ? 0.55 : fx.ao;
  const shadowDir = fx.shadowDir || null;
  const shadowStrength = fx.shadowStrength || 0;
  const points = fx.points || [];

  const no = occluders.length;
  const np = points.length;

  // Occluders in flat arrays: x, z, radius.
  const ox = new Float64Array(no);
  const oz = new Float64Array(no);
  const orad = new Float64Array(no);
  for (let i = 0; i < no; i++) {
    ox[i] = occluders[i].pos[0];
    oz[i] = occluders[i].pos[1];
    orad[i] = occluders[i].radius;
  }

  // Point lights in flat arrays: x, y, z, r, g, b, strength, radius.
  const ppx = new Float64Array(np);
  const ppy = new Float64Array(np);
  const ppz = new Float64Array(np);
  const pcol = new Float64Array(np * 3);
  const pstrength = new Float64Array(np);
  const prad = new Float64Array(np);
  for (let i = 0; i < np; i++) {
    const p = points[i];
    ppx[i] = p.pos[0];
    ppy[i] = p.pos[1];
    ppz[i] = p.pos[2];
    pcol[i * 3] = p.colour[0];
    pcol[i * 3 + 1] = p.colour[1];
    pcol[i * 3 + 2] = p.colour[2];
    pstrength[i] = p.strength;
    prad[i] = p.radius;
  }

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
  const sdx = shadowDir ? shadowDir[0] : 0;
  const sdz = shadowDir ? shadowDir[1] : 0;
  const doShadow = shadowDir !== null && shadowStrength > 0;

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
      // Intersect the view ray with the plane of the face: N . X = c.
      const denom = plane[fi * 5] * vx + plane[fi * 5 + 1] * vy + plane[fi * 5 + 2] * vz;
      if (denom === 0) continue;
      const t = plane[fi * 5 + 4] / denom;
      const Px = cx + t * vx;
      const Py = cy + t * vy;
      const Pz = cz + t * vz;

      // 1. Contact shadow around each occluder.
      let light = 1;
      for (let o = 0; o < no; o++) {
        const dx = Px - ox[o];
        const dz = Pz - oz[o];
        let g = Math.sqrt(dx * dx + dz * dz) - orad[o];
        if (g < 0) g = 0;
        light *= 1 - ao * Math.exp(-(g * g) / 36);
      }

      // 2. Long shadow stretching away from the sun.
      if (doShadow) {
        for (let o = 0; o < no; o++) {
          const vx2 = Px - ox[o];
          const vz2 = Pz - oz[o];
          const along = vx2 * sdx + vz2 * sdz;
          if (along <= 0) continue;
          const acrossX = vx2 - along * sdx;
          const acrossZ = vz2 - along * sdz;
          const w = orad[o] + 0.12 * along;
          light *=
            1 -
            shadowStrength *
              Math.exp(-(acrossX * acrossX + acrossZ * acrossZ) / (w * w)) *
              Math.exp(-along / 60);
        }
      }

      // 3. Multiply the pixel colour by light; alpha is not touched.
      const i4 = i * 4;
      d[i4] = d[i4] * light;
      d[i4 + 1] = d[i4 + 1] * light;
      d[i4 + 2] = d[i4 + 2] * light;

      // 4. Light pools from point lights.
      if (np > 0) {
        const fc = faces[fi].colour;
        const nx = plane[fi * 5];
        const ny = plane[fi * 5 + 1];
        const nz = plane[fi * 5 + 2];
        for (let q = 0; q < np; q++) {
          const lx = ppx[q] - Px;
          const ly = ppy[q] - Py;
          const lz = ppz[q] - Pz;
          const dist = Math.sqrt(lx * lx + ly * ly + lz * lz);
          if (dist === 0) continue;
          const facing = (lx * nx + ly * ny + lz * nz) / dist;
          if (facing <= 0) continue;
          const q2 = dist / prad[q];
          const a = (pstrength[q] * facing) / (1 + q2 * q2);
          d[i4] += (fc[0] * pcol[q * 3]) / 255 * a;
          d[i4 + 1] += (fc[1] * pcol[q * 3 + 1]) / 255 * a;
          d[i4 + 2] += (fc[2] * pcol[q * 3 + 2]) / 255 * a;
        }
      }
    }
  }
}

// Fills `out` (a Float32Array of cam.width * cam.height, the same size as
// ids) with, per pixel, the distance along the unit view ray through the
// pixel centre to the plane of the face seen there (ANY face), or Infinity
// where ids is 0. A ray nearly parallel to the plane (|dot(N, D)| < 1e-6) or
// a negative distance falls back to the distance to the face centre.
// Returns out.
export function sceneDepth(cam, faces, ids, out) {
  const nf = faces.length;
  const plane = new Float64Array(nf * 5);
  const centreDist = new Float64Array(nf);
  fillPlaneCache(faces, plane, cam, false, centreDist);

  const width = cam.width;
  const height = cam.height;
  const hw = width / 2;
  const hh = height / 2;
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

  for (let py = 0; py < height; py++) {
    const sy = py + 0.5;
    const ax = fvx * focal + ux * (hh - sy);
    const ay = fvy * focal + uy * (hh - sy);
    const az = fvz * focal + uz * (hh - sy);
    const rowBase = py * width;
    for (let px = 0; px < width; px++) {
      const i = rowBase + px;
      const id = ids[i];
      if (id === 0) {
        out[i] = Infinity;
        continue;
      }
      const fi = id - 1;
      const s = px + 0.5 - hw;
      const vx = ax + rx * s;
      const vy = ay + ry * s;
      const vz = az + rz * s;
      const inv = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz);
      const denom =
        plane[fi * 5] * vx * inv + plane[fi * 5 + 1] * vy * inv + plane[fi * 5 + 2] * vz * inv;
      if (denom < 1e-6 && denom > -1e-6) {
        out[i] = centreDist[fi];
        continue;
      }
      const t = plane[fi * 5 + 4] / denom;
      if (t < 0) {
        out[i] = centreDist[fi];
        continue;
      }
      out[i] = t;
    }
  }
  return out;
}