#!/usr/bin/env node
// Renders the dusk sky with the cloud bands on top (drawClouds) to PNG files
// so the boss can look. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera } from '../src/camera.js';
import { drawSky, sunDirAt } from '../src/sky.js';
import { drawClouds } from '../src/clouds.js';

// The camera on the water looking out, as in tools/preview-seaglint.js.
const cam = createCamera({ pos: [0, 6, -260], target: [30, 20, 0], fov: 45 });

// The cloud colours: warm where the clouds are near the sun, dull violet
// away from it.
const LIT = [255, 196, 150];
const DARK = [86, 74, 104];

const CASES = [
  // The low sun: bands near it catch the warm light.
  { file: 'clouds-1.png', dusk: 0.05, t: 0 },
  // The sun has set: the bands are dull violet against the dark sky.
  { file: 'clouds-2.png', dusk: 0.45, t: 0 },
  // The same sky as clouds-1 with the clouds drifted, to show they move.
  { file: 'clouds-3.png', dusk: 0.05, t: 120 },
];

mkdirSync('out', { recursive: true });

for (const c of CASES) {
  const buf = createBuffer(1280, 720);
  const started = performance.now();

  drawSky(buf, cam, c.dusk);

  const cloudStarted = performance.now();
  drawClouds(buf, cam, c.t, {
    dusk: c.dusk,
    sunDir: sunDirAt(c.dusk),
    lit: LIT,
    dark: DARK,
  });
  const cloudMs = performance.now() - cloudStarted;

  const elapsed = performance.now() - started;
  const file = path.join('out', c.file);
  writeFileSync(file, encodePNG(buf));
  console.log(
    `${file} rendered in ${elapsed.toFixed(1)} ms (cloud pass ${cloudMs.toFixed(1)} ms)`,
  );
}
