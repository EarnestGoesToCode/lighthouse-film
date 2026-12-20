import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { faceNormal, faceCentre } from '../src/mesh.js';
import { dot, sub } from '../src/vec3.js';
import {
  heightAt,
  headland,
  LIGHTHOUSE_POS,
  LAMP_POS,
  lighthouse,
  HOUSE_SITES,
  houses,
  allModels,
} from '../src/models.js';

test('houses have exactly 9 window faces, 3 per house tag', () => {
  const windows = houses().filter((f) => f.light !== undefined);
  assert.equal(windows.length, 9);
  for (const tag of ['house0', 'house1', 'house2']) {
    assert.equal(windows.filter((f) => f.light === tag).length, 3);
  }
});

test('every window normal points away from its house centre', () => {
  for (const f of houses().filter((f) => f.light !== undefined)) {
    const hi = Number(f.light.slice(5));
    const [x, z] = HOUSE_SITES[hi];
    const centre = [x, heightAt(x, z), z];
    const away = dot(faceNormal(f), sub(faceCentre(f), centre));
    assert.ok(away > 0, `window ${f.light} normal points inward`);
  }
});

test('lantern faces carry light lamp and a glow colour', () => {
  const lamp = lighthouse().filter((f) => f.light === 'lamp');
  assert.equal(lamp.length, 16);
  for (const f of lamp) {
    assert.deepEqual(f.glowColour, [255, 236, 170]);
  }
});

test('heightAt(30, 0) is between 18 and 32', () => {
  const h = heightAt(30, 0);
  assert.ok(h >= 18 && h <= 32, `heightAt(30, 0) = ${h}`);
});

test('heightAt is 0 at sea points', () => {
  assert.equal(heightAt(-300, 0), 0);
  assert.equal(heightAt(0, -200), 0);
});

test('heightAt never returns a negative number or NaN on a sample grid', () => {
  for (let x = -300; x <= 600; x += 10) {
    for (let z = -200; z <= 300; z += 10) {
      const h = heightAt(x, z);
      assert.ok(Number.isFinite(h), `heightAt(${x}, ${z}) is not finite`);
      assert.ok(h >= 0, `heightAt(${x}, ${z}) = ${h} is negative`);
    }
  }
});

test('allModels() gives the same result twice', () => {
  assert.deepEqual(allModels(), allModels());
});

test('allModels() has fewer than 4000 faces', () => {
  const faces = allModels();
  assert.ok(faces.length < 4000, `${faces.length} faces`);
  // The individual builders agree with the concatenation.
  assert.equal(faces.length, headland().length + lighthouse().length + houses().length);
});

test('no headland face with mean height below 8 m has green as its largest channel', () => {
  for (const f of headland()) {
    const mean = (f.pts[0][1] + f.pts[1][1] + f.pts[2][1]) / 3;
    if (mean < 8) {
      const [r, g, b] = f.colour;
      assert.ok(
        !(g > r && g > b),
        `face with mean height ${mean} has green largest: ${f.colour}`,
      );
    }
  }
});

test('every lighthouse point is at or above LIGHTHOUSE_POS[1] - 1', () => {
  const floor = LIGHTHOUSE_POS[1] - 1;
  for (const f of lighthouse()) {
    for (const p of f.pts) {
      assert.ok(p[1] >= floor, `point y=${p[1]} is below ${floor}`);
    }
  }
  // LAMP_POS sits above the ground too.
  assert.ok(LAMP_POS[1] >= floor);
});

test('drawing allModels() at 1280x720 takes under 300 ms', () => {
  const cam = createCamera({ pos: [0, 6, -600], target: [30, 40, 0], fov: 40 });
  const buf = createBuffer(1280, 720);
  clear(buf, 96, 110, 140);
  const started = performance.now();
  const drawn = drawFaces(buf, cam, allModels());
  const elapsed = performance.now() - started;
  assert.ok(drawn > 0);
  assert.ok(elapsed < 300, `took ${elapsed.toFixed(1)} ms, expected under 300 ms`);
});