import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuffer } from '../src/buffer.js';
import { project, horizonY } from '../src/camera.js';
import { cameraAt } from '../src/timeline.js';
import { renderFrame, renderLayers, WIDTH, HEIGHT } from '../src/scene.js';
import { windowCentres } from '../src/models.js';

// How many pixels differ (by any RGB byte) between two buffers.
function differingPixels(a, b) {
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (
      a.data[i] !== b.data[i] ||
      a.data[i + 1] !== b.data[i + 1] ||
      a.data[i + 2] !== b.data[i + 2]
    ) {
      n++;
    }
  }
  return n;
}

// A small deterministic hash over the bytes (FNV-1a, 32 bit).
function bytesHash(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function meanBrightness(buf) {
  let sum = 0;
  for (let i = 0; i < buf.data.length; i += 4) {
    sum += buf.data[i] + buf.data[i + 1] + buf.data[i + 2];
  }
  return sum / (buf.width * buf.height);
}

// The windows whose normal faces -z: the two on each house's front wall.
const FRONT_WINDOWS = windowCentres().filter((w) => w.normal[2] < -0.5);

test('frame 300 rendered twice gives identical bytes', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderFrame(a, 300);
  renderFrame(b, 300);
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 300 differs between two runs'
  );
});

test('every alpha byte is 255 in frames 0 and 899', () => {
  for (const frame of [0, 899]) {
    const buf = createBuffer(WIDTH, HEIGHT);
    renderFrame(buf, frame);
    for (let i = 3; i < buf.data.length; i += 4) {
      assert.equal(buf.data[i], 255, `alpha at frame ${frame}, byte ${i}`);
    }
  }
});

test('frames 0, 450 and 899 each render in under 900 ms', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  for (const frame of [0, 450, 899]) {
    const started = performance.now();
    renderFrame(buf, frame);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 900, `frame ${frame} took ${elapsed} ms`);
  }
});

test('frames 0 and 899 differ', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderFrame(a, 0);
  renderFrame(b, 899);
  assert.ok(
    !Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 0 and frame 899 are identical'
  );
});

test('models on vs off differ in more than 5000 pixels at frame 0', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 0, { models: false, beam: false, post: false });
  renderLayers(b, 0, { models: true, beam: false, post: false });
  const n = differingPixels(a, b);
  assert.ok(n > 5000, `only ${n} pixels differ at frame 0`);
});

test('models on vs off differ in more than 40000 pixels at frame 899', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 899, { models: false, beam: false, post: false });
  renderLayers(b, 899, { models: true, beam: false, post: false });
  const n = differingPixels(a, b);
  assert.ok(n > 40000, `only ${n} pixels differ at frame 899`);
});

test('frame 100 (lamp off): beam on and off give identical bytes', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 100, { beam: true });
  renderLayers(b, 100, { beam: false });
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'the beam step changed something at frame 100'
  );
});

test('frame 899: the beam version is brighter and differs in 200000+ pixels', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 899, { beam: false });
  renderLayers(b, 899, {});
  const n = differingPixels(a, b);
  assert.ok(n > 200000, `only ${n} pixels differ at frame 899`);
  assert.ok(
    meanBrightness(b) > meanBrightness(a),
    `beam version not brighter on average: ${meanBrightness(b)} vs ${meanBrightness(a)}`
  );
});

test('front window centres are warm at frame 899, dark at frame 100', () => {
  assert.ok(FRONT_WINDOWS.length > 0, 'no front windows found');
  for (const frame of [100, 899]) {
    const buf = createBuffer(WIDTH, HEIGHT);
    renderLayers(buf, frame, { beam: false, post: false });
    const cam = cameraAt(frame, WIDTH, HEIGHT);
    for (const w of FRONT_WINDOWS) {
      const p = project(cam, w.pos);
      assert.ok(p !== null, `window at ${JSON.stringify(w.pos)} is behind the camera`);
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      assert.ok(
        x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT,
        `window projects outside the frame at frame ${frame}`
      );
      const i = (y * WIDTH + x) * 4;
      const r = buf.data[i];
      const b = buf.data[i + 2];
      if (frame === 899) {
        assert.ok(r > 150, `window at (${x}, ${y}) is not warm: r = ${r}`);
        assert.ok(r > b + 40, `window at (${x}, ${y}) is not warm: r = ${r}, b = ${b}`);
      } else {
        assert.ok(r < 110, `window at (${x}, ${y}) is not dark: r = ${r}`);
      }
    }
  }
});

