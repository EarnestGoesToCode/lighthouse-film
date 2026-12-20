import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera, project } from '../src/camera.js';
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
  windowCentres,
  occluders,
  allModels,
} from '../src/models.js';

test('houses have exactly 9 window faces, 3 per house tag', () => {
  const windows = houses().filter((f) => f.light !== undefined);
  assert.equal(windows.length, 9);
  for (const tag of ['house0', 'house1', 'house2']) {
    assert.equal(windows.filter((f) => f.light === tag).length, 3);
  }
});

test('every window face carries sortBias 6 so it paints after its wall', () => {
  for (const f of houses().filter((f) => f.light !== undefined)) {
    assert.equal(f.sortBias, 6, `window ${f.light} is missing sortBias`);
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

// --- T-010: the houses must be visible from the sea ---

// The two film cameras over the water.
const camA = () => createCamera({ pos: [-22, 9.5, -165], target: [30, 44, 0], fov: 40 });
const camB = () => createCamera({ pos: [-8, 7.4, -380], target: [30, 42, 0], fov: 40 });

// Walk from the camera to `to` in 400 equal steps. At every step that is
// more than 3 m from `to`, the ground heightAt(x, z) must be below the
// line's y. Returns the worst blocker ({ x, y, z, g }) or null when clear.
function lineBlocker(cam, to) {
  let worst = null;
  let worstMargin = -Infinity;
  for (let i = 0; i <= 400; i++) {
    const t = i / 400;
    const x = cam.pos[0] + (to[0] - cam.pos[0]) * t;
    const y = cam.pos[1] + (to[1] - cam.pos[1]) * t;
    const z = cam.pos[2] + (to[2] - cam.pos[2]) * t;
    if (Math.hypot(to[0] - x, to[1] - y, to[2] - z) <= 3) continue;
    const g = heightAt(x, z);
    const margin = g - y;
    if (margin > worstMargin) {
      worstMargin = margin;
      worst = { x, y, z, g };
    }
  }
  return worstMargin < 0 ? null : worst;
}

const blockerMsg = (b) =>
  `ground at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) is ${b.g.toFixed(2)} m, ` +
  `above the line at ${b.y.toFixed(2)} m`;

test('house sites respect the ticket limits', () => {
  for (let hi = 0; hi < HOUSE_SITES.length; hi++) {
    const [x, z] = HOUSE_SITES[hi];
    assert.ok(x >= -70 && x <= 135, `house${hi} x=${x} is outside -70..135`);
    assert.ok(z >= -38 && z <= 12, `house${hi} z=${z} is outside -38..12`);
    const d = Math.hypot(x - 30, z);
    assert.ok(d >= 22, `house${hi} is ${d.toFixed(1)} m from the lighthouse, needs >= 22`);
  }
  for (let i = 0; i < HOUSE_SITES.length; i++) {
    for (let j = i + 1; j < HOUSE_SITES.length; j++) {
      const d = Math.hypot(
        HOUSE_SITES[i][0] - HOUSE_SITES[j][0],
        HOUSE_SITES[i][1] - HOUSE_SITES[j][1],
      );
      assert.ok(d >= 16, `houses ${i} and ${j} are ${d.toFixed(1)} m apart, needs >= 16`);
    }
  }
});

test('house footprints sit on high, even ground', () => {
  for (let hi = 0; hi < HOUSE_SITES.length; hi++) {
    const [x, z] = HOUSE_SITES[hi];
    const hs = [];
    for (const [cx, cz] of [
      [x - 5, z - 3.5],
      [x + 5, z - 3.5],
      [x - 5, z + 3.5],
      [x + 5, z + 3.5],
    ]) {
      const h = heightAt(cx, cz);
      assert.ok(h > 15, `house${hi} corner (${cx}, ${cz}) is at ${h.toFixed(2)} m, needs > 15`);
      hs.push(h);
    }
    const spread = Math.max(...hs) - Math.min(...hs);
    assert.ok(spread < 3, `house${hi} corner heights differ by ${spread.toFixed(2)} m, needs < 3`);
  }
});

test('the front windows of every house are seen from the sea', () => {
  const fronts = windowCentres().filter((w) => w.normal[2] < -0.5);
  assert.equal(fronts.length, 6, 'expected two front windows per house');
  for (const cam of [camA(), camB()]) {
    for (const w of fronts) {
      const p = project(cam, w.pos);
      assert.ok(p !== null, `${w.light} window is behind the camera`);
      assert.ok(p.x >= 40 && p.x <= 1240, `${w.light} window projects to x=${p.x.toFixed(1)}, needs 40..1240`);
      assert.ok(p.y >= 0 && p.y <= 720, `${w.light} window projects to y=${p.y.toFixed(1)}, needs 0..720`);
      const bad = lineBlocker(cam, w.pos);
      assert.ok(bad === null, bad === null ? '' : blockerMsg(bad));
    }
  }
});

test('the lighthouse is seen from the sea', () => {
  const to = [LIGHTHOUSE_POS[0], LIGHTHOUSE_POS[1] + 3, LIGHTHOUSE_POS[2]];
  for (const cam of [camA(), camB()]) {
    const bad = lineBlocker(cam, to);
    assert.ok(bad === null, bad === null ? '' : blockerMsg(bad));
  }
});

test('windowCentres() lists every window 0.05 m proud of its wall', () => {
  const ws = windowCentres();
  assert.equal(ws.length, 9);
  const counts = { house0: 0, house1: 0, house2: 0 };
  for (const w of ws) {
    assert.ok(w.light in counts, `unknown window tag ${w.light}`);
    counts[w.light]++;
    const [x, z] = HOUSE_SITES[Number(w.light.slice(5))];
    if (w.normal[2] < -0.5) {
      // Front wall stands at z - 3.5; the window is 0.05 m outside it.
      assert.ok(
        Math.abs(w.pos[2] - (z - 3.5 - 0.05)) < 1e-9,
        `${w.light} front window is not 0.05 m proud of the wall`,
      );
    } else if (w.normal[0] < -0.5) {
      // Left wall stands at x - 5; the window is 0.05 m outside it.
      assert.ok(
        Math.abs(w.pos[0] - (x - 5 - 0.05)) < 1e-9,
        `${w.light} side window is not 0.05 m proud of the wall`,
      );
    } else {
      assert.fail(`${w.light} has an unexpected window normal ${w.normal}`);
    }
  }
  assert.deepEqual(counts, { house0: 3, house1: 3, house2: 3 });
});

// --- T-012: ground tags and shadow casters ---

test('every headland face is tagged ground and no other face is', () => {
  for (const f of headland()) {
    assert.equal(f.ground, true, 'a headland face is missing ground: true');
  }
  for (const f of lighthouse()) {
    assert.ok(f.ground === undefined, 'a lighthouse face must not be ground');
  }
  for (const f of houses()) {
    assert.ok(f.ground === undefined, 'a house face must not be ground');
  }
});

test('occluders() lists the lighthouse and each house', () => {
  const occ = occluders();
  assert.equal(occ.length, 4);
  assert.deepEqual(occ[0].pos, [LIGHTHOUSE_POS[0], LIGHTHOUSE_POS[2]]);
  assert.equal(occ[0].radius, 4.5);
  for (let i = 0; i < HOUSE_SITES.length; i++) {
    assert.deepEqual(occ[i + 1].pos, HOUSE_SITES[i], `occluder ${i + 1}`);
    assert.equal(occ[i + 1].radius, 6);
  }
});