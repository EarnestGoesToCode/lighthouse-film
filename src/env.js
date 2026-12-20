// The per-frame environment: every setting the sea, the shading and the
// beam need, in one object. No Node imports; browser-safe. No Math.random.

import { clamp } from './mathutil.js';
import { mixColor } from './color.js';
import { duskAt, skyColor, horizonColor, SUN_DIR } from './sky.js';
import { timeAt, lightsAt, beamAt } from './timeline.js';
import { LAMP_POS, windowCentres } from './models.js';

// The windows are built once at module load, not per frame.
const WINDOWS = windowCentres();

// envAt(frame) -> all per-frame settings in one object:
// { dusk, t, lights, beam, sea, shade }.
//   sea:  for drawSea — sky(elevation), deep water, horizon haze, the sun.
//   shade: for makeShade — the hemisphere, the sun, the haze and the point
//   lights: the lamp plus one light in front of every window that is on.
export function envAt(frame) {
  const dusk = duskAt(frame);
  const lights = lightsAt(frame);
  const sun = clamp(1 - dusk / 0.6, 0, 1);

  // The lamp light, always present (strength 0 while the lamp is off),
  // plus one light per lit window: the window centre moved 2.5 m out along
  // its normal and 0.5 m down, so it lights the wall around the window.
  const points = [
    {
      pos: LAMP_POS,
      colour: [255, 220, 150],
      strength: 1.2 * lights.lamp,
      radius: 12,
    },
  ];
  for (const w of WINDOWS) {
    const v = lights[w.light];
    if (v > 0) {
      points.push({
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

  return {
    dusk,
    t: timeAt(frame),
    lights,
    beam: beamAt(frame),
    sea: {
      sky: (e) => skyColor(dusk, Math.pow(e, 0.7)),
      deep: mixColor([14, 30, 44], [4, 8, 14], dusk),
      haze: horizonColor(dusk),
      hazeDensity: 0.0025,
      sunDir: SUN_DIR,
      sunColour: [255, 210, 150],
      sunStrength: sun,
    },
    shade: {
      sunDir: SUN_DIR,
      sunColour: [255, 150, 90],
      sunStrength: 0.9 * sun,
      skyTop: mixColor([120, 115, 150], [40, 48, 72], dusk),
      seaBounce: mixColor([50, 45, 50], [10, 12, 18], dusk),
      haze: skyColor(dusk, 0.2),
      hazeDensity: 0.0009,
      lights,
      points,
    },
  };
}