import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera } from '../src/camera.js';
import { normalize } from '../src/vec3.js';
import { drawBeam, drawGlow, beamFacing } from '../src/beam.js';

// A camera looking straight along +z from 400 m out, with the lamp dead
// ahead at the same height: the lamp projects to the middle of the screen
// and a beam along +x projects to a horizontal band.
function sideCam() {
  return createCamera({ pos: [0, 30, -400], target: [0, 30, 0], fov: 40 });
}

test('drawBeam and drawGlow never make a channel darker and never change alpha', () => {
  const cam = sideCam();
  const lamp = [0, 30, 0];
  const beamOpts = { lamp, dir: normalize([1, 0, 0.3]), strength: 1 };
  // The same beam pointed at the camera: the worst case, it saturates.
  // A camera low under the lamp keeps this from being degenerate.
  const lowCam = createCamera({ pos: [0, 8, -400], target: [0, 8, 0], fov: 40 });
  const atCamOpts = { lamp: [0, 30, 0], dir: [0, 0, -1], strength: 1 };
  const glowOpts = { strength: 1, radius: 40 };
  for (const base of [
    [100, 100, 100, 200], // mid grey, alpha 200 must survive
    [255, 255, 255, 255], // already saturated
  ]) {
    const buf = createBuffer(1280, 720);
    clear(buf, base[0], base[1], base[2], base[3]);
    const before = [...buf.data];
    drawBeam(buf, cam, beamOpts);
    drawBeam(buf, lowCam, atCamOpts);
    drawGlow(buf, cam, [10, 35, -50], glowOpts);
    for (let i = 0; i < buf.data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        assert.ok(
          buf.data[i + c] >= before[i + c],
          `channel ${c} at pixel ${i / 4} got darker`,
        );
      }
      assert.equal(buf.data[i + 3], before[i + 3], 'alpha changed');
    }
  }
});

test('strength 0 or less changes nothing', () => {
  const cam = sideCam();
  const buf = createBuffer(640, 360);
  clear(buf, 40, 60, 80, 255);
  const before = [...buf.data];
  for (const strength of [0, -1]) {
    drawBeam(buf, cam, { lamp: [0, 30, 0], dir: [1, 0, 0], strength });
    drawGlow(buf, cam, [0, 30, 0], { strength });
  }
  assert.deepEqual([...buf.data], before);
});

test('a beam pointing sideways lights a horizontal band', () => {
  const cam = sideCam();
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0, 255);
  drawBeam(buf, cam, { lamp: [0, 30, 0], dir: [1, 0, 0], strength: 1 });
  const bright = (px, py) => {
    const i = (py * 1280 + px) * 4;
    return buf.data[i] + buf.data[i + 1] + buf.data[i + 2];
  };
  // The lamp projects to (640, 360) and the beam is horizontal, so the
  // band runs along row 360. Columns 700..1100 are well inside the beam.
  let lit = 0;
  for (let px = 700; px <= 1100; px += 50) {
    const axis = bright(px, 360);
    const above = bright(px, 280);
    const below = bright(px, 440);
    assert.ok(axis > above, `row 360 not brighter than row 280 at px ${px}`);
    assert.ok(axis > below, `row 360 not brighter than row 440 at px ${px}`);
    if (axis > 0) lit++;
  }
  assert.ok(lit > 0, 'the sideways beam lit nothing');
});

test('brightness along the sideways beam falls with distance from the lamp', () => {
  const cam = sideCam();
  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0, 255);
  drawBeam(buf, cam, { lamp: [0, 30, 0], dir: [1, 0, 0], strength: 1 });
  const red = (px) => buf.data[(360 * 1280 + px) * 4];
  // Columns 700, 800, 900, 1000 are at increasing distance along the beam.
  const vals = [700, 800, 900, 1000].map(red);
  for (let i = 1; i < vals.length; i++) {
    assert.ok(
      vals[i] < vals[i - 1],
      `brightness did not fall: ${vals.join(', ')}`,
    );
  }
  assert.ok(vals[0] > 0, 'the beam is not lit at all');
});

test('the beam pointing at the camera adds much more light than sideways', () => {
  // The lamp sits above the camera here, so the beam pointing at the
  // camera is not degenerate (it would pass exactly through the camera).
  const cam = createCamera({ pos: [0, 8, -400], target: [0, 8, 0], fov: 40 });
  const lamp = [0, 30, 0];
  const total = (dir) => {
    const buf = createBuffer(1280, 720);
    clear(buf, 0, 0, 0, 255);
    drawBeam(buf, cam, { lamp, dir, strength: 1 });
    let sum = 0;
    for (let i = 0; i < buf.data.length; i += 4) {
      sum += buf.data[i] + buf.data[i + 1] + buf.data[i + 2];
    }
    return sum;
  };
  const sideways = total([1, 0, 0]);
  const atCamera = total(normalize([0 - lamp[0], 0, -400 - lamp[2]]));
  assert.ok(sideways > 0, 'the sideways beam lit nothing');
  assert.ok(
    atCamera > 3 * sideways,
    `at camera ${atCamera} vs sideways ${sideways}`,
  );
});