test('post never makes the centre pixel darker than no post', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 899, { post: false });
  renderLayers(b, 899, { post: true });
  const i = (360 * WIDTH + 640) * 4; // the centre pixel
  for (let c = 0; c < 3; c++) {
    assert.ok(
      b.data[i + c] >= a.data[i + c],
      `centre channel ${c} got darker with post: ${a.data[i + c]} -> ${b.data[i + c]}`
    );
  }
});

test('a 320x180 buffer renders without throwing', () => {
  const buf = createBuffer(320, 180);
  renderFrame(buf, 300);
  for (let i = 3; i < buf.data.length; i += 4) {
    assert.equal(buf.data[i], 255);
  }
});

// --- T-015: the kept arrays, the unchanged models:false path ---

test('frame 0 with models:false is byte-identical to before this ticket', () => {
  // Frame 0 is the one frame where this ticket cannot change a byte:
  // dusk 0 makes sunDirAt(dusk) the very vector SUN_DIR was, the beam
  // strength is 0 so facing is 0 and flare(0) is the drawGlow default,
  // and with models off there is no ground pass, no ids and no depth.
  // The hash was measured on the code before this ticket.
  const buf = createBuffer(WIDTH, HEIGHT);
  renderLayers(buf, 0, { models: false });
  assert.equal(
    bytesHash(buf.data),
    0x8b3b43b3,
    'the models:false path changed'
  );
});

test('frame 700 rendered twice gives identical bytes', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderFrame(a, 700);
  renderFrame(b, 700);
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 700 differs between two runs'
  );
});

test('nothing leaks between frames: 450 then 700 matches 700 alone', async () => {
  // Two fresh copies of the module, so each starts with empty kept arrays.
  const after450 = await import('../src/scene.js?leak-450');
  const alone = await import('../src/scene.js?leak-alone');
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  after450.renderFrame(a, 450);
  after450.renderFrame(a, 700);
  alone.renderFrame(b, 700);
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 700 differs after frame 450 was rendered first'
  );
});

// --- T-017: the beam's light on the water ---

test('frame 895 with beam:false is byte-identical to before this ticket', () => {
  // The glint is part of the beam: switching the beam off must not change
  // a byte. The hash was measured on the code before this ticket.
  const buf = createBuffer(WIDTH, HEIGHT);
  renderLayers(buf, 895, { beam: false });
  assert.equal(
    bytesHash(buf.data),
    0x9bcd2926,
    'the beam:false path changed'
  );
});

test('frame 895: the water lights up below the horizon, not only under the shaft', () => {
  // The beam swings in towards the camera, so a glitter path runs in
  // towards the viewer: sea pixels well below the horizon differ, far from
  // where the shaft is drawn.
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 895);
  renderLayers(b, 895, { beam: false });
  const cam = cameraAt(895, WIDTH, HEIGHT);
  const py0 = Math.ceil(horizonY(cam)) + 100;
  let n = 0;
  for (let y = py0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = (y * WIDTH + x) * 4;
      if (
        a.data[i] !== b.data[i] ||
        a.data[i + 1] !== b.data[i + 1] ||
        a.data[i + 2] !== b.data[i + 2]
      ) {
        n++;
      }
    }
  }
  assert.ok(
    n > 5000,
    `only ${n} sea pixels well below the horizon differ at frame 895`
  );
});

test('frame 895 rendered twice gives identical bytes', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 895);
  renderLayers(b, 895);
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 895 differs between two runs'
  );
});

test('frame 895 at 1280x720 renders in under 1 second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderLayers(buf, 895);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `frame 895 took ${elapsed} ms`);
});