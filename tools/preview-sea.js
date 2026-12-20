#!/usr/bin/env node
// Renders the sea with the T-004 models on top, to PNG files so the boss
// can look. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer, clear } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera, horizonY } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawSea } from '../src/sea.js';
import { normalize, dot } from '../src/vec3.js';
import { allModels } from '../src/models.js';

// The throwaway shade from tools/preview.js.
const L = normalize([-0.5, 0.6, -0.6]);
const shade = (face, normal) => {
  const k = 0.5 + 0.5 * Math.max(0, dot(normal, L));
  return face.colour.map((c) => c * k);
};

// Sky from the horizon colour to the top colour, linear in elevation.
const skyFrom = (horizon, top) => (e) => [
  horizon[0] + (top[0] - horizon[0]) * e,
  horizon[1] + (top[1] - horizon[1]) * e,
  horizon[2] + (top[2] - horizon[2]) * e,
];

const SUNSET = {
  sky: skyFrom([255, 170, 110], [60, 70, 130]),
  deep: [14, 30, 44],
  haze: [255, 170, 110],
  hazeDensity: 0.0025,
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 210, 150],
  sunStrength: 1,
};

const NIGHT = {
  sky: skyFrom([70, 80, 110], [8, 10, 24]),
  deep: [4, 8, 14],
  haze: [70, 80, 110],
  hazeDensity: 0.0025,
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 210, 150],
  sunStrength: 0,
};

const CASES = [
  { file: 'sea-1.png', cam: { pos: [0, 6, -600], target: [30, 40, 0] }, t: 0, env: SUNSET },
  { file: 'sea-2.png', cam: { pos: [-20, 9, -220], target: [30, 40, 0] }, t: 2, env: SUNSET },
  { file: 'sea-3.png', cam: { pos: [0, 6, -600], target: [30, 40, 0] }, t: 20, env: NIGHT },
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
  const top = c.env.sky(1);
  const d = buf.data;
  for (let py = 0; py < py0 && py < 720; py++) {
    const f = py0 <= 1 ? 1 : py / (py0 - 1);
    const r = top[0] + (c.env.haze[0] - top[0]) * f;
    const g = top[1] + (c.env.haze[1] - top[1]) * f;
    const b = top[2] + (c.env.haze[2] - top[2]) * f;
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  }

  drawSea(buf, cam, c.t, c.env);
  drawFaces(buf, cam, faces, shade);

  const elapsed = performance.now() - started;
  const file = path.join('out', c.file);
  writeFileSync(file, encodePNG(buf));
  console.log(`${file} rendered in ${elapsed.toFixed(1)} ms`);
}