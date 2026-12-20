#!/usr/bin/env node
// The light-3 night scene from tools/preview-light.js, drawn the plain way,
// then drawn with post effects, then a 4x crop comparison of the lighthouse
// top so the boss can judge the antialiased edges. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera, horizonY, project } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawSea } from '../src/sea.js';
import { makeShade } from '../src/lighting.js';
import { normalize } from '../src/vec3.js';
import { allModels, LAMP_POS } from '../src/models.js';
import { clearLayer, compositeLayer, bloom, vignette } from '../src/post.js';

// Sky from the horizon colour to the top colour, linear in elevation.
const skyFrom = (horizon, top) => (e) => [
  horizon[0] + (top[0] - horizon[0]) * e,
  horizon[1] + (top[1] - horizon[1]) * e,
  horizon[2] + (top[2] - horizon[2]) * e,
];

// The NIGHT_SEA / NIGHT_SHADE environments of tools/preview-light.js.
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

const CAM = { pos: [-10, 8, -160], target: [30, 42, 0] };

mkdirSync('out', { recursive: true });

const faces = allModels();
const cam = createCamera({ ...CAM, fov: 40 });

// Sky gradient above the horizon, then the sea: identical in both frames.
function drawSkyAndSea(buf, camera) {
  const d = buf.data;
  const horizon = Math.ceil(horizonY(camera));
  const top = NIGHT_SEA.sky(1);
  for (let py = 0; py < horizon && py < buf.height; py++) {
    const f = horizon <= 1 ? 1 : py / (horizon - 1);
    const r = top[0] + (NIGHT_SEA.haze[0] - top[0]) * f;
    const g = top[1] + (NIGHT_SEA.haze[1] - top[1]) * f;
    const b = top[2] + (NIGHT_SEA.haze[2] - top[2]) * f;
    for (let px = 0; px < buf.width; px++) {
      const i = (py * buf.width + px) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  }
  drawSea(buf, camera, 20, NIGHT_SEA);
}

// --- post-1: the plain way, models straight into the 1280x720 buffer ---

const buf1 = createBuffer(1280, 720);
let t0 = performance.now();
drawSkyAndSea(buf1, cam);
drawFaces(buf1, cam, faces, makeShade(NIGHT_SHADE));
let ms = performance.now() - t0;
writeFileSync(path.join('out', 'post-1.png'), encodePNG(buf1));
console.log(`out/post-1.png rendered in ${ms.toFixed(1)} ms`);

// --- post-2: models into a 2560x1440 layer, composited, then post ---

const buf2 = createBuffer(1280, 720);
drawSkyAndSea(buf2, cam);

const layer = createBuffer(2560, 1440);
const cam2 = createCamera({ ...CAM, fov: 40, width: 2560, height: 1440 });
t0 = performance.now();
clearLayer(layer);
drawFaces(layer, cam2, faces, makeShade(NIGHT_SHADE));
ms = performance.now() - t0;
const layerMs = ms;

t0 = performance.now();
compositeLayer(buf2, layer, 2);
const compMs = performance.now() - t0;

t0 = performance.now();
bloom(buf2, {});
const bloomMs = performance.now() - t0;

t0 = performance.now();
vignette(buf2);
const vigMs = performance.now() - t0;

writeFileSync(path.join('out', 'post-2.png'), encodePNG(buf2));
console.log(
  `out/post-2.png: layer render ${layerMs.toFixed(1)} ms, ` +
    `compositeLayer ${compMs.toFixed(1)} ms, bloom ${bloomMs.toFixed(1)} ms, ` +
    `vignette ${vigMs.toFixed(1)} ms`,
);

// --- post-3: 4x crop of the lighthouse top, post-1 left, post-2 right ---

const CROP = 64;
const lamp = project(cam, LAMP_POS) || { x: 640, y: 360 };
const cx = Math.max(0, Math.min(1280 - CROP, Math.round(lamp.x) - CROP / 2));
const cy = Math.max(0, Math.min(720 - CROP, Math.round(lamp.y) - CROP / 2));

const half = CROP * 4;
const cropBuf = createBuffer(half * 2, half);
for (let dy = 0; dy < half; dy++) {
  const sy = cy + Math.floor(dy / 4);
  for (let dx = 0; dx < half * 2; dx++) {
    const src = dx < half ? buf1 : buf2;
    const sx = cx + Math.floor((dx % half) / 4);
    const si = (sy * 1280 + sx) * 4;
    const di = (dy * half * 2 + dx) * 4;
    cropBuf.data[di] = src.data[si];
    cropBuf.data[di + 1] = src.data[si + 1];
    cropBuf.data[di + 2] = src.data[si + 2];
    cropBuf.data[di + 3] = 255;
  }
}
writeFileSync(path.join('out', 'post-3.png'), encodePNG(cropBuf));
console.log(
  `out/post-3.png written: ${CROP}x${CROP} crop at ${cx},${cy}, 4x nearest neighbour`,
);