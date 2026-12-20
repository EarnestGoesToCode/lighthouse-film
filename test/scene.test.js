import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuffer } from '../src/buffer.js';
import { createCamera, horizonY } from '../src/camera.js';
import { renderFrame, WIDTH, HEIGHT } from '../src/scene.js';
import { duskAt, drawSky, SUN_DIR } from '../src/sky.js';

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

// The screen column of the sun for a camera.
function sunColumn(cam) {
  const [sx, sy, sz] = SUN_DIR;
  const zc = sx * cam.forward[0] + sy * cam.forward[1] + sz * cam.forward[2];
  return Math.floor(
    WIDTH / 2 +
      (cam.focal *
        (sx * cam.right[0] + sy * cam.right[1] + sz * cam.right[2])) /
        zc
  );
}

// Star-like pixels in rows [0, limit): brighter than their row's median in
// the blue channel.
function starPixels(buf, limit) {
  const { width, data } = buf;
  const out = [];
  for (let y = 0; y < limit; y++) {
    const rowVals = [];
    for (let x = 0; x < width; x++) {
      rowVals.push(data[(y * width + x) * 4 + 2]);
    }
    rowVals.sort((a, b) => a - b);
    const med = rowVals[width >> 1];
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 2] > med + 30) out.push([x, y]);
    }
  }
  return out;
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

test('frame 0: 15 degrees above the sun the sky is not blown out', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 0);
  const cam = sceneCamera();
  const horizonRow = Math.ceil(horizonY(cam));
  const row = horizonRow - 265; // 989 * tan(15 deg) above the horizon row
  const col = sunColumn(cam);
  const i = (row * WIDTH + col) * 4;
  for (let c = 0; c < 3; c++) {
    assert.ok(
      buf.data[i + c] < 235,
      `channel ${c} at (${col}, ${row}) is ${buf.data[i + c]}, expected < 235`
    );
  }
});

test('frame 0: the brightest sky pixel is within 40 rows of the horizon', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 0);
  const horizonRow = Math.ceil(horizonY(sceneCamera()));
  let best = -1;
  let bestY = 0;
  for (let y = 0; y < horizonRow; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = (y * WIDTH + x) * 4;
      const v = buf.data[i] + buf.data[i + 1] + buf.data[i + 2];
      if (v > best) {
        best = v;
        bestY = y;
      }
    }
  }
  assert.ok(
    horizonRow - bestY <= 40,
    `brightest sky pixel at row ${bestY}, ${horizonRow - bestY} rows above the horizon`
  );
});

test('frame 899 shows between 100 and 400 stars', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 899);
  const horizonRow = Math.ceil(horizonY(sceneCamera()));
  const count = starPixels(buf, horizonRow).length;
  assert.ok(count >= 100 && count <= 400, `${count} stars visible`);
});

test('turning the camera target by a few metres moves the stars', () => {
  const dusk = duskAt(899);
  const horizonRow = Math.ceil(horizonY(sceneCamera()));
  const bufA = createBuffer(WIDTH, HEIGHT);
  const bufB = createBuffer(WIDTH, HEIGHT);
  drawSky(bufA, sceneCamera(), dusk);
  drawSky(
    bufB,
    createCamera({
      pos: [0, 6, -600],
      target: [33, 40, 0], // a few metres further right
      fov: 40,
      width: WIDTH,
      height: HEIGHT,
    }),
    dusk
  );
  const starsA = starPixels(bufA, horizonRow);
  const starsB = starPixels(bufB, horizonRow);
  assert.ok(starsA.length > 0 && starsB.length > 0, 'no stars found to compare');
  assert.notDeepEqual(starsA, starsB, 'stars did not move with the camera');
});