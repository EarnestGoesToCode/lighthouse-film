import test from 'node:test';
import assert from 'node:assert/strict';
import { envAt } from '../src/env.js';
import { duskAt, sunDirAt, horizonColor } from '../src/sky.js';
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
  colours.push(env.surf.colour);
  colours.push(env.clouds.lit, env.clouds.dark);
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

// --- T-015: the setting sun, the ground and the flare ---

test('envAt(0): sea.sunDir and shade.sunDir are sunDirAt(duskAt(0))', () => {
  const env = envAt(0);
  const expected = sunDirAt(duskAt(0));
  assert.deepEqual(env.sea.sunDir, expected, 'sea.sunDir at frame 0');
  assert.deepEqual(env.shade.sunDir, expected, 'shade.sunDir at frame 0');
});

test('envAt(880): the sun has set, sea.sunDir dips below the horizon', () => {
  const env = envAt(880);
  assert.ok(
    env.sea.sunDir[1] < 0,
    `sea.sunDir[1] at frame 880 is ${env.sea.sunDir[1]}, expected negative`
  );
  assert.deepEqual(
    env.shade.sunDir,
    env.sea.sunDir,
    'shade.sunDir is not the same vector as sea.sunDir'
  );
  assert.deepEqual(
    env.sea.sunDir,
    sunDirAt(duskAt(880)),
    'sea.sunDir is not sunDirAt(dusk)'
  );
});

test('ground: the shadow casters, the direction and the strength', () => {
  const env = envAt(0);
  const g = env.ground;
  assert.equal(g.occluders.length, 4, 'occluders: the lighthouse and three houses');
  assert.equal(g.ao, 0.55, 'ao');
  const len = Math.hypot(g.shadowDir[0], g.shadowDir[1]);
  assert.ok(Math.abs(len - 1) < 1e-9, `shadowDir has length ${len}, expected 1`);
  const sunDir = env.sea.sunDir;
  const dot = g.shadowDir[0] * sunDir[0] + g.shadowDir[1] * sunDir[2];
  assert.ok(dot < 0, `shadowDir points towards the sun (dot ${dot})`);
  assert.equal(g.shadowStrength, 0.5, 'shadowStrength at frame 0');
});

test('ground: the long shadows fade out as the sun sets', () => {
  assert.equal(envAt(0).ground.shadowStrength, 0.5, 'shadowStrength at frame 0');
  assert.equal(
    envAt(880).ground.shadowStrength,
    0,
    'shadowStrength late in the film'
  );
});

test('ground.points: empty before any window is lit, one entry per lit window later', () => {
  assert.deepEqual(envAt(0).ground.points, [], 'points before any window is lit');
  // Frame 450: only house1 is on, with its three windows.
  const mid = envAt(450);
  assert.equal(mid.ground.points.length, 3, 'lit windows at frame 450');
  assert.deepEqual(
    mid.ground.points,
    mid.shade.points.filter((p) => p.pos !== LAMP_POS),
    'ground points are not the shade window entries'
  );
  // Frame 899: all nine windows are on.
  const late = envAt(899);
  assert.equal(late.ground.points.length, 9, 'lit windows at frame 899');
  assert.deepEqual(
    late.ground.points,
    late.shade.points.filter((p) => p.pos !== LAMP_POS),
    'ground points are not the shade window entries'
  );
  for (const p of late.ground.points) {
    assert.notEqual(p.pos, LAMP_POS, 'the lamp is in ground.points');
    assert.equal(p.radius, 5, 'window light radius');
    assert.equal(p.strength, 0.9, 'window light strength with the light full on');
  }
});

test('flare: the lamp glow weights soften and widen with facing', () => {
  const env = envAt(0);
  assert.deepEqual(
    env.flare(0),
    { coreWeight: 1, haloWeight: 0.35 },
    'flare(0)'
  );
  const f1 = env.flare(1);
  assert.ok(f1.coreWeight < 1, 'flare(1) core is not smaller than at facing 0');
  assert.ok(f1.haloWeight > 0.35, 'flare(1) halo is not bigger than at facing 0');
  // Pure: the same facing always gives the same weights.
  assert.deepEqual(env.flare(1), f1, 'flare is not pure');
  assert.deepEqual(
    env.flare(0),
    { coreWeight: 1, haloWeight: 0.35 },
    'flare(0) is not the same the second time'
  );
});

