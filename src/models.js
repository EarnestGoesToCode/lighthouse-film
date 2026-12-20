// The models: a rocky headland, a lighthouse on it and three houses.
// Everything is deterministic (no Math.random) so repeats are identical.
// No Node imports; browser-safe.

import { smoothstep, clamp } from './mathutil.js';
import { faceNormal, faceCentre, box, frustum, gableRoof } from './mesh.js';

// --- deterministic integer hash and smooth value noise (this file only) ---

function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const n00 = hash2(ix, iz);
  const n10 = hash2(ix + 1, iz);
  const n01 = hash2(ix, iz + 1);
  const n11 = hash2(ix + 1, iz + 1);
  const a = n00 + (n10 - n00) * sx;
  const b = n01 + (n11 - n01) * sx;
  return a + (b - a) * sz;
}

// --- ground ---

// Ground height in metres at [x, z]; 0 where there is sea.
// A promontory: sea to the left and in front (towards -z), land running
// off to the right. The inputs are warped first so the coastline wanders
// with coves and buttresses; the cliffs rise within about 12 m, the top is
// fairly flat with gentle and finer bumps, rising slowly to about 35 m at
// x = 500.
export function heightAt(x, z) {
  const zz = z + 24 * (valueNoise(x / 45, 3.7) - 0.5);
  const xx = x + 24 * (valueNoise(9.1, z / 45) - 0.5);
  const land = smoothstep(-108, -94, xx);
  const front = smoothstep(-66, -54, zz);
  const back = 1 - smoothstep(110, 155, z);
  const mask = land * front * back;
  if (mask <= 0) return 0;
  let h = 24 * Math.pow(mask, 0.6);
  h += (valueNoise(x / 90, z / 90) - 0.5) * 4 * mask;
  h += (valueNoise(x / 25, z / 25) - 0.5) * 3 * mask;
  h += 11 * smoothstep(0, 500, x) * mask;
  // Inland rise: the ground climbs about 15 cm per metre going inland from
  // the cliff edge (zz is the warped z used for the front mask), up to +18 m.
  h += 0.15 * clamp(zz + 45, 0, 120) * mask;
  return h;
}

// --- headland ---

const GRASS = [92, 128, 64];
const ROCK = [112, 98, 82];

// A triangle grid over x -120..520 and z -80..160 in 10 m cells, two
// triangles per cell, heights from heightAt. Triangles that are all sea
// are dropped. Grass green only where the triangle is nearly flat
// (normal[1] > 0.85) AND its mean height is above 8 m; grey-brown rock
// elsewhere, wet rock (the rock colour times 0.7) below 3 m; each with
// ONE brightness factor per triangle (a different hash for the two
// triangles of a cell) so facets read separately without patchwork.
export function headland() {
  const faces = [];
  const x0 = -120;
  const z0 = -80;
  const cell = 10;
  const nx = (520 - x0) / cell; // 64
  const nz = (160 - z0) / cell; // 24

  const H = [];
  for (let i = 0; i <= nx; i++) {
    const row = [];
    for (let j = 0; j <= nz; j++) {
      row.push(heightAt(x0 + i * cell, z0 + j * cell));
    }
    H.push(row);
  }

  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const xa = x0 + i * cell;
      const xb = xa + cell;
      const za = z0 + j * cell;
      const zb = za + cell;
      const h00 = H[i][j];
      const h10 = H[i + 1][j];
      const h01 = H[i][j + 1];
      const h11 = H[i + 1][j + 1];
      const tris = [
        [[xa, h00, za], [xa, h01, zb], [xb, h11, zb]],
        [[xa, h00, za], [xb, h11, zb], [xb, h10, za]],
      ];
      for (let t = 0; t < 2; t++) {
        const tri = tris[t];
        if (tri[0][1] === 0 && tri[1][1] === 0 && tri[2][1] === 0) continue;
        const mean = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        const n = faceNormal({ pts: tri, colour: GRASS });
        // Grass only on high, nearly flat ground; everything else is rock,
        // and below 3 m the rock is wet rock (the rock colour times 0.7).
        let base = n[1] > 0.85 && mean > 8 ? GRASS : ROCK;
        if (mean < 3) base = [ROCK[0] * 0.7, ROCK[1] * 0.7, ROCK[2] * 0.7];
        const k = 0.92 + 0.16 * hash2(i * 2 + t, j);
        faces.push({
          pts: tri,
          colour: [base[0] * k, base[1] * k, base[2] * k],
          ground: true,
        });
      }
    }
  }
  return faces;
}

// --- lighthouse ---

export const LIGHTHOUSE_POS = [30, heightAt(30, 0), 0];

const TOWER_H = 26;
const DECK_H = 0.8;
const LANTERN_H = 3.5;
const ROOF_H = 2.6;
const SIDES = 16;

// Centre of the lantern room; the beam ticket uses it.
export const LAMP_POS = [
  LIGHTHOUSE_POS[0],
  LIGHTHOUSE_POS[1] + TOWER_H + DECK_H + LANTERN_H / 2,
  LIGHTHOUSE_POS[2],
];

