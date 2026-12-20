import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera, horizonY } from '../src/camera.js';
import { normalize } from '../src/vec3.js';
import { WAVES, waveHeight, drawSea } from '../src/sea.js';

const SUN = normalize([-0.35, 0.035, 1]);
const ENV = {
  sky: (e) => [255 + (60 - 255) * e, 170 + (70 - 170) * e, 110 + (130 - 110) * e],
  deep: [14, 30, 44],
  haze: [255, 170, 110],
  hazeDensity: 0.0025,
  sunDir: SUN,
  sunColour: [255, 210, 150],
  sunStrength: 1,
};

function makeCam() {
  return createCamera({ pos: [0, 6, -600], target: [30, 40, 0], fov: 40 });
}

test('waveHeight is repeatable, changes with t, and stays within the amplitudes', () => {
  const h1 = waveHeight(12.5, -30.25, 0);
  assert.equal(waveHeight(12.5, -30.25, 0), h1);
  assert.notEqual(waveHeight(12.5, -30.25, 1), h1);
  const sum = WAVES.reduce((s, w) => s + w.amp, 0);
  for (let x = -200; x <= 200; x += 37) {
    for (let z = -200; z <= 200; z += 41) {
      for (const t of [0, 1.5, 7]) {
        const h = waveHeight(x, z, t);
        assert.ok(Math.abs(h) <= sum + 1e-9, `|${h}| exceeds the sum of amplitudes ${sum}`);
      }
    }
  }
});

test('drawSea changes no pixel above the horizon and sets every pixel below it', () => {
  const cam = makeCam();
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const buf = createBuffer(1280, 720);
  clear(buf, 255, 0, 255);
  drawSea(buf, cam, 0, ENV);
  for (let py = 0; py < 720; py++) {
    const row = py * 1280 * 4;
    for (let px = 0; px < 1280; px++) {
      const i = row + px * 4;
      if (py < py0) {
        assert.equal(buf.data[i], 255);
        assert.equal(buf.data[i + 1], 0);
        assert.equal(buf.data[i + 2], 255);
        assert.equal(buf.data[i + 3], 255);
      } else {
        assert.equal(buf.data[i + 3], 255);
        const r = buf.data[i];
        const g = buf.data[i + 1];
        const b = buf.data[i + 2];
        // Not the marker, and not the all-zero a NaN write would leave.
        assert.ok(!(r === 255 && g === 0 && b === 255), `marker pixel at row ${py}`);
        assert.ok(!(r === 0 && g === 0 && b === 0), `NaN-ish pixel at row ${py}`);
      }
    }
  }
});

test('the first sea row is within 12 per channel of haze', () => {
  const cam = makeCam();
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0);
  drawSea(buf, cam, 0, ENV);
  for (let px = 0; px < 1280; px++) {
    const i = (py0 * 1280 + px) * 4;
    for (let c = 0; c < 3; c++) {
      const got = buf.data[i + c];
      assert.ok(
        Math.abs(got - ENV.haze[c]) <= 12,
        `channel ${c} at px ${px}: ${got}, expected within 12 of ${ENV.haze[c]}`,
      );
    }
  }
});

test('the picture at t = 0 differs from t = 1', () => {
  const cam = makeCam();
  const a = createBuffer(1280, 720);
  clear(a, 0, 0, 0);
  drawSea(a, cam, 0, ENV);
  const b = createBuffer(1280, 720);
  clear(b, 0, 0, 0);
  drawSea(b, cam, 1, ENV);
  let diff = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) {
      diff++;
    }
  }
  assert.ok(diff > 0, 'the sea does not move with time');
});

test('the same call twice gives identical bytes', () => {
  const cam = createCamera({ pos: [0, 6, -600], target: [30, 40, 0], fov: 40, width: 320, height: 180 });
  const a = createBuffer(320, 180);
  clear(a, 0, 0, 0);
  drawSea(a, cam, 3, ENV);
  const b = createBuffer(320, 180);
  clear(b, 0, 0, 0);
  drawSea(b, cam, 3, ENV);
  assert.deepEqual([...a.data], [...b.data]);
});