// --- T-018: the tame flare ---

test('flare: the exact weights at facing 0 and facing 1', () => {
  const env = envAt(0);
  assert.deepEqual(
    env.flare(0),
    { coreWeight: 1, haloWeight: 0.35 },
    'flare(0)'
  );
  assert.deepEqual(
    env.flare(1),
    { coreWeight: 0.55, haloWeight: 0.9 },
    'flare(1)'
  );
});

// --- T-017: the beam's light on the water ---

test('glint.dir is the same array as beam.dir', () => {
  for (const frame of [0, 450, 899]) {
    const env = envAt(frame);
    assert.equal(
      env.glint.dir,
      env.beam.dir,
      `glint.dir is not the same vector as beam.dir at frame ${frame}`
    );
  }
});

test('glint.strength is 0.85 * beam.strength, and 0 while the beam is off', () => {
  // Frame 320: the beam is rising (smoothstep(9.5, 12, t), t = 320/30).
  const early = envAt(320);
  assert.ok(
    early.beam.strength > 0 && early.beam.strength < 1,
    `beam strength at frame 320 is ${early.beam.strength}, expected between 0 and 1`
  );
  assert.equal(
    early.glint.strength,
    0.85 * early.beam.strength,
    'glint strength at frame 320'
  );
  // Frame 760: the beam is at full strength.
  const late = envAt(760);
  assert.equal(late.beam.strength, 1, 'beam strength at frame 760');
  assert.equal(late.glint.strength, 0.85, 'glint strength at frame 760');
  // Frame 100: the beam is still off, so the water stays dark.
  const off = envAt(100);
  assert.equal(off.beam.strength, 0, 'beam strength at frame 100');
  assert.equal(off.glint.strength, 0, 'glint strength at frame 100');
});

test('glint carries the drawSeaGlint options, minus the lamp', () => {
  const env = envAt(760);
  assert.equal(env.glint.spread, 0.06, 'glint.spread');
  assert.deepEqual(env.glint.colour, [255, 236, 180], 'glint.colour');
  assert.equal(env.glint.reach, 400, 'glint.reach');
  assert.equal(env.glint.sharpness, 60, 'glint.sharpness');
  assert.equal(env.glint.sheen, 0.25, 'glint.sheen');
  assert.equal('lamp' in env.glint, false, 'glint must not carry a lamp');
});

// --- T-020: the surf ---

test('surf: the strength is full while the sun is up and dimmer once night falls', () => {
  assert.equal(envAt(0).surf.strength, 0.9, 'surf.strength at frame 0');
  const late = envAt(700);
  assert.ok(
    late.surf.strength < 0.9,
    `surf.strength at frame 700 is ${late.surf.strength}, expected under 0.9`
  );
  assert.ok(
    late.surf.strength > 0,
    `surf.strength at frame 700 is ${late.surf.strength}, expected positive`
  );
});

test('surf: the foam is lit by the sky, warm by day and cool at night', () => {
  // The warm end is [250, 244, 236] (red over blue); the cool end is
  // [198, 212, 226] (blue over red). Compare the blue channel against the
  // red: at frame 0 the red leads, at a late frame the blue leads.
  const early = envAt(0).surf.colour;
  assert.ok(
    early[0] > early[2],
    `frame 0 foam is not warm: r = ${early[0]}, b = ${early[2]}`
  );
  const late = envAt(700).surf.colour;
  assert.ok(
    late[2] > late[0],
    `frame 700 foam is not closer to the cool end: r = ${late[0]}, b = ${late[2]}`
  );
});