test('a beam pointing directly away behind a camera that looks away does not throw', () => {
  const cam = createCamera({ pos: [0, 30, -100], target: [0, 30, -200], fov: 40 });
  const buf = createBuffer(1280, 720);
  clear(buf, 12, 34, 56, 255);
  const before = [...buf.data];
  // The lamp is behind the camera; the beam points away from the lamp,
  // straight through the camera and beyond.
  drawBeam(buf, cam, { lamp: [0, 30, 0], dir: [0, 0, -1], strength: 1 });
  for (let i = 0; i < buf.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      assert.ok(buf.data[i + c] >= before[i + c], `channel ${c} got darker`);
    }
  }
});

test('drawGlow is brightest at the projected centre, round, and stops at 6R', () => {
  // An odd-sized buffer with the glow dead ahead puts the projection
  // exactly on a pixel centre, so left/right and up/down are exactly equal.
  const cam = createCamera({
    pos: [0, 0, 0],
    target: [0, 0, 100],
    fov: 40,
    width: 1281,
    height: 721,
  });
  const pos = [0, 0, 200];
  const buf = createBuffer(1281, 721);
  clear(buf, 0, 0, 0, 255);
  const strength = 0.2; // low enough that nothing saturates
  drawGlow(buf, cam, pos, { strength });
  const at = (px, py) => buf.data[(py * 1281 + px) * 4];

  // R = radius * focal / depth = 3 * 990.46 / 200 = 14.86, reach 6R.
  const focal = (721 / 2) / Math.tan((20 * Math.PI) / 180);
  const R = (3 * focal) / 200;
  const reach = 6 * R;

  // Brightest at the projected centre (640.5, 360.5) -> pixel (640, 360).
  const centre = at(640, 360);
  assert.ok(centre > 0, 'the glow lit nothing');
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    assert.ok(
      centre > at(640 + dx, 360 + dy),
      `not brightest at the centre: ${centre} vs ${at(640 + dx, 360 + dy)}`,
    );
  }

  // Round: equal distance left/right and up/down gives the same value.
  for (let k = 1; k <= 20; k++) {
    assert.equal(at(640 + k, 360), at(640 - k, 360), `left/right at k=${k}`);
    assert.equal(at(640, 360 + k), at(640, 360 - k), `up/down at k=${k}`);
  }

  // Exactly unchanged beyond 6 * R.
  let changed = 0;
  for (let py = 0; py < 721; py++) {
    for (let px = 0; px < 1281; px++) {
      const dx = px + 0.5 - 640.5;
      const dy = py + 0.5 - 360.5;
      const q = Math.sqrt(dx * dx + dy * dy);
      const i = (py * 1281 + px) * 4;
      if (q >= reach) {
        assert.equal(buf.data[i], 0, `pixel beyond 6R changed at ${px},${py}`);
      } else if (buf.data[i] > 0) {
        changed++;
      }
    }
  }
  assert.ok(changed > 0, 'nothing inside 6R was lit');
});

test('beamFacing is 1 at the camera, 0 away, and below 0.1 at 20 degrees off', () => {
  const cam = createCamera({ pos: [0, 8, -400], target: [30, 40, 0], fov: 40 });
  const lamp = [0, 30, 0];
  assert.equal(beamFacing(cam, lamp, [0, 0, -1]), 1);
  assert.equal(beamFacing(cam, lamp, [0, 0, 1]), 0);
  const a = (20 * Math.PI) / 180;
  const off = beamFacing(cam, lamp, [Math.sin(a), 0, -Math.cos(a)]);
  assert.ok(off < 0.1, `20 degrees off gave ${off}`);
  assert.ok(off > 0);
});

