#!/usr/bin/env node
// Renders the surf band at the waterline over the preview scene, to PNG
// files so the boss can look. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera, horizonY } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawSea } from '../src/sea.js';
import { makeShade } from '../src/lighting.js';
import { drawSurf } from '../src/surf.js';
import { normalize } from '../src/vec3.js';
import { allModels } from '../src/models.js';

// Sky from the horizon colour to the top colour, linear in elevation.
const skyFrom = (horizon, top) => (e) => [
  horizon[0] + (top[0] - horizon[0]) * e,
  horizon[1] + (top[1] - horizon[1]) * e,
  horizon[2] + (top[2] - horizon[2]) * e,
];

// The sunset sea from tools/preview-ground.js.
const SUNSET_SEA = {
  sky: skyFrom([255, 170, 110], [60, 70, 130]),
  deep: [14, 30, 44],
  haze: [255, 170, 110],
  hazeDensity: 0.0025,
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 210, 150],
  sunStrength: 1,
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

// Low and close to the water, so the waterline fills the frame.
const CAM = { pos: [-30, 9, -120], target: [20, 4, -10] };

// surf-1 shares surf-2's time, so the two differ only by the surf pass.
const CASES = [
  { file: 'surf-1.png', t: 3, surf: null },
  { file: 'surf-2.png', t: 3, surf: { t: 3 } },
  { file: 'surf-3.png', t: 3.6, surf: { t: 3.6 } },
];

mkdirSync('out', { recursive: true });

const faces = allModels();

for (const c of CASES) {
  const buf = createBuffer(1280, 720);
  const cam = createCamera({ ...CAM, fov: 45 });
  const started = performance.now();

  // Sky above the horizon: a vertical gradient from sky(1) at the top to
  // haze at the horizon.
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const top = SUNSET_SEA.sky(1);
  const d = buf.data;
  for (let py = 0; py < py0 && py < 720; py++) {
    const f = py0 <= 1 ? 1 : py / (py0 - 1);
    const r = top[0] + (SUNSET_SEA.haze[0] - top[0]) * f;
    const g = top[1] + (SUNSET_SEA.haze[1] - top[1]) * f;
    const b = top[2] + (SUNSET_SEA.haze[2] - top[2]) * f;
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  }

  drawSea(buf, cam, c.t, SUNSET_SEA);
  const ids = new Uint16Array(1280 * 720);
  drawFaces(buf, cam, faces, makeShade(SUNSET_SHADE), ids);
  const rendered = performance.now() - started;

  let surf = 0;
  if (c.surf) {
    const surfStarted = performance.now();
    drawSurf(buf, cam, faces, ids, c.surf);
    surf = performance.now() - surfStarted;
  }

  const file = path.join('out', c.file);
  writeFileSync(file, encodePNG(buf));
  console.log(
    `${file} rendered in ${rendered.toFixed(1)} ms` +
      (c.surf ? `, surf pass in ${surf.toFixed(1)} ms` : ''),
  );
}