import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuffer } from '../src/buffer.js';
import { project, horizonY } from '../src/camera.js';
import { cameraAt } from '../src/timeline.js';
import { renderFrame, renderLayers, WIDTH, HEIGHT } from '../src/scene.js';
import { drawSky, duskAt } from '../src/sky.js';
import { windowCentres, LAMP_POS, LIGHTHOUSE_POS, heightAt } from '../src/models.js';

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
  // T-018 moved this hash anyway: the bloom numbers (threshold 215,
  // amount 0.42) are global and the sky at frame 0 is bright. T-024 moved
  // it again: the clouds are part of the sky and are drawn on every path,
  // models:false included. The hash below was re-measured on this branch
  // after T-024 and is stable across two renders.
  const buf = createBuffer(WIDTH, HEIGHT);
  renderLayers(buf, 0, { models: false });
  assert.equal(
    bytesHash(buf.data),
    0xf34622dd,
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
  // a byte. T-018 moved this hash: the bloom numbers (threshold 215,
  // amount 0.42) are global, so they move this frame too. T-020 moved it
  // again: the surf runs inside the models pass, and this frame draws the
  // models. T-022 moved it again: the rock pass runs inside the models
  // pass too. T-024 moved it again: the clouds are part of the sky and
  // are drawn on every path, beam:false included. T-023 moved it again:
  // the rock detail now fades with distance, so the headland bytes differ
  // from the pre-fade frame. The hash below was re-measured on this
  // branch after T-023 and is stable across two renders.
  const buf = createBuffer(WIDTH, HEIGHT);
  renderLayers(buf, 895, { beam: false });
  assert.equal(
    bytesHash(buf.data),
    0x7ce6ce09,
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

// --- T-018: the tame flare ---

// The saturated pixels of a frame — at least 250 in all three channels —
// as their count and their bounding box.
function saturatedPixels(buf) {
  let n = 0;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let y = 0; y < buf.height; y++) {
    for (let x = 0; x < buf.width; x++) {
      const i = (y * buf.width + x) * 4;
      if (
        buf.data[i] >= 250 &&
        buf.data[i + 1] >= 250 &&
        buf.data[i + 2] >= 250
      ) {
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return { n, x0, x1, y0, y1 };
}

test('frame 895: the flare is real but no longer a ball', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 895);
  const { n } = saturatedPixels(buf);
  const frac = n / (WIDTH * HEIGHT);
  assert.ok(
    frac > 0.0005,
    `only ${n} saturated pixels at frame 895 (${frac} of the frame): no flare`
  );
  assert.ok(
    frac < 0.025,
    `${n} saturated pixels at frame 895 (${frac} of the frame): still a ball`
  );
});

test('frame 895: the saturated pixels stay within 45% of the frame', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 895);
  const { n, x0, x1, y0, y1 } = saturatedPixels(buf);
  assert.ok(n > 0, 'no saturated pixels at frame 895');
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  assert.ok(w < 0.45 * WIDTH, `the flare is ${w} px wide, expected under ${0.45 * WIDTH}`);
  assert.ok(h < 0.45 * HEIGHT, `the flare is ${h} px tall, expected under ${0.45 * HEIGHT}`);
});

test('frame 895: the dark tower still stands in the glow', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 895);
  // The rows between the lamp and the clifftop, from the scene itself.
  const cam = cameraAt(895, WIDTH, HEIGHT);
  const lamp = project(cam, LAMP_POS);
  const base = project(cam, LIGHTHOUSE_POS);
  assert.ok(lamp !== null && base !== null, 'the lighthouse is behind the camera');
  const rowA = Math.round(lamp.y);
  const rowB = Math.round(base.y);
  const rowTop = Math.min(rowA, rowB);
  const rowBottom = Math.max(rowA, rowB);
  let dark = false;
  for (let y = rowTop; y <= rowBottom; y++) {
    const i = (y * WIDTH + 640) * 4;
    if (buf.data[i] < 110 && buf.data[i + 1] < 110 && buf.data[i + 2] < 110) {
      dark = true;
      break;
    }
  }
  assert.ok(
    dark,
    `no pixel darker than 110 in column x=640 between rows ${rowTop} and ${rowBottom}: the tower is gone`
  );
});

test('frame 300 (the beam points away) is pinned by its bytes', () => {
  // The ticket asks for this frame to be byte-identical to the frame
  // before the change, on the grounds that facing is 0 here, so the lamp
  // glow numbers do not move. The bloom change is global, though, and it
  // moves this frame too: 163487 pixels differ from the pre-change frame,
  // whose hash was 0x4ca486d2. The spec numbers stay; this pin is the
  // post-change frame, so the regression guard still guards. T-020 moved
  // it again: the surf runs inside the models pass and draws on this frame.
  // T-022 moved it again: the rock pass runs inside the models pass and
  // draws on this frame too. T-024 moved it again: the clouds are part of
  // the sky and are drawn on every path. T-023 moved it again: the rock
  // detail now fades with distance, so the headland bytes differ from the
  // pre-fade frame. The hash below was re-measured on this branch after
  // T-023 and is stable across two renders.
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 300);
  assert.equal(bytesHash(buf.data), 0xdf17087f, 'frame 300 changed');
});

// --- T-020: the surf in the frame ---

