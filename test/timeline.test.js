import test from 'node:test';
import assert from 'node:assert/strict';
import {
  timeAt,
  cameraAt,
  lightsAt,
  beamAt,
  BEAM_PERIOD,
} from '../src/timeline.js';
import { project } from '../src/camera.js';
import { LAMP_POS } from '../src/models.js';
import { dot, normalize } from '../src/vec3.js';

const LIGHT_KEYS = ['lamp', 'house0', 'house1', 'house2'];

test('timeAt gives seconds at 30 fps, fractional frames too', () => {
  assert.equal(timeAt(0), 0);
  assert.equal(timeAt(30), 1);
  assert.equal(timeAt(899), 899 / 30);
  assert.equal(timeAt(450.5), 450.5 / 30);
});

test('the camera starts at [0, about 6, -600] and ends at [-22, about 9.5, -165]', () => {
  const c0 = cameraAt(0);
  assert.equal(c0.fov, 40);
  assert.equal(c0.width, 1280);
  assert.equal(c0.height, 720);
  assert.ok(Math.abs(c0.pos[0] - 0) < 1e-9, `x was ${c0.pos[0]}`);
  assert.ok(Math.abs(c0.pos[1] - 6) <= 0.3, `y was ${c0.pos[1]}`);
  assert.ok(Math.abs(c0.pos[2] + 600) < 1e-9, `z was ${c0.pos[2]}`);
  assert.deepEqual(c0.target, [30, 40, 0]);

  const c899 = cameraAt(899);
  assert.ok(Math.abs(c899.pos[0] + 22) < 1e-9, `x was ${c899.pos[0]}`);
  assert.ok(Math.abs(c899.pos[1] - 9.5) <= 0.3, `y was ${c899.pos[1]}`);
  assert.ok(Math.abs(c899.pos[2] + 165) < 1e-9, `z was ${c899.pos[2]}`);
  assert.deepEqual(c899.target, [30, 44, 0]);

  const small = cameraAt(100, 640, 360);
  assert.equal(small.width, 640);
  assert.equal(small.height, 360);
});

test('the camera z never decreases and no step between two frames is larger than 1.2 m', () => {
  let prev = cameraAt(0);
  for (let f = 1; f < 900; f++) {
    const cur = cameraAt(f);
    assert.ok(cur.pos[2] >= prev.pos[2], `z decreased at frame ${f}`);
    const step = Math.hypot(
      cur.pos[0] - prev.pos[0],
      cur.pos[1] - prev.pos[1],
      cur.pos[2] - prev.pos[2],
    );
    assert.ok(
      step <= 1.2,
      `step of ${step} m between frames ${f - 1} and ${f}`,
    );
    prev = cur;
  }
});

test('the lamp projects inside the frame at every 30th frame', () => {
  for (let f = 0; f < 900; f += 30) {
    const cam = cameraAt(f);
    const s = project(cam, LAMP_POS);
    assert.ok(s !== null, `lamp is behind the camera at frame ${f}`);
    assert.ok(
      s.x >= 0 && s.x <= cam.width && s.y >= 0 && s.y <= cam.height,
      `lamp outside the frame at frame ${f}: (${s.x}, ${s.y})`,
    );
  }
});

