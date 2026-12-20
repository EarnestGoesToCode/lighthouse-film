// T-019: rock detail on the cliff face.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear, getPixel } from '../src/buffer.js';
import { createCamera, project } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawRockFx } from '../src/rockfx.js';
import { allModels } from '../src/models.js';

const W = 320;
const H = 160;

// A test scene holding one flat quad at y = 0 and one vertical quad, both
// tagged ground: true: the grass on top and the cliff face. The camera sees
// the wall in front and the flat ground around and above it.
function cliffScene() {
  const cam = createCamera({
    pos: [0, 6, -30],
    target: [0, 2, 0],
    fov: 60,
    width: W,
    height: H,
  });
  const flat = {
    pts: [[-40, 0, -5], [-40, 0, 30], [40, 0, 30], [40, 0, -5]],
    colour: [96, 128, 64],
    ground: true,
  };
  const wall = {
    pts: [[15, 0, -5], [-15, 0, -5], [-15, 12, -5], [15, 12, -5]],
    colour: [130, 122, 112],
    ground: true,
  };
  return { cam, flat, wall };
}

// Draws the cliff scene into a fresh buffer with ids and returns them.
function drawCliff(faces) {
  const { cam } = cliffScene();
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(W * H);
  drawFaces(buf, cam, faces, null, ids);
  return { cam, buf, ids };
}

// The mean brightness of the pixels that show face `id`.
function meanOf(data, ids, id) {
  let sum = 0;
  let count = 0;
  for (let k = 0; k < ids.length; k++) {
    if (ids[k] !== id) continue;
    const i4 = k * 4;
    sum += (data[i4] + data[i4 + 1] + data[i4 + 2]) / 3;
    count++;
  }
  assert.ok(count > 0, `no pixel shows face ${id}`);
  return sum / count;
}