test('frame 700 with models:false is byte-identical to before this change', () => {
  // The surf runs only inside the models pass, so switching the models off
  // must not move a byte. T-024 moved this hash: the clouds are part of
  // the sky and are drawn on every path, models:false included. The hash
  // below was re-measured on this branch after T-024 and is stable across
  // two renders.
  const buf = createBuffer(WIDTH, HEIGHT);
  renderLayers(buf, 700, { models: false });
  assert.equal(
    bytesHash(buf.data),
    0xed6c1a0b,
    'the models:false path changed'
  );
});

test('frame 200: the models pass differs from models:false at the waterline', () => {
  // The surf is foam where the rock meets the sea, so the two frames must
  // differ in the rows around the waterline. The waterline is a point on
  // the sea plane at the foot of the headland, below the lighthouse.
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 200, {});
  renderLayers(b, 200, { models: false });
  const cam = cameraAt(200, WIDTH, HEIGHT);
  const wl = project(cam, [30, 0, -66]);
  assert.ok(wl !== null, 'the waterline is behind the camera');
  const wlRow = Math.round(wl.y);
  const y0 = Math.max(0, wlRow - 60);
  const y1 = Math.min(HEIGHT - 1, wlRow + 60);
  let n = 0;
  for (let y = y0; y <= y1; y++) {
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
    n > 0,
    `no pixel differs near the waterline (row ${wlRow}) at frame 200`
  );
});

test('frame 200 rendered twice with renderLayers gives identical bytes', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 200);
  renderLayers(b, 200);
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 200 differs between two runs'
  );
});

test('frame 200 at 1280x720 renders in under 1 second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderLayers(buf, 200);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `frame 200 took ${elapsed} ms`);
});

// --- T-022: the rock detail in the frame ---

test('frame 300 with models:false is byte-identical to before this change', () => {
  // The rock pass runs only inside the models pass, so switching the models
  // off must not move a byte. T-024 moved this hash: the clouds are part of
  // the sky and are drawn on every path, models:false included. The hash
  // below was re-measured on this branch after T-024 and is stable across
  // two renders.
  const buf = createBuffer(WIDTH, HEIGHT);
  renderLayers(buf, 300, { models: false });
  assert.equal(
    bytesHash(buf.data),
    0xe8c0a73e,
    'the models:false path changed'
  );
});

test('frame 300: the models pass differs from models:false on the cliff face', () => {
  // The cliff is the steep ground at the coast. Three points on the front
  // and left cliff faces (z = -58 and x = -100, where heightAt climbs from
  // the sea to the top), projected into the frame: the rows around each
  // point must differ once the models are drawn.
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 300, {});
  renderLayers(b, 300, { models: false });
  const cam = cameraAt(300, WIDTH, HEIGHT);
  const probes = [
    [-20, heightAt(-20, -58), -58],
    [10, heightAt(10, -58), -58],
    [-100, heightAt(-100, -20), -20],
  ];
  for (const p of probes) {
    const pr = project(cam, p);
    assert.ok(
      pr !== null,
      `the cliff point [${p}] is behind the camera at frame 300`
    );
    const row = Math.round(pr.y);
    const y0 = Math.max(0, row - 8);
    const y1 = Math.min(HEIGHT - 1, row + 8);
    let n = 0;
    for (let y = y0; y <= y1; y++) {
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
      n > 0,
      `no pixel differs on the cliff rows around y = ${row} (point [${p}])`
    );
  }
});

test('frame 300 rendered twice with renderLayers gives identical bytes', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 300);
  renderLayers(b, 300);
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 300 differs between two runs'
  );
});

test('frame 300 at 1280x720 renders in under 1 second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderLayers(buf, 300);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `frame 300 took ${elapsed} ms`);
});

// --- T-024: the clouds in the frame ---

test('frame 60: the sky carries clouds the pre-change frame did not have', () => {
  // The clouds are the only new pass and they are part of the sky, so a
  // sky row well above the horizon differs from the same frame drawn with
  // drawSky alone, which is what the frame looked like before this ticket.
  const cam = cameraAt(60, WIDTH, HEIGHT);
  const withClouds = createBuffer(WIDTH, HEIGHT);
  renderLayers(withClouds, 60, { models: false, beam: false, post: false });
  const skyOnly = createBuffer(WIDTH, HEIGHT);
  drawSky(skyOnly, cam, duskAt(60));
  const row = Math.ceil(horizonY(cam)) - 60; // well above the horizon
  assert.ok(row >= 0, `the probe row ${row} is off the top of the frame`);
  let n = 0;
  for (let x = 0; x < WIDTH; x++) {
    const i = (row * WIDTH + x) * 4;
    if (
      withClouds.data[i] !== skyOnly.data[i] ||
      withClouds.data[i + 1] !== skyOnly.data[i + 1] ||
      withClouds.data[i + 2] !== skyOnly.data[i + 2]
    ) {
      n++;
    }
  }
  assert.ok(
    n > 0,
    `no cloud pixel in the sky row ${row} at frame 60: the clouds are not in the frame`
  );
});

test('frame 60 rendered twice with renderLayers gives identical bytes', () => {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, 60);
  renderLayers(b, 60);
  assert.ok(
    Buffer.from(a.data).equals(Buffer.from(b.data)),
    'frame 60 differs between two runs'
  );
});

test('frame 60 at 1280x720 renders in under 1 second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderLayers(buf, 60);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `frame 60 took ${elapsed} ms`);
});