// T-012: soft ground shadows, light pools and the scene depth map.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear, getPixel } from '../src/buffer.js';
import { createCamera, screenRay, project } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { drawGroundFx, sceneDepth } from '../src/groundfx.js';
import { allModels, occluders } from '../src/models.js';

const W = 320;
const H = 128;
const GROUND_COL = [92, 128, 64];

// A flat test ground: one big quad at y = 0 tagged ground, seen from a
// raised camera looking down at it.
function flatScene() {
  const cam = createCamera({
    pos: [0, 50, -30],
    target: [0, 0, 0],
    fov: 50,
    width: W,
    height: H,
  });
  const ground = {
    pts: [[-300, 0, 300], [300, 0, 300], [300, 0, -300], [-300, 0, -300]],
    colour: GROUND_COL,
    ground: true,
  };
  return { cam, ground };
}

// Draws the flat scene into a fresh buffer with ids and returns them.
function drawFlat(ground) {
  const { cam } = flatScene();
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(W * H);
  drawFaces(buf, cam, [ground], null, ids);
  return { cam, buf, ids };
}

// The pixel that shows the world point [x, 0, z]; asserts it is on screen
// and covered by the ground face.
function pixelFor(cam, x, z) {
  const p = project(cam, [x, 0, z]);
  assert.ok(p !== null, `world point ${x},${z} is behind the camera`);
  const px = Math.floor(p.x);
  const py = Math.floor(p.y);
  assert.ok(px >= 0 && px < W && py >= 0 && py < H, `world point ${x},${z} is off screen`);
  return { px, py };
}

// The world point where the view ray through a pixel centre meets y = 0.
function groundPointAt(cam, px, py) {
  const D = screenRay(cam, px + 0.5, py + 0.5);
  const t = -cam.pos[1] / D[1];
  return [cam.pos[0] + D[0] * t, 0, cam.pos[2] + D[2] * t];
}

// A normalized horizontal [x, z] (vec3.normalize is for 3D vectors).
function normalize2([x, z]) {
  const l = Math.hypot(x, z);
  return [x / l, z / l];
}

test('a pixel right beside an occluder darkens by about ao', () => {
  const { cam, ground } = flatScene();
  const { buf, ids } = drawFlat(ground);
  const { px, py } = pixelFor(cam, 5, 0); // 0.5 m outside a radius 4.5 edge
  assert.equal(ids[py * W + px], 1, 'the pixel must show the ground');
  const before = getPixel(buf, px, py);
  assert.deepEqual(before, [...GROUND_COL, 255], 'the pixel must be plain ground');

  drawGroundFx(buf, cam, [ground], ids, {
    occluders: [{ pos: [0, 0], radius: 4.5 }],
    ao: 0.55,
  });
  const after = getPixel(buf, px, py);

  // The exact factor for this pixel's world point.
  const P = groundPointAt(cam, px, py);
  const g = Math.max(0, Math.hypot(P[0], P[2]) - 4.5);
  const light = 1 - 0.55 * Math.exp(-(g * g) / 36);
  for (let c = 0; c < 3; c++) {
    assert.ok(
      Math.abs(after[c] - before[c] * light) <= 1,
      `channel ${c}: ${after[c]} vs expected ${before[c] * light}`,
    );
  }
  // Coarse: the factor after/before is within 0.1 of (1 - ao).
  const factor = after[1] / before[1];
  assert.ok(Math.abs(factor - (1 - 0.55)) < 0.1, `factor ${factor} is not about ${1 - 0.55}`);
});

test('a pixel 40 m away from the occluder is unchanged', () => {
  const { cam, ground } = flatScene();
  const { buf, ids } = drawFlat(ground);
  const { px, py } = pixelFor(cam, 40, 0);
  assert.equal(ids[py * W + px], 1);
  const before = getPixel(buf, px, py);

  drawGroundFx(buf, cam, [ground], ids, {
    occluders: [{ pos: [0, 0], radius: 4.5 }],
    ao: 0.55,
  });
  const after = getPixel(buf, px, py);
  for (let c = 0; c < 3; c++) {
    assert.ok(Math.abs(after[c] - before[c]) <= 1, `channel ${c} changed by ${after[c] - before[c]}`);
  }
});

