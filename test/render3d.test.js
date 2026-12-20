import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';

// A 64x64 camera at the origin looking down +z with fov 90: focal = 32.
function makeCam() {
  return createCamera({
    pos: [0, 0, 0],
    target: [0, 0, 1],
    width: 64,
    height: 64,
    fov: 90,
  });
}

// A quad in the x-y plane at the given z, wound so its normal is -z
// (facing the camera at the origin).
function quadAt(z, half, colour) {
  return {
    pts: [
      [-half, -half, z],
      [-half, half, z],
      [half, half, z],
      [half, -half, z],
    ],
    colour,
  };
}

test('a near face covers a far face whichever order they are passed in', () => {
  const cam = makeCam();
  const near = quadAt(10, 5, [255, 0, 0]); // covers screen [16,48) x [16,48)
  const far = quadAt(20, 20, [0, 0, 255]); // covers the whole buffer

  const bufA = createBuffer(64, 64);
  clear(bufA, 0, 0, 0);
  const drawnA = drawFaces(bufA, cam, [far, near]);
  assert.equal(drawnA, 2);

  const bufB = createBuffer(64, 64);
  clear(bufB, 0, 0, 0);
  const drawnB = drawFaces(bufB, cam, [near, far]);
  assert.equal(drawnB, 2);

  // Both orders give the same picture: the near (red) face on top.
  assert.deepEqual([...bufA.data], [...bufB.data]);
  const centre = (32 * 64 + 32) * 4;
  assert.deepEqual([...bufA.data.subarray(centre, centre + 4)], [255, 0, 0, 255]);
  // The far face still shows at the corners of the buffer.
  const corner = 0;
  assert.deepEqual([...bufA.data.subarray(corner, corner + 4)], [0, 0, 255, 255]);
});

test('a face pointing away is not drawn', () => {
  const cam = makeCam();
  // Wound the other way: normal +z, pointing away from the camera.
  const away = {
    pts: [
      [-5, -5, 10],
      [5, -5, 10],
      [5, 5, 10],
      [-5, 5, 10],
    ],
    colour: [255, 0, 0],
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const drawn = drawFaces(buf, cam, [away]);
  assert.equal(drawn, 0);
  for (let i = 0; i < buf.data.length; i += 4) {
    assert.deepEqual([...buf.data.subarray(i, i + 4)], [0, 0, 0, 255]);
  }
});

test('a face fully behind the camera is skipped', () => {
  const cam = makeCam();
  // At z = -10 with a +z normal it survives backface culling, but the
  // near-plane clip must remove it entirely.
  const behind = {
    pts: [
      [-5, -5, -10],
      [5, -5, -10],
      [5, 5, -10],
      [-5, 5, -10],
    ],
    colour: [255, 0, 0],
  };
  const buf = createBuffer(64, 64);
  clear(buf, 9, 9, 9);
  const drawn = drawFaces(buf, cam, [behind]);
  assert.equal(drawn, 0);
  for (let i = 0; i < buf.data.length; i += 4) {
    assert.deepEqual([...buf.data.subarray(i, i + 4)], [9, 9, 9, 255]);
  }
});

test('a face crossing the near plane draws some pixels and does not throw', () => {
  const cam = makeCam();
  // Two corners at z = -5 (behind), two at z = 10 (in front).
  const crossing = {
    pts: [
      [-2, -2, -5],
      [-2, 2, 10],
      [2, 2, 10],
      [2, -2, -5],
    ],
    colour: [200, 100, 50],
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const drawn = drawFaces(buf, cam, [crossing]);
  assert.equal(drawn, 1);
  let changed = 0;
  for (let i = 0; i < buf.data.length; i += 4) {
    if (buf.data[i] !== 0 || buf.data[i + 1] !== 0 || buf.data[i + 2] !== 0) changed++;
  }
  assert.ok(changed > 0, 'expected some pixels to be drawn');
});

test('shade is called and its colour is used', () => {
  const cam = makeCam();
  const face = quadAt(10, 5, [255, 0, 0]);
  const calls = [];
  const shade = (f, normal, centre, depth) => {
    calls.push({ f, normal, centre, depth });
    return [0, 255, 0];
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const drawn = drawFaces(buf, cam, [face], shade);
  assert.equal(drawn, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].f, face);
  assert.ok(Math.abs(calls[0].normal[2] + 1) < 1e-9, 'normal faces the camera');
  assert.ok(Math.abs(calls[0].centre[2] - 10) < 1e-9, 'centre is the face centre');
  assert.ok(Math.abs(calls[0].depth - 10) < 1e-9, 'depth is the camera depth');
  const centre = (32 * 64 + 32) * 4;
  assert.deepEqual([...buf.data.subarray(centre, centre + 4)], [0, 255, 0, 255]);
});