// All built from frusta with 16 sides: a white tower 26 m tall tapering
// from radius 4.5 to 3.2 with two red bands, a dark gallery deck, a pale
// yellow lantern room and a dark red cone roof.
export function lighthouse() {
  const [cx, base, cz] = LIGHTHOUSE_POS;
  const centre = [cx, cz];
  const WHITE = [235, 233, 226];
  const RED = [188, 42, 38];
  const DARK = [45, 45, 50];
  const PALE = [245, 235, 170];
  const ROOF = [120, 30, 30];
  const faces = [];

  // The tower tapers linearly from 4.5 at the base to 3.2 at the top.
  // Its first band starts 1 m below LIGHTHOUSE_POS so no gap shows on
  // bumpy ground; everything above stays where the spec puts it.
  const radiusAt = (y) => 4.5 + ((3.2 - 4.5) * y) / TOWER_H;
  const bands = [
    [-1, 9, WHITE],
    [9, 12, RED],
    [12, 18, WHITE],
    [18, 21, RED],
    [21, TOWER_H, WHITE],
  ];
  for (const [y0, y1, colour] of bands) {
    faces.push(
      ...frustum(centre, base + y0, base + y1, radiusAt(y0), radiusAt(y1), SIDES, colour, false),
    );
  }
  // Gallery deck: a short, slightly wider cylinder with caps.
  faces.push(
    ...frustum(centre, base + TOWER_H, base + TOWER_H + DECK_H, 4.6, 4.6, SIDES, DARK, true),
  );
  // Lantern room: tagged so the lighting ticket can make it glow.
  const lantern = frustum(
    centre,
    base + TOWER_H + DECK_H,
    base + TOWER_H + DECK_H + LANTERN_H,
    2.4,
    2.4,
    SIDES,
    PALE,
    false,
  );
  for (const f of lantern) {
    f.light = 'lamp';
    f.glowColour = [255, 236, 170];
  }
  faces.push(...lantern);
  // Cone roof: radius 2.9 down to a point.
  faces.push(
    ...frustum(
      centre,
      base + TOWER_H + DECK_H + LANTERN_H,
      base + TOWER_H + DECK_H + LANTERN_H + ROOF_H,
      2.9,
      0,
      SIDES,
      ROOF,
      true,
    ),
  );
  return faces;
}

// --- houses ---

export const HOUSE_SITES = [
  [-28, -22],
  [86, -20],
  [124, -4],
];

// Three small houses around the lighthouse (one to the left, two to the
// right), near the cliff edge on ground that rises gently inland, so their
// lit windows are seen from the water. Each box about 10 x 6 x 7 m with a
// gable roof. The box bottom is 1 m below the LOWEST footprint corner and
// the floor level (where the 7 m walls and the windows are measured from)
// is the HIGHEST corner, so no gap shows on the downhill side and the
// windows stay above ground; roof and windows move with the floor level.
// Walls off-white, roofs dark slate.
export function houses() {
  const WALL = [226, 221, 206];
  const SLATE = [68, 74, 84];
  const GLASS = [30, 34, 44];
  const GLOW = [255, 190, 100];
  const faces = [];
  for (let hi = 0; hi < HOUSE_SITES.length; hi++) {
    const [x, z] = HOUSE_SITES[hi];
    // Ground under the four footprint corners.
    const hs = [
      heightAt(x - 5, z - 3.5),
      heightAt(x + 5, z - 3.5),
      heightAt(x - 5, z + 3.5),
      heightAt(x + 5, z + 3.5),
    ];
    const lo = Math.min(...hs);
    const floor = Math.max(...hs);
    const min = [x - 5, lo - 1, z - 3.5];
    const max = [x + 5, floor + 7, z + 3.5];
    faces.push(...box(min, max, WALL));
    faces.push(...gableRoof(min, max, 2.5, SLATE));
    // Windows: two on the front wall (-z, towards the camera) and one on
    // the left wall (-x), 0.05 m proud of the wall so they sort in front
    // of it, normals pointing outward. Measured from the floor level.
    // sortBias keeps them painted after their own wall.
    const tag = `house${hi}`;
    const zw = z - 3.5 - 0.05;
    const wy0 = floor + 2.3;
    const wy1 = wy0 + 1.4;
    for (const wx of [x - 2.5, x + 2.5]) {
      faces.push({
        pts: [
          [wx + 0.6, wy0, zw],
          [wx - 0.6, wy0, zw],
          [wx - 0.6, wy1, zw],
          [wx + 0.6, wy1, zw],
        ],
        colour: GLASS,
        light: tag,
        glowColour: GLOW,
        sortBias: 6,
      });
    }
    const xw = x - 5 - 0.05;
    faces.push({
      pts: [
        [xw, wy0, z + 0.6],
        [xw, wy1, z + 0.6],
        [xw, wy1, z - 0.6],
        [xw, wy0, z - 0.6],
      ],
      colour: GLASS,
      light: tag,
      glowColour: GLOW,
      sortBias: 6,
    });
  }
  return faces;
}

// Centre and outward normal of every lit window face, one entry per window
// (9 entries), for tests and later tickets.
export function windowCentres() {
  return houses()
    .filter((f) => f.light !== undefined)
    .map((f) => ({ light: f.light, pos: faceCentre(f), normal: faceNormal(f) }));
}

// The soft shadow casters on the ground: the lighthouse and each house.
// pos is the horizontal centre [x, z]; radius in metres.
export function occluders() {
  return [
    { pos: [LIGHTHOUSE_POS[0], LIGHTHOUSE_POS[2]], radius: 4.5 },
    ...HOUSE_SITES.map(([x, z]) => ({ pos: [x, z], radius: 6 })),
  ];
}

// Everything, in draw order: headland, lighthouse, houses.
export function allModels() {
  return [...headland(), ...lighthouse(), ...houses()];
}