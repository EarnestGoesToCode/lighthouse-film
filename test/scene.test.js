import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuffer } from '../src/buffer.js';
import { createCamera, horizonY } from '../src/camera.js';
import { renderFrame, WIDTH, HEIGHT } from '../src/scene.js';

// The fixed camera scene.js uses; the test needs the horizon row.
function sceneCamera() {
  return createCamera({
    pos: [0, 6, -600],
    target: [30, 40, 0],
    fov: 40,
    width: WIDTH,
    height: HEIGHT,
  });
}

function meanBrightness(buf) {
  let sum = 0;
  for (let i = 0; i < buf.data.length; i += 4) {
    sum += buf.data[i] + buf.data[i + 1] + buf.data[i + 2];
  }
  return sum / (buf.width * buf.height);
}

function meanRow(buf, y) {
  let sum = 0;
  for (let x = 0; x < buf.width; x++) {
    const i = (y * buf.width + x) * 4;
    sum += buf.data[i] + buf.data[i + 1] + buf.data[i + 2];
  }
  return sum / buf.width;
}

test('rendering frame 300 twice gives identical bytes', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderFrame(a, 300);
  renderFrame(b, 300);
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 300 differs between two runs'
  );
});

test('frame 0 and frame 899 differ', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderFrame(a, 0);
  renderFrame(b, 899);
  assert.ok(
    !Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 0 and frame 899 are identical'
  );
});

test('the average brightness of frame 899 is lower than frame 0', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderFrame(a, 0);
  renderFrame(b, 899);
  assert.ok(
    meanBrightness(b) < meanBrightness(a),
    `frame 899 (${meanBrightness(b)}) not darker than frame 0 (${meanBrightness(a)})`
  );
});

test('in frame 0 the top row is darker than the row just above the horizon', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 0);
  const horizonRow = Math.ceil(horizonY(sceneCamera()));
  const top = meanRow(buf, 0);
  const nearHorizon = meanRow(buf, horizonRow - 1);
  assert.ok(
    top < nearHorizon,
    `top row ${top} not darker than row ${horizonRow - 1} (${nearHorizon})`
  );
});

test('one frame renders in under 1000 ms and every alpha byte is 255', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, 300);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `frame took ${elapsed} ms`);
  for (let i = 3; i < buf.data.length; i += 4) {
    assert.equal(buf.data[i], 255);
  }
});