#!/usr/bin/env node
// Renders the ground shadow and light pool passes over the preview scenes,
// to PNG files so the boss can look. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer, clear } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera, horizonY } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawSea } from '../src/sea.js';
import { makeShade } from '../src/lighting.js';
import { drawGroundFx } from '../src/groundfx.js';
import { normalize } from '../src/vec3.js';
import { allModels, occluders, windowCentres, LAMP_POS } from '../src/models.js';

// Sky from the horizon colour to the top colour, linear in elevation.
const skyFrom = (horizon, top) => (e) => [
  horizon[0] + (top[0] - horizon[0]) * e,
  horizon[1] + (top[1] - horizon[1]) * e,
  horizon[2] + (top[2] - horizon[2]) * e,
];

// The sea environments from tools/preview-light.js.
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

// light-3, but with ALL house lights on.
const NIGHT_SHADE = {
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 150, 90],
  sunStrength: 0,
  skyTop: [40, 48, 72],
  seaBounce: [10, 12, 18],
  haze: [70, 80, 110],
  hazeDensity: 0.0012,
  lights: { lamp: 1, house0: 1, house1: 1, house2: 1 },
  points: [{ pos: LAMP_POS, colour: [255, 220, 150], strength: 1.2, radius: 12 }],
};

// The raised camera from the ticket, so the ground is well seen.
const CAM = { pos: [-60, 55, -150], target: [40, 28, -5] };

// shadowDir: normalized [0.35, -1], pointing away from the sun. Normalized
// in 2D (vec3.normalize is for 3D vectors).
const shadowDir = (() => {
  const l = Math.hypot(0.35, -1);
  return [0.35 / l, -1 / l];
})();

// One warm pool per lit window: the window centre moved 2.5 m along its
// normal and 0.5 m down.
const windowPoints = windowCentres().map((w) => ({
  pos: [w.pos[0] + 2.5 * w.normal[0], w.pos[1] + 2.5 * w.normal[1] - 0.5, w.pos[2] + 2.5 * w.normal[2]],
  colour: [255, 180, 100],
  strength: 0.9,
  radius: 5,
}));

const CASES = [
  { file: 'ground-1.png', t: 0, sea: SUNSET_SEA, shadeEnv: SUNSET_SHADE, fx: null },
  {
    file: 'ground-2.png',
    t: 0,
    sea: SUNSET_SEA,
    shadeEnv: SUNSET_SHADE,
    fx: { occluders: occluders(), shadowDir, shadowStrength: 0.5 },
  },
  {
    file: 'ground-3.png',
    t: 20,
    sea: NIGHT_SEA,
    shadeEnv: NIGHT_SHADE,
    fx: { occluders: occluders(), shadowStrength: 0, points: windowPoints },
  },
];

mkdirSync('out', { recursive: true });

const faces = allModels();

for (const c of CASES) {
  const buf = createBuffer(1280, 720);
  const cam = createCamera({ ...CAM, fov: 40 });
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
  const ids = new Uint16Array(1280 * 720);
  drawFaces(buf, cam, faces, makeShade(c.shadeEnv), ids);
  const rendered = performance.now() - started;

  let ground = 0;
  if (c.fx) {
    const groundStarted = performance.now();
    drawGroundFx(buf, cam, faces, ids, c.fx);
    ground = performance.now() - groundStarted;
  }

  const file = path.join('out', c.file);
  writeFileSync(file, encodePNG(buf));
  console.log(
    `${file} rendered in ${rendered.toFixed(1)} ms` +
      (c.fx ? `, ground pass in ${ground.toFixed(1)} ms` : ''),
  );
}