test('shadowDir makes the down-shadow pixel darker than up-shadow and side', () => {
  const { cam, ground } = flatScene();
  const { buf, ids } = drawFlat(ground);
  const occ = [{ pos: [0, 0], radius: 4.5 }];
  const fx = { occluders: occ, ao: 0.55, shadowDir: normalize2([1, 0]), shadowStrength: 0.5 };

  const spots = {
    down: pixelFor(cam, 20, 0), // 20 m along shadowDir
    up: pixelFor(cam, -20, 0), // 20 m against shadowDir
    side: pixelFor(cam, 0, 20), // 20 m to the side
  };
  const before = {};
  for (const k of Object.keys(spots)) before[k] = getPixel(buf, spots[k].px, spots[k].py);

  drawGroundFx(buf, cam, [ground], ids, fx);

  const after = {};
  for (const k of Object.keys(spots)) after[k] = getPixel(buf, spots[k].px, spots[k].py);
  // The down-shadow pixel must be clearly darker than the other two.
  assert.ok(after.down[1] < before.down[1], 'the down-shadow pixel darkened');
  assert.ok(after.down[1] < after.up[1] - 5, `down ${after.down[1]} vs up ${after.up[1]}`);
  assert.ok(after.down[1] < after.side[1] - 5, `down ${after.down[1]} vs side ${after.side[1]}`);
});

test('a point light brightens the ground under it and not 60 m away', () => {
  const { cam, ground } = flatScene();
  const { buf, ids } = drawFlat(ground);
  const point = { pos: [0, 3, 0], colour: [255, 180, 100], strength: 0.9, radius: 4 };
  const under = pixelFor(cam, 0, 0);
  const far = pixelFor(cam, 60, 0);
  const beforeUnder = getPixel(buf, under.px, under.py);
  const beforeFar = getPixel(buf, far.px, far.py);

  drawGroundFx(buf, cam, [ground], ids, { occluders: [], points: [point] });

  const afterUnder = getPixel(buf, under.px, under.py);
  const afterFar = getPixel(buf, far.px, far.py);
  assert.ok(afterUnder[1] - beforeUnder[1] >= 10, `under the light: ${afterUnder[1]} vs ${beforeUnder[1]}`);
  for (let c = 0; c < 3; c++) {
    assert.ok(Math.abs(afterFar[c] - beforeFar[c]) <= 1, `60 m away, channel ${c} changed`);
  }
});

test('non-ground faces, empty pixels and alpha are never changed', () => {
  const { cam, ground } = flatScene();
  // A wall that is not ground, standing between the camera and the ground.
  const wall = {
    pts: [[5, 0, -10], [-5, 0, -10], [-5, 10, -10], [5, 10, -10]],
    colour: [200, 40, 40],
  };
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(W * H);
  drawFaces(buf, cam, [ground, wall], null, ids);

  const wp = project(cam, [0, 5, -10]);
  const wpx = Math.floor(wp.x);
  const wpy = Math.floor(wp.y);
  assert.equal(ids[wpy * W + wpx], 2, 'the wall pixel must show the wall');
  const wallBefore = getPixel(buf, wpx, wpy);

  // An empty pixel: a ground pixel whose id we clear by hand.
  const ep = pixelFor(cam, 10, 0);
  ids[ep.py * W + ep.px] = 0;
  const emptyBefore = getPixel(buf, ep.px, ep.py);

  const alphaBefore = [];
  for (let i = 3; i < buf.data.length; i += 4) alphaBefore.push(buf.data[i]);

  drawGroundFx(buf, cam, [ground, wall], ids, {
    occluders: [{ pos: [0, 0], radius: 4.5 }],
    ao: 0.55,
  });

  assert.deepEqual(getPixel(buf, wpx, wpy), wallBefore, 'the wall pixel changed');
  assert.deepEqual(getPixel(buf, ep.px, ep.py), emptyBefore, 'the empty pixel changed');
  let i = 0;
  for (let j = 3; j < buf.data.length; j += 4) {
    assert.equal(buf.data[j], alphaBefore[i++], `alpha changed at byte ${j}`);
  }
});

test('the ground pass on the 1280x720 preview scene takes under 120 ms', () => {
  const cam = createCamera({ pos: [-60, 55, -150], target: [40, 28, -5], fov: 40 });
  const faces = allModels();
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(1280 * 720);
  drawFaces(buf, cam, faces, null, ids);
  const fx = {
    occluders: occluders(),
    shadowDir: normalize2([0.35, -1]),
    shadowStrength: 0.5,
  };
  const started = performance.now();
  drawGroundFx(buf, cam, faces, ids, fx);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 120, `took ${elapsed.toFixed(1)} ms, expected under 120 ms`);
});