test('surf: the shape of the band is the spec numbers, and carries no t', () => {
  for (const frame of [0, 700]) {
    const s = envAt(frame).surf;
    assert.equal(s.level, 0, `surf.level at frame ${frame}`);
    assert.equal(s.band, 1.4, `surf.band at frame ${frame}`);
    assert.equal(s.drop, 0.45, `surf.drop at frame ${frame}`);
    assert.equal(s.texScale, 2.5, `surf.texScale at frame ${frame}`);
    assert.equal('t' in s, false, `surf must not carry a t at frame ${frame}`);
  }
});

// --- T-022: the rock ---

test('rock: the five drawRockFx options with the spec numbers', () => {
  const rock = envAt(0).rock;
  assert.equal(rock.strength, 0.55, 'rock.strength');
  assert.equal(rock.scale, 0.35, 'rock.scale');
  assert.equal(rock.steep, 0.5, 'rock.steep');
  assert.equal(rock.strataScale, 1.3, 'rock.strataScale');
  assert.equal(rock.mottle, 0.6, 'rock.mottle');
});

test('rock: built once — the very same object every frame, and frozen', () => {
  const a = envAt(0).rock;
  const b = envAt(500).rock;
  assert.equal(
    a,
    b,
    'envAt(0).rock is not the very same object as envAt(500).rock'
  );
  assert.ok(Object.isFrozen(a), 'envAt(0).rock is not frozen');
});

// --- T-024: the clouds over the sky ---

test('clouds.sunDir is the very vector the rest of envAt computes', () => {
  const env = envAt(0);
  assert.equal(
    env.clouds.sunDir,
    env.sea.sunDir,
    'clouds.sunDir is not the same vector as sea.sunDir'
  );
  assert.deepEqual(
    env.clouds.sunDir,
    sunDirAt(duskAt(0)),
    'clouds.sunDir is not sunDirAt(duskAt(0))'
  );
});

test('clouds.opacity is 0.85 at frame 0 and lower late', () => {
  assert.equal(envAt(0).clouds.opacity, 0.85, 'clouds.opacity at frame 0');
  const late = envAt(899).clouds;
  assert.equal(
    late.opacity,
    0.85 - 0.35 * duskAt(899),
    'clouds.opacity at frame 899 is not 0.85 - 0.35 * dusk'
  );
  assert.ok(
    late.opacity < 0.85,
    `clouds.opacity at frame 899 is ${late.opacity}, expected under 0.85`
  );
});

test('clouds.lit is warm at frame 0 and its red minus blue shrinks late', () => {
  const early = envAt(0).clouds.lit;
  assert.deepEqual(early, [255, 196, 150], 'clouds.lit at frame 0');
  const late = envAt(700).clouds.lit;
  assert.ok(
    early[0] - early[2] > late[0] - late[2],
    `the lit r - b did not shrink: early ${early[0] - early[2]}, late ${late[0] - late[2]}`
  );
});

test('clouds.dark is the violet of the spec, dimming into the night', () => {
  assert.deepEqual(
    envAt(0).clouds.dark,
    [86, 74, 104],
    'clouds.dark at frame 0'
  );
  const late = envAt(899).clouds.dark;
  assert.ok(
    late[0] < 86 && late[2] < 104,
    `clouds.dark at frame 899 is ${JSON.stringify(late)}, expected dimmer than [86, 74, 104]`
  );
});

test('clouds carries the drawClouds options with the spec numbers', () => {
  for (const frame of [0, 450, 899]) {
    const c = envAt(frame).clouds;
    assert.equal(c.dusk, duskAt(frame), `clouds.dusk at frame ${frame}`);
    assert.equal(c.height, 900, `clouds.height at frame ${frame}`);
    assert.equal(c.scale, 0.0016, `clouds.scale at frame ${frame}`);
    assert.equal(c.cover, 0.52, `clouds.cover at frame ${frame}`);
    assert.equal(c.soft, 0.16, `clouds.soft at frame ${frame}`);
    assert.equal(c.wind, 7, `clouds.wind at frame ${frame}`);
    assert.equal(c.far, 9000, `clouds.far at frame ${frame}`);
  }
});