test('contrast is larger in the bottom row than 5 pixels below the horizon', () => {
  const cam = makeCam();
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0);
  drawSea(buf, cam, 0, ENV);
  const stdDev = (py) => {
    const vals = new Float64Array(1280);
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      vals[px] = (buf.data[i] + buf.data[i + 1] + buf.data[i + 2]) / 3;
    }
    let mean = 0;
    for (let px = 0; px < 1280; px++) mean += vals[px];
    mean /= 1280;
    let varSum = 0;
    for (let px = 0; px < 1280; px++) {
      const dv = vals[px] - mean;
      varSum += dv * dv;
    }
    return Math.sqrt(varSum / 1280);
  };
  const bottom = stdDev(719);
  const nearHorizon = stdDev(py0 + 5);
  assert.ok(bottom > nearHorizon, `bottom ${bottom} vs near horizon ${nearHorizon}`);
});

test('the middle distance is calm: 12 pixels below the horizon is smooth, the bottom row is not', () => {
  const cam = makeCam(); // 6 m above the sea
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  const stdDev = (buf, py) => {
    const vals = new Float64Array(1280);
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      vals[px] = (buf.data[i] + buf.data[i + 1] + buf.data[i + 2]) / 3;
    }
    let mean = 0;
    for (let px = 0; px < 1280; px++) mean += vals[px];
    mean /= 1280;
    let varSum = 0;
    for (let px = 0; px < 1280; px++) {
      const dv = vals[px] - mean;
      varSum += dv * dv;
    }
    return Math.sqrt(varSum / 1280);
  };
  // 12 pixels below the horizon: the wavelengths there cover only 1-2
  // pixels, so every wave must be faded out and the row is smooth. The
  // sun's glitter path is a wide bright band of its own in that row, so
  // it is switched off here to measure the wave stripes only.
  const calm = createBuffer(1280, 720);
  clear(calm, 0, 0, 0);
  drawSea(calm, cam, 0, { ...ENV, sunStrength: 0 });
  const mid = stdDev(calm, py0 + 12);
  assert.ok(mid < 6, `row ${py0 + 12} has std ${mid}, expected below 6`);
  // The bottom row is close water with the sun on: the big swells are
  // still fully shown, so the row is far from smooth.
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0);
  drawSea(buf, cam, 0, ENV);
  const bottom = stdDev(buf, 719);
  assert.ok(bottom > 10, `bottom row has std ${bottom}, expected above 10`);
});

test('sunStrength 0 versus 1 differs only by getting brighter', () => {
  const cam = createCamera({ pos: [0, 6, -600], target: [30, 40, 0], fov: 40, width: 320, height: 180 });
  const a = createBuffer(320, 180);
  clear(a, 0, 0, 0);
  drawSea(a, cam, 0, { ...ENV, sunStrength: 0 });
  const b = createBuffer(320, 180);
  clear(b, 0, 0, 0);
  drawSea(b, cam, 0, ENV);
  let brighter = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      assert.ok(b.data[i + c] >= a.data[i + c], `channel ${c} got darker`);
      if (b.data[i + c] > a.data[i + c]) brighter++;
    }
  }
  assert.ok(brighter > 0, 'the sun does nothing');
});

test('a 1280x720 call takes under 400 ms', () => {
  const cam = makeCam();
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0);
  const started = performance.now();
  drawSea(buf, cam, 0, ENV);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 400, `took ${elapsed.toFixed(1)} ms`);
});

test('a camera looking up (horizon below the screen) draws nothing and does not throw', () => {
  const cam = createCamera({ pos: [0, 6, -600], target: [0, 600, 0], fov: 40 });
  assert.ok(horizonY(cam) > 720);
  const buf = createBuffer(1280, 720);
  clear(buf, 12, 34, 56);
  const before = [...buf.data];
  drawSea(buf, cam, 0, ENV);
  assert.deepEqual([...buf.data], before);
});