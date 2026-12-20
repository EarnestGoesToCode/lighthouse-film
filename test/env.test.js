import test from 'node:test';
import assert from 'node:assert/strict';
import { envAt } from '../src/env.js';
import { duskAt, horizonColor } from '../src/sky.js';
import { LAMP_POS } from '../src/models.js';

// A colour is three finite numbers.
function isColour(c) {
  return (
    Array.isArray(c) &&
    c.length === 3 &&
    c.every((v) => typeof v === 'number' && Number.isFinite(v))
  );
}

// Every colour the environment hands out, for a frame.
function allColours(env) {
  const colours = [
    env.sea.deep,
    env.sea.haze,
    env.sea.sunColour,
    env.shade.sunColour,
    env.shade.skyTop,
    env.shade.seaBounce,
    env.shade.haze,
  ];
  for (const p of env.shade.points) colours.push(p.colour);
  return colours;
}

test('envAt(0): the sun is full and only the (unlit) lamp is a point light', () => {
  const env = envAt(0);
  assert.equal(env.sea.sunStrength, 1, 'sea.sunStrength at frame 0');
  assert.equal(env.shade.points.length, 1, 'points at frame 0');
  const lamp = env.shade.points[0];
  assert.deepEqual(lamp.pos, LAMP_POS, 'the only point is the lamp');
  assert.equal(lamp.strength, 0, 'the lamp light is off at frame 0');
});

test('envAt(899): the sun is gone, all lights are on, 10 point lights', () => {
  const env = envAt(899);
  assert.equal(env.sea.sunStrength, 0, 'sea.sunStrength at frame 899');
  assert.equal(env.shade.points.length, 10, 'points at frame 899');
  assert.equal(env.lights.lamp, 1, 'lights.lamp at frame 899');
  assert.equal(env.lights.house0, 1, 'lights.house0 at frame 899');
  assert.equal(env.lights.house1, 1, 'lights.house1 at frame 899');
  assert.equal(env.lights.house2, 1, 'lights.house2 at frame 899');
});

test('sea.sky(0) equals horizonColor(dusk)', () => {
  const frame = 450;
  const env = envAt(frame);
  const expected = horizonColor(duskAt(frame));
  const got = env.sea.sky(0);
  assert.ok(isColour(got), 'sea.sky(0) is not a colour');
  for (let c = 0; c < 3; c++) {
    assert.ok(
      Math.abs(got[c] - expected[c]) < 1e-9,
      `sea.sky(0)[${c}] is ${got[c]}, expected ${expected[c]}`
    );
  }
});

test('every colour in the environment is three finite numbers', () => {
  for (const frame of [0, 100, 450, 899]) {
    const env = envAt(frame);
    const colours = allColours(env);
    for (const c of colours) {
      assert.ok(
        isColour(c),
        `frame ${frame}: colour ${JSON.stringify(c)} is not three finite numbers`
      );
    }
  }
});