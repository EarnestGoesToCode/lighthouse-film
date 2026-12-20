import test from 'node:test';
import assert from 'node:assert/strict';
import {
  duskAt,
  skyColor,
  horizonColor,
  sunGlow,
  sunDirAt,
  drawSky,
  SUN_DIR,
} from '../src/sky.js';
import { length } from '../src/vec3.js';
import { createBuffer } from '../src/buffer.js';
import { createCamera, horizonY } from '../src/camera.js';

function brightness(c) {
  return c[0] + c[1] + c[2];
}

// A camera like the film's: 6 m up, looking towards the lighthouse, with
// the sun's compass direction in view.
function skyCam() {
  return createCamera({ pos: [0, 6, -600], target: [30, 40, 0], fov: 40 });
}

test('duskAt runs 0..1 and never decreases', () => {
  assert.equal(duskAt(0), 0);
  assert.equal(duskAt(899), 1);
  let prev = duskAt(0);
  for (let f = 1; f < 900; f++) {
    const d = duskAt(f);
    assert.ok(d >= prev, `duskAt decreased at frame ${f}`);
    assert.ok(d >= 0 && d <= 1, `duskAt(${f}) = ${d} out of range`);
    prev = d;
  }
});

test('the horizon is brighter than the top at every dusk', () => {
  for (const dusk of [0, 0.5, 1]) {
    assert.ok(
      brightness(skyColor(dusk, 0)) > brightness(skyColor(dusk, 1)),
      `horizon not brighter than top at dusk ${dusk}`
    );
  }
});

test('sky at dusk 1 is darker than at dusk 0', () => {
  for (const e of [0, 0.25, 0.5, 1]) {
    assert.ok(
      brightness(skyColor(1, e)) < brightness(skyColor(0, e)),
      `dusk 1 not darker at elevation ${e}`
    );
  }
});

test('horizonColor is skyColor at elevation 0', () => {
  assert.deepEqual(horizonColor(0.3), skyColor(0.3, 0));
});

test('SUN_DIR is a normalized vector', () => {
  assert.ok(Math.abs(length(SUN_DIR) - 1) < 1e-9);
});

test('sunGlow is 0 for dusk >= 0.6 and for gdot <= 0', () => {
  assert.equal(sunGlow(1, 0.5, 0.6), 0);
  assert.equal(sunGlow(1, 0, 0.7), 0);
  assert.equal(sunGlow(0.9, 0.1, 1), 0);
  assert.equal(sunGlow(0, 0.2, 0), 0);
  assert.equal(sunGlow(-0.5, 0.2, 0), 0);
  // while the sun is up it is positive around the sun direction
  assert.ok(sunGlow(1, 0, 0) > 0);
});

test('sunDirAt is a unit vector at dusk 0, 0.2, 0.5 and 1', () => {
  for (const dusk of [0, 0.2, 0.5, 1]) {
    const v = sunDirAt(dusk);
    assert.ok(
      Math.abs(length(v) - 1) < 1e-9,
      `sunDirAt(${dusk}) has length ${length(v)}`,
    );
  }
});

test('the sun is above the horizon at dusk 0 and below it at dusk 0.4', () => {
  assert.ok(sunDirAt(0)[1] > 0, 'sun not above the horizon at dusk 0');
  assert.ok(sunDirAt(0.4)[1] < 0, 'sun not below the horizon at dusk 0.4');
});

test('SUN_DIR equals sunDirAt(0)', () => {
  assert.deepEqual(SUN_DIR, sunDirAt(0));
});

test('the sun keeps its compass direction at every dusk', () => {
  for (const dusk of [0, 0.13, 0.27, 0.4, 0.55, 0.8, 1]) {
    const v = sunDirAt(dusk);
    const ratio = v[0] / v[2];
    assert.ok(
      Math.abs(ratio + 0.35) < 1e-12,
      `x/z at dusk ${dusk} is ${ratio}, expected -0.35`,
    );
  }
});

test('at dusk 0 the sun is small: fewer than 6000 pixels brighter than 250 in all channels', () => {
  const buf = createBuffer(1280, 720);
  drawSky(buf, skyCam(), 0);
  let n = 0;
  for (let i = 0; i < buf.data.length; i += 4) {
    if (buf.data[i] > 250 && buf.data[i + 1] > 250 && buf.data[i + 2] > 250) {
      n++;
    }
  }
  assert.ok(n < 6000, `${n} pixels are brighter than 250 in all channels`);
});

test('at dusk 0.45 the disc has set: the brightest sky pixel is just above the horizon', () => {
  const cam = skyCam();
  const buf = createBuffer(1280, 720);
  drawSky(buf, cam, 0.45);
  const skyBottom = Math.min(720, Math.max(0, Math.ceil(horizonY(cam))));
  assert.ok(skyBottom > 0, 'the horizon is off the screen');
  let best = -1;
  let bestRow = -1;
  for (let py = 0; py < skyBottom; py++) {
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      const sum = buf.data[i] + buf.data[i + 1] + buf.data[i + 2];
      if (sum > best) {
        best = sum;
        bestRow = py;
      }
    }
  }
  assert.equal(
    bestRow,
    skyBottom - 1,
    `brightest sky row is ${bestRow}, expected ${skyBottom - 1}`,
  );
});