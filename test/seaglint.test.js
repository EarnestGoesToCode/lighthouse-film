import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera, horizonY } from '../src/camera.js';
import { drawSeaGlint } from '../src/seaglint.js';

// A camera on the water looking out over the sea (+z), with the lamp ahead
// at [0, 30, 0] and the beam pointing to the right (+x), out over the open
// water. The horizon sits at row 360, so rows 360..719 are sea.
const cam = createCamera({ pos: [0, 8, -400], target: [0, 8, 0], fov: 40 });
const lamp = [0, 30, 0];
const dir = [1, 0, 0];

const base = (over) => ({ lamp, dir, strength: 1, ...over });

// Returns { count, mean } for the pixels drawSeaGlint changed, mean being
// the mean of the summed channel deltas over the changed pixels.
function stats(opts) {
  const buf = createBuffer(1280, 720);
  clear(buf, 10, 20, 30, 255);
  const before = [...buf.data];
  drawSeaGlint(buf, cam, 0, base(opts));
  let count = 0;
  let sum = 0;
  for (let i = 0; i < buf.data.length; i += 4) {
    const dr = buf.data[i] - before[i];
    const dg = buf.data[i + 1] - before[i + 1];
    const db = buf.data[i + 2] - before[i + 2];
    if (dr !== 0 || dg !== 0 || db !== 0) {
      count++;
      sum += dr + dg + db;
    }
  }
  return { count, mean: count > 0 ? sum / count : 0, buf, before };
}

test('strength 0 or less leaves the buffer byte-identical', () => {
  const buf = createBuffer(1280, 720);
  clear(buf, 40, 60, 80, 255);
  const before = [...buf.data];
  drawSeaGlint(buf, cam, 0, base({ strength: 0 }));
  drawSeaGlint(buf, cam, 0, base({ strength: -1 }));
  assert.deepEqual([...buf.data], before);
});

test('no pixel above the horizon ever changes', () => {
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const { buf } = stats({});
  for (let py = 0; py < py0; py++) {
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      assert.equal(buf.data[i], 10, `r at ${px},${py}`);
      assert.equal(buf.data[i + 1], 20, `g at ${px},${py}`);
      assert.equal(buf.data[i + 2], 30, `b at ${px},${py}`);
    }
  }
});

test('alpha never changes', () => {
  const buf = createBuffer(1280, 720);
  clear(buf, 10, 20, 30, 200);
  drawSeaGlint(buf, cam, 0, base({}));
  for (let i = 3; i < buf.data.length; i += 4) {
    assert.equal(buf.data[i], 200, `alpha at byte ${i}`);
  }
});

test('a sea pixel inside the cone gets brighter; one at 90 degrees is unchanged', () => {
  // (1100, 380) is a water pixel well inside the cone; (640, 373) looks at
  // water 90 degrees away from dir, where the cone mask is ~0.
  const { buf, before } = stats({});
  const inside = (380 * 1280 + 1100) * 4;
  const outside = (373 * 1280 + 640) * 4;
  assert.ok(
    buf.data[inside] > before[inside],
    `the pixel inside the cone did not get brighter: ${before[inside]} -> ${buf.data[inside]}`,
  );
  assert.equal(
    buf.data[outside],
    before[outside],
    'the pixel at 90 degrees from dir changed',
  );
});

test('halving spread leaves fewer changed pixels than the default', () => {
  const full = stats({}).count;
  const half = stats({ spread: 0.03 }).count;
  assert.ok(full > 0, 'the default spread lit nothing');
  assert.ok(
    half < full,
    `halving spread did not reduce the lit pixels: ${half} vs ${full}`,
  );
});

test('a lit patch far away is dimmer than the same patch near', () => {
  // reach scales the distance fade: a short reach fades the light out before
  // it gets far, so the lit pixels are dimmer on average than with a long
  // reach that keeps falling on the water.
  const near = stats({ reach: 100 }).mean;
  const far = stats({ reach: 1000 }).mean;
  assert.ok(near > 0 && far > 0, 'one of the reaches lit nothing');
  assert.ok(
    near < far,
    `reach 100 mean ${near.toFixed(2)} not below reach 1000 mean ${far.toFixed(2)}`,
  );
});

test('sheen 1 gives a patch with no sparkle; a sharp specular lights fewer pixels', () => {
  const sheen = stats({ sheen: 1 });
  const sharp = stats({ sheen: 0, sharpness: 2000 });
  assert.ok(sheen.count > 0, 'sheen 1 lit nothing');
  assert.ok(
    sharp.count < sheen.count,
    `sharp specular did not light fewer pixels: ${sharp.count} vs ${sheen.count}`,
  );
});

test('turning dir by 90 degrees moves the lit pixels', () => {
  const litSet = (d) => {
    const buf = createBuffer(1280, 720);
    clear(buf, 10, 20, 30, 255);
    const before = [...buf.data];
    drawSeaGlint(buf, cam, 0, base({ dir: d }));
    const set = new Set();
    for (let i = 0; i < buf.data.length; i += 4) {
      if (
        buf.data[i] !== before[i] ||
        buf.data[i + 1] !== before[i + 1] ||
        buf.data[i + 2] !== before[i + 2]
      ) {
        set.add(i);
      }
    }
    return set;
  };
  const a = litSet(dir); // [1, 0, 0]
  const b = litSet([0, 0, 1]); // 90 degrees from dir
  assert.ok(a.size > 0 && b.size > 0, 'one of the two directions lit nothing');
  let moved = false;
  for (const i of b) {
    if (!a.has(i)) {
      moved = true;
      break;
    }
  }
  assert.ok(moved, 'turning dir by 90 degrees did not move the lit pixels');
});

test('the same call twice from the same start gives the same bytes', () => {
  const opts = base({});
  const a = createBuffer(1280, 720);
  clear(a, 8, 8, 8, 255);
  drawSeaGlint(a, cam, 0, opts);
  const b = createBuffer(1280, 720);
  clear(b, 8, 8, 8, 255);
  drawSeaGlint(b, cam, 0, opts);
  assert.deepEqual([...a.data], [...b.data]);
});

test('the pass on a 1280x720 buffer takes under 60 ms', () => {
  // Worst case: the beam points at the camera, so the cone falls on most of
  // the water and every pixel inside it pays for the wave normal.
  const buf = createBuffer(1280, 720);
  clear(buf, 10, 20, 30, 255);
  const started = performance.now();
  drawSeaGlint(buf, cam, 0, { lamp, dir: [0, 0, -1], strength: 1 });
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 60, `the glint pass took ${elapsed.toFixed(1)} ms`);
});