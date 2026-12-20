// T-016: the surf band at the waterline.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear, getPixel } from '../src/buffer.js';
import { createCamera, screenRay, project } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawSurf, vnoise } from '../src/surf.js';
import { waveHeight } from '../src/sea.js';
import { allModels } from '../src/models.js';

const W = 320;
const H = 128;
const WALL_COL = [30, 30, 30];

// A flat test wall tagged ground, standing in front of the camera: the
// "headland" the foam is painted on. It spans the waterline (y = 0), so the
// whole band is on the wall.
function wallScene() {
  const cam = createCamera({
    pos: [0, 3, -40],
    target: [0, 3, -10],
    fov: 50,
    width: W,
    height: H,
  });
  const wall = {
    pts: [[-20, -6, -10], [-20, 30, -10], [20, 30, -10], [20, -6, -10]],
    colour: WALL_COL,
    ground: true,
  };
  return { cam, wall };
}

// Draws the flat wall scene into a fresh buffer with ids and returns them.
function drawWall(wall) {
  const { cam } = wallScene();
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(W * H);
  drawFaces(buf, cam, [wall], null, ids);
  return { cam, buf, ids };
}

// The world height of the wall point seen at a pixel (the wall is the plane
// z = -10).
function wallHeightAt(cam, px, py) {
  const D = screenRay(cam, px + 0.5, py + 0.5);
  const tr = (-10 - cam.pos[2]) / D[2];
  return cam.pos[1] + tr * D[1];
}

// The preview scene from tools/preview-surf.js at the given size.
function previewScene(width = 1280, height = 720) {
  const cam = createCamera({
    pos: [-30, 9, -120],
    target: [20, 4, -10],
    fov: 45,
    width,
    height,
  });
  const faces = allModels();
  const buf = createBuffer(width, height);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(width * height);
  drawFaces(buf, cam, faces, null, ids);
  return { cam, faces, buf, ids };
}

test('strength 0 leaves the buffer byte-identical', () => {
  const { cam, wall } = wallScene();
  const { buf, ids } = drawWall(wall);
  const before = [...buf.data];
  for (const strength of [0, -1]) {
    buf.data.set(before, 0);
    drawSurf(buf, cam, [wall], ids, { t: 3, strength });
    assert.deepEqual([...buf.data], before, `strength ${strength} changed the buffer`);
  }
});

test('non-ground faces, empty pixels and alpha are never changed', () => {
  const { cam, wall } = wallScene();
  // A slab that is not ground, standing between the camera and the wall.
  const slab = {
    pts: [[-6, -2, -12], [-6, 8, -12], [6, 8, -12], [6, -2, -12]],
    colour: [200, 40, 40],
  };
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(W * H);
  drawFaces(buf, cam, [wall, slab], null, ids);

  // A pixel that shows the non-ground slab.
  const sp = project(cam, [0, 3, -12]);
  const sx = Math.floor(sp.x);
  const sy = Math.floor(sp.y);
  assert.equal(ids[sy * W + sx], 2, 'the pixel must show the slab');
  const slabBefore = getPixel(buf, sx, sy);

  // An empty pixel: a wall pixel whose id we clear by hand.
  const ep = project(cam, [10, 1, -10]);
  const ex = Math.floor(ep.x);
  const ey = Math.floor(ep.y);
  assert.equal(ids[ey * W + ex], 1, 'the pixel must show the wall');
  ids[ey * W + ex] = 0;
  const emptyBefore = getPixel(buf, ex, ey);

  const before = [...buf.data];
  const alphaBefore = [];
  for (let i = 3; i < buf.data.length; i += 4) alphaBefore.push(buf.data[i]);

  drawSurf(buf, cam, [wall, slab], ids, { t: 3 });

  assert.deepEqual(getPixel(buf, sx, sy), slabBefore, 'the slab pixel changed');
  assert.deepEqual(getPixel(buf, ex, ey), emptyBefore, 'the empty pixel changed');
  let i = 0;
  for (let j = 3; j < buf.data.length; j += 4) {
    assert.equal(buf.data[j], alphaBefore[i++], `alpha changed at byte ${j}`);
  }
  // Sanity: the pass did change wall pixels.
  let groundChanged = 0;
  for (let k = 0; k < ids.length; k++) {
    if (ids[k] !== 1) continue;
    const i4 = k * 4;
    if (
      buf.data[i4] !== before[i4] ||
      buf.data[i4 + 1] !== before[i4 + 1] ||
      buf.data[i4 + 2] !== before[i4 + 2]
    ) {
      groundChanged++;
    }
  }
  assert.ok(groundChanged > 0, 'the pass changed no wall pixel');
});

