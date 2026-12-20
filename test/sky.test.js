import test from 'node:test';
import assert from 'node:assert/strict';
import { duskAt, skyColor, horizonColor, sunGlow, SUN_DIR } from '../src/sky.js';
import { length } from '../src/vec3.js';

function brightness(c) {
  return c[0] + c[1] + c[2];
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