test('every 1280x720 call takes under 250 ms', () => {
  const cam = sideCam();
  const lamp = [0, 30, 0];
  const buf = createBuffer(1280, 720);

  clear(buf, 0, 0, 0, 255);
  let started = performance.now();
  drawBeam(buf, cam, { lamp, dir: [1, 0, 0], strength: 1 });
  let elapsed = performance.now() - started;
  assert.ok(elapsed < 250, `sideways beam took ${elapsed.toFixed(1)} ms`);

  // Pointing at the camera uses the whole screen: the worst case. The lamp
  // sits above the camera so the beam is not degenerate (a beam exactly
  // through the camera would be skipped everywhere).
  clear(buf, 0, 0, 0, 255);
  started = performance.now();
  drawBeam(buf, cam, { lamp: [0, 60, 0], dir: [0, 0, -1], strength: 1 });
  elapsed = performance.now() - started;
  assert.ok(elapsed < 250, `at-camera beam took ${elapsed.toFixed(1)} ms`);

  clear(buf, 0, 0, 0, 255);
  started = performance.now();
  drawGlow(buf, cam, [0, 30, 0], { strength: 1, radius: 220 });
  elapsed = performance.now() - started;
  assert.ok(elapsed < 250, `glow took ${elapsed.toFixed(1)} ms`);
});

test('the same call twice from the same start gives the same bytes', () => {
  const cam = sideCam();
  const opts = { lamp: [0, 30, 0], dir: normalize([1, 0, 0.3]), strength: 1 };
  const a = createBuffer(1280, 720);
  clear(a, 8, 8, 8, 255);
  drawBeam(a, cam, opts);
  drawGlow(a, cam, [10, 35, -50], { strength: 0.9, radius: 30 });
  const b = createBuffer(1280, 720);
  clear(b, 8, 8, 8, 255);
  drawBeam(b, cam, opts);
  drawGlow(b, cam, [10, 35, -50], { strength: 0.9, radius: 30 });
  assert.deepEqual([...a.data], [...b.data]);
});

// The lamp is 400 m from sideCam, so every beam point is hundreds of metres
// down its view ray: a scene depth of 1 hides it everywhere, and Infinity
// never hides it.

test('a depth buffer of all Infinity gives the same bytes as no depth', () => {
  const cam = sideCam();
  const opts = { lamp: [0, 30, 0], dir: [1, 0, 0], strength: 1 };
  const a = createBuffer(1280, 720);
  clear(a, 8, 8, 8, 255);
  drawBeam(a, cam, opts);
  const b = createBuffer(1280, 720);
  clear(b, 8, 8, 8, 255);
  const depth = {
    data: new Float32Array(1280 * 720).fill(Infinity),
    width: 1280,
    height: 720,
  };
  drawBeam(b, cam, { ...opts, depth });
  assert.deepEqual([...a.data], [...b.data]);
});

test('a depth of 1 everywhere hides the beam completely', () => {
  const cam = sideCam();
  const buf = createBuffer(1280, 720);
  clear(buf, 8, 8, 8, 255);
  const before = [...buf.data];
  const depth = {
    data: new Float32Array(1280 * 720).fill(1),
    width: 1280,
    height: 720,
  };
  drawBeam(buf, cam, { lamp: [0, 30, 0], dir: [1, 0, 0], strength: 1, depth });
  assert.deepEqual([...buf.data], before);
});

test('depth hides the beam only where the scene is in front', () => {
  const cam = sideCam();
  const opts = { lamp: [0, 30, 0], dir: [1, 0, 0], strength: 1 };
  // The beam with no depth at all.
  const a = createBuffer(1280, 720);
  clear(a, 0, 0, 0, 255);
  drawBeam(a, cam, opts);
  // The same beam with the scene 1 m in front on the left half and empty
  // (Infinity) on the right half.
  const b = createBuffer(1280, 720);
  clear(b, 0, 0, 0, 255);
  const depth = new Float32Array(1280 * 720).fill(Infinity);
  for (let py = 0; py < 720; py++) {
    for (let px = 0; px < 640; px++) {
      depth[py * 1280 + px] = 1;
    }
  }
  drawBeam(b, cam, { ...opts, depth: { data: depth, width: 1280, height: 720 } });
  for (let py = 0; py < 720; py++) {
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      if (px < 640) {
        // The scene is in front: the beam is hidden, nothing is drawn.
        assert.equal(b.data[i], 0, `left half lit at ${px},${py}`);
        assert.equal(b.data[i + 1], 0, `left half lit at ${px},${py}`);
        assert.equal(b.data[i + 2], 0, `left half lit at ${px},${py}`);
      } else {
        // Nothing there: exactly as with no depth.
        assert.equal(b.data[i], a.data[i], `right half changed at ${px},${py}`);
        assert.equal(b.data[i + 1], a.data[i + 1], `right half changed at ${px},${py}`);
        assert.equal(b.data[i + 2], a.data[i + 2], `right half changed at ${px},${py}`);
      }
    }
  }
});