test('the same call twice from the same start gives the same bytes', () => {
  const cam = createCamera({ pos: [-60, 55, -150], target: [40, 28, -5], fov: 40 });
  const faces = allModels();
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(1280 * 720);
  drawFaces(buf, cam, faces, null, ids);
  const fx = {
    occluders: occluders(),
    shadowDir: normalize2([0.35, -1]),
    shadowStrength: 0.5,
    points: [{ pos: [30, 30, 0], colour: [255, 180, 100], strength: 0.9, radius: 5 }],
  };
  const startBytes = [...buf.data];
  drawGroundFx(buf, cam, faces, ids, fx);
  const first = [...buf.data];
  // Back to the same start, then the same call again.
  const again = createBuffer(1280, 720);
  again.data.set(startBytes, 0);
  drawGroundFx(again, cam, faces, ids, fx);
  assert.deepEqual([...again.data], first, 'two runs from the same start differ');
});

// --- sceneDepth ---

test('sceneDepth on flat ground equals h / -D[1] per pixel ray', () => {
  const { cam, ground } = flatScene();
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(W * H);
  drawFaces(buf, cam, [ground], null, ids);
  const out = new Float32Array(W * H);
  const returned = sceneDepth(cam, [ground], ids, out);
  assert.equal(returned, out, 'sceneDepth returns out');
  for (const [x, z] of [[0, 0], [5, 0], [20, 0], [-20, 0], [0, 20], [40, 0]]) {
    const { px, py } = pixelFor(cam, x, z);
    assert.equal(ids[py * W + px], 1);
    const D = screenRay(cam, px + 0.5, py + 0.5);
    const expected = 50 / -D[1];
    const got = out[py * W + px];
    assert.ok(
      Math.abs(got - expected) / expected < 0.001,
      `at ${x},${z}: got ${got}, expected ${expected}`,
    );
  }
});

test('sceneDepth leaves empty pixels at Infinity', () => {
  const { cam, ground } = flatScene();
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(W * H);
  drawFaces(buf, cam, [ground], null, ids);
  // Clear two pixels by hand and leave the rest.
  const a = pixelFor(cam, 0, 0);
  const b = pixelFor(cam, 20, 0);
  ids[a.py * W + a.px] = 0;
  ids[b.py * W + b.px] = 0;
  const out = new Float32Array(W * H);
  sceneDepth(cam, [ground], ids, out);
  assert.ok(out[a.py * W + a.px] === Infinity);
  assert.ok(out[b.py * W + b.px] === Infinity);
  // Untouched ground pixels stay finite.
  const c = pixelFor(cam, 5, 0);
  assert.ok(Number.isFinite(out[c.py * W + c.px]));
  // An all-zero ids map gives all Infinity.
  const out2 = new Float32Array(W * H);
  sceneDepth(cam, [ground], new Uint16Array(W * H), out2);
  for (let i = 0; i < out2.length; i++) assert.ok(out2[i] === Infinity);
});

test('sceneDepth gives a nearer wall quad the nearer distance', () => {
  const { cam, ground } = flatScene();
  const wall = {
    pts: [[5, 0, -10], [-5, 0, -10], [-5, 10, -10], [5, 10, -10]],
    colour: [200, 40, 40],
  };
  const buf = createBuffer(W, H);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(W * H);
  drawFaces(buf, cam, [ground, wall], null, ids);
  const out = new Float32Array(W * H);
  sceneDepth(cam, [ground, wall], ids, out);

  const wp = project(cam, [0, 5, -10]);
  const px = Math.floor(wp.x);
  const py = Math.floor(wp.y);
  assert.equal(ids[py * W + px], 2, 'the pixel must show the wall');
  const D = screenRay(cam, px + 0.5, py + 0.5);
  // The wall plane is z = -10 with normal [0, 0, -1]: t = 20 / D[2].
  const wallDepth = 20 / D[2];
  const groundDepth = 50 / -D[1];
  assert.ok(wallDepth < groundDepth, 'sanity: the wall is nearer than the ground');
  const got = out[py * W + px];
  assert.ok(
    Math.abs(got - wallDepth) / wallDepth < 0.01,
    `got ${got}, expected the wall distance ${wallDepth}`,
  );
  assert.ok(got < groundDepth, `got ${got}, expected it below the ground depth ${groundDepth}`);
});

test('sceneDepth on the 2560x1440 preview scene takes under 120 ms', () => {
  const cam = createCamera({ pos: [-60, 55, -150], target: [40, 28, -5], fov: 40 });
  const faces = allModels();
  const buf = createBuffer(2560, 1440);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(2560 * 1440);
  drawFaces(buf, cam, faces, null, ids);
  const out = new Float32Array(2560 * 1440);
  const started = performance.now();
  sceneDepth(cam, faces, ids, out);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 120, `took ${elapsed.toFixed(1)} ms, expected under 120 ms`);
});