test('lights are 0 at frame 0, only ever rise, switch on in order, and are all 1 at frame 899', () => {
  const first = lightsAt(0);
  for (const k of LIGHT_KEYS) {
    assert.equal(first[k], 0, `${k} is not 0 at frame 0`);
  }

  let prev = first;
  for (let f = 1; f < 900; f++) {
    const cur = lightsAt(f);
    for (const k of LIGHT_KEYS) {
      assert.ok(cur[k] >= prev[k], `${k} went down at frame ${f}`);
      assert.ok(cur[k] >= 0 && cur[k] <= 1, `${k} out of range at frame ${f}`);
    }
    prev = cur;
  }

  // The order of switching on is lamp, house1, house0, house2.
  const firstFrame = (k) => {
    for (let f = 0; f < 900; f++) {
      if (lightsAt(f)[k] > 0) return f;
    }
    return Infinity;
  };
  const lamp = firstFrame('lamp');
  const h1 = firstFrame('house1');
  const h0 = firstFrame('house0');
  const h2 = firstFrame('house2');
  assert.ok(
    lamp < h1 && h1 < h0 && h0 < h2,
    `switch-on order wrong: lamp ${lamp}, house1 ${h1}, house0 ${h0}, house2 ${h2}`,
  );
  // And at the spec's times: t = 8.0, 13.0, 17.5, 21.0 s.
  assert.equal(lamp, 241);
  assert.equal(h1, 391);
  assert.equal(h0, 526);
  assert.equal(h2, 631);

  const last = lightsAt(899);
  for (const k of LIGHT_KEYS) {
    assert.equal(last[k], 1, `${k} is not 1 at frame 899`);
  }
});

test('beam strength is 0 before t = 9.5 and 1 from t = 12 on', () => {
  for (let f = 0; f <= 285; f++) {
    assert.equal(
      beamAt(f).strength,
      0,
      `strength is not 0 at frame ${f} (t = ${f / 30} s)`,
    );
  }
  for (let f = 360; f < 900; f++) {
    assert.equal(
      beamAt(f).strength,
      1,
      `strength is not 1 at frame ${f} (t = ${f / 30} s)`,
    );
  }
});

test('beam dir is unit length and horizontal at every frame', () => {
  for (let f = 0; f < 900; f++) {
    const { dir } = beamAt(f);
    assert.equal(dir[1], 0, `dir is not horizontal at frame ${f}`);
    const len = Math.hypot(dir[0], dir[1], dir[2]);
    assert.ok(Math.abs(len - 1) < 1e-9, `dir length is ${len} at frame ${f}`);
  }
});

test('at frame 899 the beam points from the lamp at the camera', () => {
  const cam = cameraAt(899);
  const toCam = normalize([
    cam.pos[0] - LAMP_POS[0],
    0,
    cam.pos[2] - LAMP_POS[2],
  ]);
  const d = dot(beamAt(899).dir, toCam);
  assert.ok(d > 0.9999, `dot with the lamp-to-camera direction was ${d}`);
});

test('the beam turns one full circle every 225 frames (7.5 s)', () => {
  assert.equal(BEAM_PERIOD, 7.5);
  for (let f = 0; f + 225 < 900; f++) {
    const a = beamAt(f).dir;
    const b = beamAt(f + 225).dir;
    const d = Math.min(1, Math.max(-1, dot(a, b)));
    const angle = Math.acos(d);
    assert.ok(
      angle < 1e-6,
      `angle is ${angle} rad between frames ${f} and ${f + 225}`,
    );
  }
});

test('fractional frames work', () => {
  assert.equal(timeAt(450.5), 450.5 / 30);

  const c = cameraAt(450.5);
  for (const v of c.pos) {
    assert.ok(Number.isFinite(v), `non-finite pos ${c.pos}`);
  }
  const zBefore = cameraAt(450).pos[2];
  const zAfter = cameraAt(451).pos[2];
  assert.ok(
    c.pos[2] >= zBefore && c.pos[2] <= zAfter,
    'z at frame 450.5 is outside its neighbours',
  );

  const l = lightsAt(390.5);
  assert.ok(l.house1 > 0 && l.house1 < 1, `house1 was ${l.house1}`);
  assert.equal(l.house0, 0);

  const b = beamAt(285.5);
  assert.ok(b.strength > 0 && b.strength < 1, `strength was ${b.strength}`);
  assert.equal(b.dir[1], 0);
  const len = Math.hypot(b.dir[0], b.dir[2]);
  assert.ok(Math.abs(len - 1) < 1e-9, `dir length was ${len}`);
});