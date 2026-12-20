#!/usr/bin/env node
// Renders the night sea with the beam's pool of light on the water
// (drawSeaGlint) on top, to PNG files so the boss can look. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera, horizonY } from '../src/camera.js';
import { drawSea } from '../src/sea.js';
import { drawSeaGlint } from '../src/seaglint.js';
import { normalize } from '../src/vec3.js';
import { LAMP_POS } from '../src/models.js';

// The night-ish env from tools/preview-sea.js.
const skyFrom = (horizon, top) => (e) => [
  horizon[0] + (top[0] - horizon[0]) * e,
  horizon[1] + (top[1] - horizon[1]) * e,
  horizon[2] + (top[2] - horizon[2]) * e,
];

const NIGHT = {
  sky: skyFrom([70, 80, 110], [8, 10, 24]),
  deep: [4, 8, 14],
  haze: [70, 80, 110],
  hazeDensity: 0.0025,
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 210, 150],
  sunStrength: 0,
};

// The camera on the water looking at the lighthouse.
const cam = createCamera({ pos: [0, 6, -260], target: [30, 20, 0], fov: 45 });

// 150 m to the left of the camera (cam.right is horizontal: up is +y).
const left = [-cam.right[0], 0, -cam.right[2]];
const leftPoint = [cam.pos[0] + 150 * left[0], 0, cam.pos[2] + 150 * left[2]];

const CASES = [
  // The beam points out to the open sea, left of the camera: a lit patch.
  {
    file: 'seaglint-1.png',
    dir: normalize([leftPoint[0] - LAMP_POS[0], 0, leftPoint[2] - LAMP_POS[2]]),
  },
  // The beam points from the lamp at the camera: a glitter path towards us.
  {
    file: 'seaglint-2.png',
    dir: normalize([cam.pos[0] - LAMP_POS[0], 0, cam.pos[2] - LAMP_POS[2]]),
  },
];

mkdirSync('out', { recursive: true });

for (const c of CASES) {
  const buf = createBuffer(1280, 720);
  const started = performance.now();

  // Sky above the horizon: a vertical gradient from sky(1) at the top to
  // haze at the horizon (as in tools/preview-sea.js).
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const top = NIGHT.sky(1);
  const d = buf.data;
  for (let py = 0; py < py0 && py < 720; py++) {
    const f = py0 <= 1 ? 1 : py / (py0 - 1);
    const r = top[0] + (NIGHT.haze[0] - top[0]) * f;
    const g = top[1] + (NIGHT.haze[1] - top[1]) * f;
    const b = top[2] + (NIGHT.haze[2] - top[2]) * f;
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  }

  drawSea(buf, cam, 0, NIGHT);

  const glintStarted = performance.now();
  drawSeaGlint(buf, cam, 0, {
    lamp: LAMP_POS,
    dir: c.dir,
    strength: 1,
  });
  const glintMs = performance.now() - glintStarted;

  const elapsed = performance.now() - started;
  const file = path.join('out', c.file);
  writeFileSync(file, encodePNG(buf));
  console.log(
    `${file} rendered in ${elapsed.toFixed(1)} ms (glint pass ${glintMs.toFixed(1)} ms)`,
  );
}