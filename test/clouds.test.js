// T-021: cloud bands on a high plane.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera, horizonY, screenRay } from '../src/camera.js';
import { sunDirAt } from '../src/sky.js';
import { drawClouds } from '../src/clouds.js';

const W = 640;
const H = 360;
const FILL = [120, 90, 70];
const LIT = [255, 196, 150];
const DARK = [86, 74, 104];

// The preview camera, at the test size.
function testCam(width = W, height = H) {
  return createCamera({
    pos: [0, 6, -260],
    target: [30, 20, 0],
    fov: 45,
    width,
    height,
  });
}

// The cloud opts for a sky at the given dusk, with the preview colours.
function cloudOpts(dusk = 0.05, over = {}) {
  return { dusk, sunDir: sunDirAt(dusk), lit: LIT, dark: DARK, ...over };
}

// A filled buffer with the clouds drawn over it, and the bytes before.
function drawn(t = 0, over = {}, cam = testCam()) {
  const buf = createBuffer(cam.width, cam.height);
  clear(buf, FILL[0], FILL[1], FILL[2]);
  const before = [...buf.data];
  drawClouds(buf, cam, t, cloudOpts(0.05, over));
  return { cam, buf, before };
}

// The number of pixels whose RGB differs from the fill.
function changedCount(before, buf, cam) {
  let n = 0;
  for (let k = 0; k < cam.width * cam.height; k++) {
    const i4 = k * 4;
    if (
      buf.data[i4] !== before[i4] ||
      buf.data[i4 + 1] !== before[i4 + 1] ||
      buf.data[i4 + 2] !== before[i4 + 2]
    ) {
      n++;
    }
  }
  return n;
}

test('opacity 0 leaves the buffer byte-identical', () => {
  const cam = testCam();
  const buf = createBuffer(W, H);
  clear(buf, FILL[0], FILL[1], FILL[2]);
  const before = [...buf.data];
  for (const opacity of [0, -1]) {
    drawClouds(buf, cam, 0, cloudOpts(0.05, { opacity }));
    assert.deepEqual([...buf.data], before, `opacity ${opacity} changed the buffer`);
  }
});

test('no pixel at or below horizonY(cam) is changed', () => {
  const { cam, buf, before } = drawn();
  const horizon = horizonY(cam);
  assert.ok(horizon > 0 && horizon < H, 'the horizon must be on screen for this test');
  let changed = 0;
  for (let k = 0; k < W * H; k++) {
    const py = Math.floor(k / W);
    const i4 = k * 4;
    const same =
      buf.data[i4] === before[i4] &&
      buf.data[i4 + 1] === before[i4 + 1] &&
      buf.data[i4 + 2] === before[i4 + 2];
    if (!same) changed++;
    if (py >= horizon) {
      assert.ok(same, `the pixel at row ${py} is at or below the horizon and changed`);
    }
  }
  assert.ok(changed > 0, 'sanity: the pass changed no pixel at all');
});

test('the alpha channel never changes', () => {
  const { buf } = drawn();
  for (let i = 3; i < buf.data.length; i += 4) {
    assert.equal(buf.data[i], 255, `alpha changed at byte ${i}`);
  }
});

test('some pixels above the horizon change', () => {
  const { cam, buf, before } = drawn();
  assert.ok(changedCount(before, buf, cam) > 0, 'the pass changed no pixel');
});

test('cover 0.9 changes fewer pixels than the default and 0.2 more', () => {
  const count = (over) => {
    const { cam, buf, before } = drawn(0, over);
    return changedCount(before, buf, cam);
  };
  const def = count({});
  const high = count({ cover: 0.9 });
  const low = count({ cover: 0.2 });
  assert.ok(high < def, `cover 0.9 changed ${high}, expected fewer than ${def}`);
  assert.ok(low > def, `cover 0.2 changed ${low}, expected more than ${def}`);
});

test('t 0 and t 60 give different bytes, and the same t twice gives the same', () => {
  const start = (() => {
    const b = createBuffer(W, H);
    clear(b, FILL[0], FILL[1], FILL[2]);
    return [...b.data];
  })();
  const at = (t) => {
    const b = createBuffer(W, H);
    b.data.set(start, 0);
    drawClouds(b, testCam(), t, cloudOpts());
    return [...b.data];
  };
  const t0 = at(0);
  const t60 = at(60);
  assert.notDeepEqual(t0, t60, 't = 0 and t = 60 give the same bytes');
  assert.deepEqual(t0, at(0), 'two calls at the same t differ');
});

test('a cloud pixel near the sun is warmer than one far from it', () => {
  const cam = testCam();
  const sunDir = sunDirAt(0.05);
  // A black start, so a changed pixel is the cloud's own light.
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  drawClouds(buf, cam, 0, cloudOpts(0.05, { sunDir }));

  const skyBottom = Math.min(H, Math.ceil(horizonY(cam)));
  let nearBest = null;
  let farBest = null;
  for (let py = 0; py < skyBottom; py++) {
    for (let px = 0; px < W; px++) {
      const i4 = (py * W + px) * 4;
      // Only pixels with a clearly visible cloud, so the comparison is not
      // lost in the rounding of a nearly transparent edge.
      if (buf.data[i4] + buf.data[i4 + 1] + buf.data[i4 + 2] < 60) continue;
      const D = screenRay(cam, px + 0.5, py + 0.5);
      const gdot = D[0] * sunDir[0] + D[1] * sunDir[1] + D[2] * sunDir[2];
      const ang = Math.acos(Math.min(1, Math.max(-1, gdot)));
      const rb = buf.data[i4] - buf.data[i4 + 2];
      if (ang <= (5 * Math.PI) / 180) {
        if (nearBest === null || rb > nearBest) nearBest = rb;
      } else if (ang > (60 * Math.PI) / 180) {
        if (farBest === null || rb < farBest) farBest = rb;
      }
    }
  }
  assert.ok(nearBest !== null, 'no visible cloud pixel within 5 degrees of the sun');
  assert.ok(farBest !== null, 'no visible cloud pixel beyond 60 degrees from the sun');
  assert.ok(nearBest > farBest, `near the sun ${nearBest}, far ${farBest}`);
});

test('the pass on a 1280x720 buffer takes under 80 ms', () => {
  const cam = testCam(1280, 720);
  const buf = createBuffer(1280, 720);
  clear(buf, FILL[0], FILL[1], FILL[2]);
  const started = performance.now();
  drawClouds(buf, cam, 0, cloudOpts());
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 80, `took ${elapsed.toFixed(1)} ms, expected under 80 ms`);
});
