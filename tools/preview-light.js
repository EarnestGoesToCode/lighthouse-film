#!/usr/bin/env node
// Renders the lit models over the sea, to PNG files so the boss can look.
// Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer, clear } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera, horizonY } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawSea } from '../src/sea.js';
import { makeShade } from '../src/lighting.js';
import { normalize } from '../src/vec3.js';
import { allModels, LAMP_POS } from '../src/models.js';

// Sky from the horizon colour to the top colour, linear in elevation.
const skyFrom = (horizon, top) => (e) => [
  horizon[0] + (top[0] - horizon[0]) * e,
  horizon[1] + (top[1] - horizon[1]) * e,
  horizon[2] + (top[2] - horizon[2]) * e,
];

// The sea environments from tools/preview-sea.js.
const SUNSET_SEA = {
  sky: skyFrom([255, 170, 110], [60, 70, 130]),
  deep: [14, 30, 44],
  haze: [255, 170, 110],
  hazeDensity: 0.0025,
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 210, 150],
  sunStrength: 1,
};

const NIGHT_SEA = {
  sky: skyFrom([70, 80, 110], [8, 10, 24]),
  deep: [4, 8, 14],
  haze: [70, 80, 110],
  hazeDensity: 0.0025,
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 210, 150],
  sunStrength: 0,
};

const SUNSET_SHADE = {
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 150, 90],
  sunStrength: 0.9,
  skyTop: [120, 115, 150],
  seaBounce: [50, 45, 50],
  haze: [255, 170, 110],
  hazeDensity: 0.0012,
  lights: { lamp: 0, house0: 0, house1: 0, house2: 0 },
  points: [],
};

const NIGHT_SHADE = {
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 150, 90],
  sunStrength: 0,
  skyTop: [40, 48, 72],
  seaBounce: [10, 12, 18],
  haze: [70, 80, 110],
  hazeDensity: 0.0012,
  lights: { lamp: 1, house0: 1, house1: 0, house2: 1 },
  points: [{ pos: LAMP_POS, colour: [255, 220, 150], strength: 1.2, radius: 12 }],
};

const CASES = [
  { file: 'light-1.png', t: 0, cam: { pos: [0, 6, -600], target: [30, 40, 0] }, sea: SUNSET_SEA, shadeEnv: SUNSET_SHADE },
  { file: 'light-2.png', t: 2, cam: { pos: [-20, 9, -220], target: [30, 40, 0] }, sea: SUNSET_SEA, shadeEnv: SUNSET_SHADE },
  { file: 'light-3.png', t: 20, cam: { pos: [-10, 8, -160], target: [30, 42, 0] }, sea: NIGHT_SEA, shadeEnv: NIGHT_SHADE },
];

mkdirSync('out', { recursive: true });

const faces = allModels();

for (const c of CASES) {
  const buf = createBuffer(1280, 720);
  const cam = createCamera({ ...c.cam, fov: 40 });
  const started = performance.now();

  // Sky above the horizon: a vertical gradient from sky(1) at the top to
  // haze at the horizon.
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const top = c.sea.sky(1);
  const d = buf.data;
  for (let py = 0; py < py0 && py < 720; py++) {
    const f = py0 <= 1 ? 1 : py / (py0 - 1);
    const r = top[0] + (c.sea.haze[0] - top[0]) * f;
    const g = top[1] + (c.sea.haze[1] - top[1]) * f;
    const b = top[2] + (c.sea.haze[2] - top[2]) * f;
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  }

  drawSea(buf, cam, c.t, c.sea);
  drawFaces(buf, cam, faces, makeShade(c.shadeEnv));

  const elapsed = performance.now() - started;
  const file = path.join('out', c.file);
  writeFileSync(file, encodePNG(buf));
  console.log(`${file} rendered in ${elapsed.toFixed(1)} ms`);
}