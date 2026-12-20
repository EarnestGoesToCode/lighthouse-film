#!/usr/bin/env node
// CLI: renders frames of the film to PNG files. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createBuffer } from './src/buffer.js';
import { encodePNG } from './src/png.js';
import { renderFrame, WIDTH, HEIGHT, FPS, FRAMES } from './src/scene.js';

function usage() {
  process.stderr.write(
    'Usage: node render.js --frame N | --stills | --all [--out DIR]\n' +
      `       N is an integer in 0..${FRAMES - 1}\n`
  );
}

function fail(message) {
  if (message) process.stderr.write(message + '\n');
  usage();
  process.exit(1);
}

const argv = process.argv.slice(2);
if (argv.length === 0) fail(null);

let outDir = 'out';
let mode = null;
let frame = null;

for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--out') {
    outDir = argv[i + 1];
    if (outDir === undefined || outDir.startsWith('--')) {
      fail('missing value for --out');
    }
    i++;
  } else if (arg === '--frame') {
    const raw = argv[i + 1];
    if (raw === undefined || !/^[+-]?\d+$/.test(raw)) {
      fail(`bad frame number: ${raw}`);
    }
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n >= FRAMES) {
      fail(`frame out of range: ${raw}`);
    }
    if (mode !== null) fail('only one mode at a time');
    frame = n;
    mode = 'frame';
    i++;
  } else if (arg === '--stills') {
    if (mode !== null) fail('only one mode at a time');
    mode = 'stills';
  } else if (arg === '--all') {
    if (mode !== null) fail('only one mode at a time');
    mode = 'all';
  } else {
    fail(`unknown argument: ${arg}`);
  }
}
if (mode === null) fail('missing mode: --frame N, --stills or --all');

function writeFrame(frameNumber) {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, frameNumber);
  const file = path.join(outDir, `frame-${String(frameNumber).padStart(4, '0')}.png`);
  writeFileSync(file, encodePNG(buf));
  return file;
}

mkdirSync(outDir, { recursive: true });

if (mode === 'frame') {
  const started = performance.now();
  const file = writeFrame(frame);
  console.log(`${file} rendered in ${(performance.now() - started).toFixed(1)} ms`);
} else if (mode === 'stills') {
  for (const n of [0, 300, 600, 899]) {
    console.log(writeFrame(n));
  }
} else {
  for (let n = 0; n < FRAMES; n++) {
    writeFrame(n);
    if ((n + 1) % 30 === 0) console.log(`${n + 1}/${FRAMES} frames written`);
  }
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (probe.error || probe.status !== 0) {
    console.log('ffmpeg not found on PATH; skipping film join');
    process.exit(0);
  }
  const join = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-framerate',
      String(FPS),
      '-i',
      path.join(outDir, 'frame-%04d.png'),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '18',
      path.join(outDir, 'film.mp4'),
    ],
    { stdio: 'inherit' }
  );
  if (join.status !== 0) {
    console.error('ffmpeg failed to join the frames');
    process.exit(1);
  }
  console.log(path.join(outDir, 'film.mp4'));
}