test('the waterline is brighter than 3 * band above it, and far above is unchanged', () => {
  const { cam, wall } = wallScene();
  const { buf, ids } = drawWall(wall);
  const t = 3;
  const band = 1.4;
  // The water surface at the wall's centre at time t.
  const h = waveHeight(0, -10, t);

  // The pixel that shows the wall at world height y; asserts it is on
  // screen and covered by the wall.
  const at = (y) => {
    const p = project(cam, [0, y, -10]);
    assert.ok(p !== null, 'the point is behind the camera');
    const px = Math.floor(p.x);
    const py = Math.floor(p.y);
    assert.ok(px >= 0 && px < W && py >= 0 && py < H, 'the point is off screen');
    assert.equal(ids[py * W + px], 1, 'the pixel must show the wall');
    return { px, py };
  };

  const wl = at(h); // at the waterline
  const above = at(h + 3 * band); // 3 * band above the water
  const far = at(12); // far above the water

  const beforeWl = getPixel(buf, wl.px, wl.py);
  const beforeAbove = getPixel(buf, above.px, above.py);
  const beforeFar = getPixel(buf, far.px, far.py);

  drawSurf(buf, cam, [wall], ids, { t });

  const afterWl = getPixel(buf, wl.px, wl.py);
  const afterAbove = getPixel(buf, above.px, above.py);
  const afterFar = getPixel(buf, far.px, far.py);

  // The waterline pixel brightened...
  assert.ok(afterWl[1] > beforeWl[1] + 20, `the waterline pixel: ${afterWl[1]} vs ${beforeWl[1]}`);
  // ...and is brighter than the pixel 3 * band above it.
  assert.ok(afterWl[1] > afterAbove[1] + 10, `waterline ${afterWl[1]} vs above ${afterAbove[1]}`);
  // Both higher pixels are untouched: 3 * band above is outside the band,
  // and far above is outside the reject.
  assert.deepEqual(afterAbove, beforeAbove, 'the pixel 3 * band above changed');
  assert.deepEqual(afterFar, beforeFar, 'the far pixel changed');
});

test('the changed pixels move with the swell when t changes by 0.3', () => {
  const { cam, wall } = wallScene();
  const { buf, ids } = drawWall(wall);
  const start = [...buf.data];

  // The mean world height of the changed pixels at time t.
  const meanHeight = (t) => {
    const b = createBuffer(W, H);
    b.data.set(start, 0);
    drawSurf(b, cam, [wall], ids, { t });
    let sum = 0;
    let count = 0;
    for (let k = 0; k < ids.length; k++) {
      if (ids[k] !== 1) continue;
      const i4 = k * 4;
      if (
        b.data[i4] === start[i4] &&
        b.data[i4 + 1] === start[i4 + 1] &&
        b.data[i4 + 2] === start[i4 + 2]
      ) {
        continue;
      }
      const px = k % W;
      const py = (k - px) / W;
      sum += wallHeightAt(cam, px, py);
      count++;
    }
    assert.ok(count > 0, 'no pixel changed');
    return sum / count;
  };

  const m1 = meanHeight(3);
  const m2 = meanHeight(3.3);
  const diff = Math.abs(m2 - m1);
  assert.ok(diff > 0.01, `the mean height moved only ${diff.toFixed(4)} m`);
});

test('doubling band makes more pixels change', () => {
  const { cam, wall } = wallScene();
  const { buf, ids } = drawWall(wall);
  const start = [...buf.data];

  const changedCount = (band) => {
    const b = createBuffer(W, H);
    b.data.set(start, 0);
    drawSurf(b, cam, [wall], ids, { t: 3, band });
    let n = 0;
    for (let k = 0; k < ids.length; k++) {
      if (ids[k] !== 1) continue;
      const i4 = k * 4;
      if (
        b.data[i4] !== start[i4] ||
        b.data[i4 + 1] !== start[i4 + 1] ||
        b.data[i4 + 2] !== start[i4 + 2]
      ) {
        n++;
      }
    }
    return n;
  };

  assert.ok(changedCount(2.8) > changedCount(1.4), 'doubling band did not change more pixels');
});

test('the same call twice from the same start gives the same bytes', () => {
  const { cam, faces, buf, ids } = previewScene();
  const startBytes = [...buf.data];
  drawSurf(buf, cam, faces, ids, { t: 3 });
  const first = [...buf.data];
  // Back to the same start, then the same call again.
  const again = createBuffer(1280, 720);
  again.data.set(startBytes, 0);
  drawSurf(again, cam, faces, ids, { t: 3 });
  assert.deepEqual([...again.data], first, 'two runs from the same start differ');
});

test('two calls with the same t on different buffers agree', () => {
  const { cam, faces, buf, ids } = previewScene();
  const startBytes = [...buf.data];
  const one = createBuffer(1280, 720);
  const two = createBuffer(1280, 720);
  one.data.set(startBytes, 0);
  two.data.set(startBytes, 0);
  drawSurf(one, cam, faces, ids, { t: 3.6 });
  drawSurf(two, cam, faces, ids, { t: 3.6 });
  assert.deepEqual([...one.data], [...two.data], 'the two buffers differ');
});

test('the pass on the 2560x1440 preview scene takes under 150 ms', () => {
  const { cam, faces, buf, ids } = previewScene(2560, 1440);
  const started = performance.now();
  drawSurf(buf, cam, faces, ids, { t: 3 });
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 150, `took ${elapsed.toFixed(1)} ms, expected under 150 ms`);
});

test('vnoise is continuous', () => {
  // Two points 0.001 apart differ by less than 0.01, including points that
  // straddle a cell boundary, where a raw hash would jump.
  const xs = [0.0005, 1.4995, 2.9995, 3.5005, 7.25, -2.5005];
  const ys = [0.0005, 1.9995, 4.5005, -0.7505];
  for (const x of xs) {
    for (const y of ys) {
      const a = vnoise(x, y);
      assert.ok(
        Math.abs(vnoise(x + 0.001, y) - a) < 0.01,
        `x jump of ${Math.abs(vnoise(x + 0.001, y) - a)} at (${x}, ${y})`,
      );
      assert.ok(
        Math.abs(vnoise(x, y + 0.001) - a) < 0.01,
        `y jump of ${Math.abs(vnoise(x, y + 0.001) - a)} at (${x}, ${y})`,
      );
    }
  }
});