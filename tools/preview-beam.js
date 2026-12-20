#!/usr/bin/env node
// Renders the night scene with the turning beam and the lamp glow, to PNG
// files so the boss can look. Node only. The scene is exactly light-3 from
// tools/preview-light.js; only the beam and glow change between the five.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera, horizonY } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawSea } from '../src/sea.js';
import { makeShade } from '../src/lighting.js';
import { normalize } from '../src/vec3.js';
import { allModels, LAMP_POS } from '../src/models.js';
import { drawBeam, drawGlow, beamFacing } from '../src/beam.js';

// The night scene, exactly as light-3 in tools/preview-light.js.
const skyFrom = (horizon, top) => (e) => [
  horizon[0] + (top[0] - horizon[0]) * e,
  horizon[1] + (top[1] - horizon[1]) * e,
  horizon[2] + (top[2] - horizon[2]) * e,
];

const NIGHT_SEA = {
  sky: skyFrom([70, 80, 110], [8, 10, 24]),
  deep: [4, 8, 14],
  haze: [70, 80, 110],
  hazeDensity: 0.0025,
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 210, 150],
  sunStrength: 0,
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

mkdirSync('out', { recursive: true });

const faces = allModels();
const cam = createCamera({ pos: [-10, 8, -160], target: [30, 42, 0], fov: 40 });

// The beam turned 0, 72, 144, 216 and 288 degrees from the direction
// lamp-to-camera (horizontal), so beam-1 points straight at the camera.
const base = normalize([
  cam.pos[0] - LAMP_POS[0],
  0,
  cam.pos[2] - LAMP_POS[2],
]);

for (let n = 0; n < 5; n++) {
  const a = (n * 72 * Math.PI) / 180;
  const dir = [
    base[0] * Math.cos(a) - base[2] * Math.sin(a),
    0,
    base[0] * Math.sin(a) + base[2] * Math.cos(a),
  ];
  const buf = createBuffer(1280, 720);
  const started = performance.now();

  // Sky above the horizon: a vertical gradient from sky(1) at the top to
  // haze at the horizon.
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const top = NIGHT_SEA.sky(1);
  const d = buf.data;
  for (let py = 0; py < py0 && py < 720; py++) {
    const f = py0 <= 1 ? 1 : py / (py0 - 1);
    const r = top[0] + (NIGHT_SEA.haze[0] - top[0]) * f;
    const g = top[1] + (NIGHT_SEA.haze[1] - top[1]) * f;
    const b = top[2] + (NIGHT_SEA.haze[2] - top[2]) * f;
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  }

  drawSea(buf, cam, 20, NIGHT_SEA);
  drawFaces(buf, cam, faces, makeShade(NIGHT_SHADE));

  // The beam and the glow on top.
  drawBeam(buf, cam, { lamp: LAMP_POS, dir, strength: 1 });
  const facing = beamFacing(cam, LAMP_POS, dir);
  drawGlow(buf, cam, LAMP_POS, {
    strength: 0.9 + 3 * facing,
    radius: 3 + 40 * facing,
  });

  const elapsed = performance.now() - started;
  const file = path.join('out', `beam-${n + 1}.png`);
  writeFileSync(file, encodePNG(buf));
  console.log(`${file} rendered in ${elapsed.toFixed(1)} ms`);
}