test('a k = 2 depth buffer works the same', () => {
  const cam = sideCam();
  const opts = { lamp: [0, 30, 0], dir: [1, 0, 0], strength: 1 };
  const a = createBuffer(1280, 720);
  clear(a, 0, 0, 0, 255);
  drawBeam(a, cam, opts);
  const b = createBuffer(1280, 720);
  clear(b, 0, 0, 0, 255);
  const depth = new Float32Array(2560 * 1440).fill(Infinity);
  for (let py = 0; py < 1440; py++) {
    for (let px = 0; px < 1280; px++) {
      depth[py * 2560 + px] = 1;
    }
  }
  drawBeam(b, cam, { ...opts, depth: { data: depth, width: 2560, height: 1440 } });
  for (let py = 0; py < 720; py++) {
    for (let px = 0; px < 1280; px++) {
      const i = (py * 1280 + px) * 4;
      if (px < 640) {
        assert.equal(b.data[i], 0, `left half lit at ${px},${py}`);
        assert.equal(b.data[i + 1], 0, `left half lit at ${px},${py}`);
        assert.equal(b.data[i + 2], 0, `left half lit at ${px},${py}`);
      } else {
        assert.equal(b.data[i], a.data[i], `right half changed at ${px},${py}`);
        assert.equal(b.data[i + 1], a.data[i + 1], `right half changed at ${px},${py}`);
        assert.equal(b.data[i + 2], a.data[i + 2], `right half changed at ${px},${py}`);
      }
    }
  }
});

test('drawGlow with coreWeight 0 is dimmer at the centre and equals the halo', () => {
  // An odd-sized buffer with the glow dead ahead puts the projection exactly
  // on the centre of pixel (640, 360), where q = 0.
  const cam = createCamera({
    pos: [0, 0, 0],
    target: [0, 0, 100],
    fov: 40,
    width: 1281,
    height: 721,
  });
  const pos = [0, 0, 200];
  const strength = 0.4;
  const colour = [200, 0, 0];
  const a = createBuffer(1281, 721);
  clear(a, 0, 0, 0, 255);
  drawGlow(a, cam, pos, { strength, colour });
  const b = createBuffer(1281, 721);
  clear(b, 0, 0, 0, 255);
  drawGlow(b, cam, pos, { strength, colour, coreWeight: 0 });
  const centre = (buf) => buf.data[(360 * 1281 + 640) * 4];
  assert.ok(
    centre(b) < centre(a),
    `coreWeight 0 not dimmer: ${centre(b)} vs ${centre(a)}`,
  );
  // At q = 0 the halo formula gives strength * haloWeight, times the colour.
  const expected = colour[0] * strength * 0.35;
  assert.ok(
    Math.abs(centre(b) - expected) <= 1,
    `centre ${centre(b)}, expected within 1 of ${expected}`,
  );
});

test('drawGlow defaults give byte-identical output to the old formula', () => {
  const cam = createCamera({
    pos: [0, 0, 0],
    target: [0, 0, 100],
    fov: 40,
    width: 320,
    height: 180,
  });
  const pos = [0, 0, 100];
  const strength = 0.7;
  const radius = 5;
  const buf = createBuffer(320, 180);
  clear(buf, 10, 20, 30, 255);
  drawGlow(buf, cam, pos, { strength, radius });
  // What the code gave before coreWeight/haloWeight existed, recomputed
  // here pixel by pixel with the same maths.
  const focal = (180 / 2) / Math.tan((20 * Math.PI) / 180);
  const depth = 100;
  const cx = 320 / 2; // the glow is dead ahead: xc = yc = 0
  const cy = 180 / 2;
  const R = Math.min(220, Math.max(5, (radius * focal) / depth));
  const reach = 6 * R;
  const expected = new Uint8ClampedArray(320 * 180 * 4);
  for (let py = 0; py < 180; py++) {
    for (let px = 0; px < 320; px++) {
      const i = (py * 320 + px) * 4;
      expected[i] = 10;
      expected[i + 1] = 20;
      expected[i + 2] = 30;
      expected[i + 3] = 255;
      const dx = px + 0.5 - cx;
      const dy = py + 0.5 - cy;
      const q2 = dx * dx + dy * dy;
      if (q2 >= reach * reach) continue;
      const q = Math.sqrt(q2);
      const h = q / (0.5 * R);
      const bright =
        strength *
        (Math.exp(-q2 / (0.08 * R * R)) + 0.35 / (1 + h * h)) *
        (1 - q / reach);
      expected[i] += 255 * bright;
      expected[i + 1] += 230 * bright;
      expected[i + 2] += 170 * bright;
    }
  }
  assert.deepEqual([...buf.data], [...expected]);
});