// The min and max brightness of the pixels that show face `id`.
function spreadOf(data, ids, id) {
  let min = Infinity;
  let max = -Infinity;
  for (let k = 0; k < ids.length; k++) {
    if (ids[k] !== id) continue;
    const i4 = k * 4;
    const v = (data[i4] + data[i4 + 1] + data[i4 + 2]) / 3;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

test('strength 0 leaves the buffer byte-identical', () => {
  const { cam, flat, wall } = cliffScene();
  const { buf, ids } = drawCliff([flat, wall]);
  const before = [...buf.data];
  for (const strength of [0, -1]) {
    buf.data.set(before, 0);
    drawRockFx(buf, cam, [flat, wall], ids, { strength });
    assert.deepEqual([...buf.data], before, `strength ${strength} changed the buffer`);
  }
  // Sanity: at the default strength the pass does change the buffer, so
  // strength 0 doing nothing is meaningful.
  buf.data.set(before, 0);
  drawRockFx(buf, cam, [flat, wall], ids, {});
  assert.notDeepEqual([...buf.data], before, 'the default pass changed nothing');
});

test('non-ground faces, empty pixels and alpha are never changed', () => {
  const { cam, flat, wall } = cliffScene();
  // A slab that is not ground, standing between the camera and the wall.
  const slab = {
    pts: [[-4, 2, -12], [-4, 9, -12], [4, 9, -12], [4, 2, -12]],
    colour: [200, 40, 40],
  };
  const { buf, ids } = drawCliff([flat, wall, slab]);

  // A pixel that shows the non-ground slab.
  const sp = project(cam, [0, 5.5, -12]);
  const sx = Math.floor(sp.x);
  const sy = Math.floor(sp.y);
  assert.equal(ids[sy * W + sx], 3, 'the pixel must show the slab');
  const slabBefore = getPixel(buf, sx, sy);

  // An empty pixel: a wall pixel (above the slab) whose id we clear by hand.
  const ep = project(cam, [0, 11, -5]);
  const ex = Math.floor(ep.x);
  const ey = Math.floor(ep.y);
  assert.equal(ids[ey * W + ex], 2, 'the pixel must show the wall');
  ids[ey * W + ex] = 0;
  const emptyBefore = getPixel(buf, ex, ey);

  const alphaBefore = [];
  for (let i = 3; i < buf.data.length; i += 4) alphaBefore.push(buf.data[i]);

  drawRockFx(buf, cam, [flat, wall, slab], ids, {});

  assert.deepEqual(getPixel(buf, sx, sy), slabBefore, 'the slab pixel changed');
  assert.deepEqual(getPixel(buf, ex, ey), emptyBefore, 'the empty pixel changed');
  let i = 0;
  for (let j = 3; j < buf.data.length; j += 4) {
    assert.equal(buf.data[j], alphaBefore[i++], `alpha changed at byte ${j}`);
  }
  // Sanity: the pass did change wall pixels, compared against a fresh
  // draw of the same scene without the pass.
  const plain = drawCliff([flat, wall, slab]);
  let wallChanged = 0;
  for (let k = 0; k < ids.length; k++) {
    if (ids[k] !== 2) continue;
    const i4 = k * 4;
    if (
      buf.data[i4] !== plain.buf.data[i4] ||
      buf.data[i4 + 1] !== plain.buf.data[i4 + 1] ||
      buf.data[i4 + 2] !== plain.buf.data[i4 + 2]
    ) {
      wallChanged++;
    }
  }
  assert.ok(wallChanged > 0, 'the pass changed no wall pixel');
});

test('the flat quad is untouched; the vertical quad is mottled, not tinted', () => {
  const { cam, flat, wall } = cliffScene();
  const { buf, ids } = drawCliff([flat, wall]);
  const before = [...buf.data];

  drawRockFx(buf, cam, [flat, wall], ids, {});

  // Every pixel of the flat quad is unchanged.
  let flatChanged = 0;
  let flatCount = 0;
  for (let k = 0; k < ids.length; k++) {
    if (ids[k] !== 1) continue;
    flatCount++;
    const i4 = k * 4;
    if (
      buf.data[i4] !== before[i4] ||
      buf.data[i4 + 1] !== before[i4 + 1] ||
      buf.data[i4 + 2] !== before[i4 + 2]
    ) {
      flatChanged++;
    }
  }
  assert.ok(flatCount > 0, 'the flat quad is not visible');
  assert.equal(flatChanged, 0, `${flatChanged} flat-quad pixels changed`);

  // Some pixels of the vertical quad are brighter and some darker: it is
  // mottling, not a tint.
  let brighter = 0;
  let darker = 0;
  for (let k = 0; k < ids.length; k++) {
    if (ids[k] !== 2) continue;
    const i4 = k * 4;
    const b = (before[i4] + before[i4 + 1] + before[i4 + 2]) / 3;
    const a = (buf.data[i4] + buf.data[i4 + 1] + buf.data[i4 + 2]) / 3;
    if (a > b) brighter++;
    if (a < b) darker++;
  }
  assert.ok(brighter > 0, 'no wall pixel is brighter');
  assert.ok(darker > 0, 'no wall pixel is darker');
});

test('the mean brightness of the vertical quad moves by less than 3', () => {
  const { cam, flat, wall } = cliffScene();
  const { buf, ids } = drawCliff([flat, wall]);
  const before = meanOf(buf.data, ids, 2);

  drawRockFx(buf, cam, [flat, wall], ids, {});

  const after = meanOf(buf.data, ids, 2);
  const shift = Math.abs(after - before);
  assert.ok(shift < 3, `the mean moved by ${shift.toFixed(2)}`);
});

test('doubling strength makes the spread of the vertical quad wider', () => {
  const { cam, flat, wall } = cliffScene();
  const { buf, ids } = drawCliff([flat, wall]);

  const one = createBuffer(W, H);
  one.data.set(buf.data, 0);
  drawRockFx(one, cam, [flat, wall], ids, {});
  const a = spreadOf(one.data, ids, 2);

  const two = createBuffer(W, H);
  two.data.set(buf.data, 0);
  drawRockFx(two, cam, [flat, wall], ids, { strength: 1.1 });
  const b = spreadOf(two.data, ids, 2);

  assert.ok(
    b.max - b.min > a.max - a.min,
    `spread ${b.max - b.min} is not wider than ${a.max - a.min}`,
  );
});

test('the same call twice from the same start gives the same bytes', () => {
  const cam = createCamera({
    pos: [-30, 9, -120],
    target: [20, 4, -10],
    fov: 45,
    width: 1280,
    height: 720,
  });
  const faces = allModels();
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(1280 * 720);
  drawFaces(buf, cam, faces, null, ids);
  const startBytes = [...buf.data];
  drawRockFx(buf, cam, faces, ids, {});
  const first = [...buf.data];
  // Back to the same start, then the same call again.
  const again = createBuffer(1280, 720);
  again.data.set(startBytes, 0);
  drawRockFx(again, cam, faces, ids, {});
  assert.deepEqual([...again.data], first, 'two runs from the same start differ');
});

test('the pass on the 2560x1440 preview scene takes under 150 ms', () => {
  const cam = createCamera({
    pos: [-30, 9, -120],
    target: [20, 4, -10],
    fov: 45,
    width: 2560,
    height: 1440,
  });
  const faces = allModels();
  const buf = createBuffer(2560, 1440);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(2560 * 1440);
  drawFaces(buf, cam, faces, null, ids);
  const started = performance.now();
  drawRockFx(buf, cam, faces, ids, {});
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 150, `took ${elapsed.toFixed(1)} ms, expected under 150 ms`);
});