// The per-frame environment: every setting the sea, the shading, the ground
// and the beam need, in one object. No Node imports; browser-safe.
// No Math.random.

import { clamp } from './mathutil.js';
import { mixColor } from './color.js';
import { duskAt, skyColor, horizonColor, sunDirAt } from './sky.js';
import { timeAt, lightsAt, beamAt } from './timeline.js';
import { LAMP_POS, windowCentres, occluders } from './models.js';

// The windows and the shadow casters are built once at module load, not
// per frame.
const WINDOWS = windowCentres();
const OCCLUDERS = occluders();

// The rock detail for drawRockFx. It does not change over the film, so it
// is built once at module load as a frozen constant and the very same
// object is returned every frame.
const ROCK = Object.freeze({
  strength: 0.55,
  scale: 0.35,
  steep: 0.5,
  strataScale: 1.3,
  mottle: 0.6,
});

// A normalized horizontal vector as two numbers, [x, z].
function normalize2(x, z) {
  const len = Math.hypot(x, z);
  if (len === 0) return [0, 0];
  return [x / len, z / len];
}

// The lamp glow weights for a facing of 0..1: as the beam swings towards
// the camera the flare softens and widens — a smaller core, a bigger halo.
// Pure: the same facing always gives the same weights.
function flare(facing) {
  return {
    coreWeight: 1 - 0.45 * facing,
    haloWeight: 0.35 + 0.55 * facing,
  };
}

// envAt(frame) -> all per-frame settings in one object:
// { dusk, t, lights, beam, sea, shade, ground, rock, glint, surf, clouds,
// flare }.
//   sea:  for drawSea — sky(elevation), deep water, horizon haze, the sun.
//   shade: for makeShade — the hemisphere, the sun, the haze and the point
//   lights: the lamp plus one light in front of every window that is on.
//   ground: for drawGroundFx — the shadow casters, the contact-shadow ao,
//   the long-shadow direction and strength (the long shadows fade out as
//   the sun sets) and the light pools: one point per lit window, the same
//   entries shade.points uses, and not the lamp.
//   rock: for drawRockFx — the options for the rock detail on the cliff
//   faces. It does not change over the film, so it is the very same frozen
//   object every frame.
//   glint: for drawSeaGlint — the options for the beam's light on the water,
//   minus the lamp (scene.js adds that). dir is the very array beam.dir
//   holds and strength is 0.85 * beam.strength, so the water lights up
//   exactly when the beam does.
//   surf: for drawSurf — the options for the foam at the foot of the
//   headland, minus the t (scene.js adds that). The foam is lit by the
//   sky, so it cools and dims as the light goes.
//   clouds: for drawClouds — the options for the cloud bands over the sky,
//   lit for the time of day: warm and bright over the sunset, cooling and
//   dimming into the night so the stars still read through them. sunDir is
//   the very vector sea.sunDir holds, not a second call.
//   flare: a function facing -> { coreWeight, haloWeight } for drawGlow.
export function envAt(frame) {
  const dusk = duskAt(frame);
  const lights = lightsAt(frame);
  const sun = clamp(1 - dusk / 0.6, 0, 1);
  // The setting sun: the same compass direction, sinking below the horizon.
  const sunDir = sunDirAt(dusk);

  // One light per lit window: the window centre moved 2.5 m out along
  // its normal and 0.5 m down, so it lights the wall around the window.
  // The same entries go into shade.points (after the lamp) and ground.points.
  const windowPoints = [];
  for (const w of WINDOWS) {
    const v = lights[w.light];
    if (v > 0) {
      windowPoints.push({
        pos: [
          w.pos[0] + 2.5 * w.normal[0],
          w.pos[1] - 0.5,
          w.pos[2] + 2.5 * w.normal[2],
        ],
        colour: [255, 180, 100],
        strength: 0.9 * v,
        radius: 5,
      });
    }
  }

  // The lamp light, always present (strength 0 while the lamp is off).
  const points = [
    {
      pos: LAMP_POS,
      colour: [255, 220, 150],
      strength: 1.2 * lights.lamp,
      radius: 12,
    },
    ...windowPoints,
  ];

  // The long shadows point away from the sun and fade out as the sun sets.
  const shadowDir = normalize2(-sunDir[0], -sunDir[2]);
  const shadowStrength = 0.5 * clamp(1 - dusk / 0.5, 0, 1);

  // The beam, once: glint.dir is the very same array, not a copy.
  const beam = beamAt(frame);

  return {
    dusk,
    t: timeAt(frame),
    lights,
    beam,
    sea: {
      sky: (e) => skyColor(dusk, Math.pow(e, 0.7)),
      deep: mixColor([14, 30, 44], [4, 8, 14], dusk),
      haze: horizonColor(dusk),
      hazeDensity: 0.0025,
      sunDir,
      sunColour: [255, 210, 150],
      sunStrength: sun,
    },
    shade: {
      sunDir,
      sunColour: [255, 150, 90],
      sunStrength: 0.9 * sun,
      skyTop: mixColor([120, 115, 150], [40, 48, 72], dusk),
      seaBounce: mixColor([50, 45, 50], [10, 12, 18], dusk),
      haze: skyColor(dusk, 0.2),
      hazeDensity: 0.0009,
      lights,
      points,
    },
    ground: {
      occluders: OCCLUDERS,
      ao: 0.55,
      shadowDir,
      shadowStrength,
      points: windowPoints,
    },
    rock: ROCK,
    // The beam's light on the water: the options for drawSeaGlint minus the
    // lamp. dir is the same vector beam.dir holds, and strength follows the
    // beam, so the water lights up exactly when the beam does.
    glint: {
      dir: beam.dir,
      strength: 0.85 * beam.strength,
      spread: 0.06,
      colour: [255, 236, 180],
      reach: 400,
      sharpness: 60,
      sheen: 0.25,
    },
    // The surf at the foot of the headland: the options for drawSurf minus
    // the t (scene.js adds that). The foam is lit by the sky, so it cools
    // and dims as the light goes.
    surf: {
      level: 0,
      band: 1.4,
      drop: 0.45,
      texScale: 2.5,
      strength: 0.9 - 0.45 * dusk,
      colour: mixColor([250, 244, 236], [198, 212, 226], dusk),
    },
    // The clouds over the sky: the options for drawClouds, lit for the time
    // of day — warm and bright over the sunset, cooling and dimming into
    // the night. sunDir is the very vector sea.sunDir holds, not a second
    // call.
    clouds: {
      dusk,
      sunDir,
      height: 900,
      scale: 0.0016,
      cover: 0.52,
      soft: 0.16,
      wind: 7,
      far: 9000,
      opacity: 0.85 - 0.35 * dusk,
      lit: mixColor([255, 196, 150], [118, 120, 152], dusk),
      dark: mixColor([86, 74, 104], [26, 28, 44], dusk),
    },
    flare,
  };
}