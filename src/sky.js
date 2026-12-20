// The dusk sky: gradient by elevation, sun glow, stars and dither.
// No Node imports; browser-safe. No Math.random: everything is repeatable.

import { clamp, smoothstep } from './mathutil.js';
import { gradient, mixColor, hash2 } from './color.js';
import { normalize } from './vec3.js';
import { horizonY } from './camera.js';

// The sun: about 2 degrees above the horizon, a little left of straight ahead.
export const SUN_DIR = normalize([-0.35, 0.035, 1]);

// 0 at frame 0 (late sunset), 1 at frame 899 (deep dusk). Rises smoothly and
// never decreases. (899 is FRAMES - 1 from scene.js; hardcoded here to keep
// scene.js and sky.js free of a circular import.)
export function duskAt(frame) {
  return smoothstep(0, 1, clamp(frame / 899, 0, 1));
}

// Sky colour stops by elevation (0 = horizon, 1 = straight up), one set per
// end of the dusk range. The horizon is always brighter than the top.
const DUSK0_STOPS = [
  [0.0, [252, 158, 96]], // warm orange horizon
  [0.1, [238, 116, 110]], // pink
  [0.3, [140, 88, 148]], // violet
  [0.65, [40, 48, 110]], // deep blue
  [1.0, [22, 30, 80]],
];
const DUSK1_STOPS = [
  [0.0, [76, 88, 106]], // dim blue-grey horizon
  [0.35, [34, 42, 62]],
  [1.0, [7, 9, 20]], // near-black navy
];

export function skyColor(dusk, elevation) {
  const e = clamp(elevation, 0, 1);
  return mixColor(
    gradient(DUSK0_STOPS, e),
    gradient(DUSK1_STOPS, e),
    clamp(dusk, 0, 1)
  );
}

// The haze colour that all later tickets fade distant things into.
export function horizonColor(dusk) {
  return skyColor(dusk, 0);
}

const LUT_N = 1024;
const STAR_COUNT = 300;

// Fills every pixel above the horizon with the dusk sky: elevation gradient,
// sun glow, stars and dither. Writes straight into buf.data; no per-pixel
// allocation (the elevation -> colour table is built once per frame).
export function drawSky(buf, cam, dusk) {
  const d = clamp(dusk, 0, 1);
  const { width, height, data } = buf;
  const skyBottom = Math.min(height, Math.max(0, Math.ceil(horizonY(cam))));
  if (skyBottom <= 0) return;

  // Elevation (after the horizon curve) -> colour, mixed for this dusk.
  const lutR = new Float64Array(LUT_N);
  const lutG = new Float64Array(LUT_N);
  const lutB = new Float64Array(LUT_N);
  for (let i = 0; i < LUT_N; i++) {
    const c = skyColor(d, i / (LUT_N - 1));
    lutR[i] = c[0];
    lutG[i] = c[1];
    lutB[i] = c[2];
  }

  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const w2 = width / 2;
  const h2 = height / 2;
  const focal = cam.focal;

  // Sun glow: strong at dusk 0, gone by dusk 0.6.
  const glowStrength = clamp(1 - d / 0.6, 0, 1);
  const [sunX, sunY, sunZ] = SUN_DIR;

  for (let y = 0; y < skyBottom; y++) {
    const vUp = h2 - y;
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const sx = x - w2;
      // Ray direction in plain numbers (same maths as screenRay, no arrays).
      const dx = fx * focal + rx * sx + ux * vUp;
      const dy = fy * focal + ry * sx + uy * vUp;
      const dz = fz * focal + rz * sx + uz * vUp;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const elev = dy / len;
      // Most of the colour change sits near the horizon, like a real sky.
      const t = Math.pow(clamp(elev, 0, 1), 0.5);
      const li = (t * (LUT_N - 1)) | 0;
      let r = lutR[li];
      let g = lutG[li];
      let b = lutB[li];

      if (glowStrength > 0) {
        // cos of the angle between the ray and the sun direction.
        const gdot = (dx * sunX + dy * sunY + dz * sunZ) / len;
        if (gdot > 0) {
          const glow = glowStrength * Math.pow(gdot, 24);
          r += 217 * glow;
          g += 153 * glow;
          b += 85 * glow;
        }
      }

      // Dither before writing, so the gradient has no visible bands.
      const dither = hash2(x, y) - 0.5;
      const i = row + x * 4;
      data[i] = r + dither;
      data[i + 1] = g + dither;
      data[i + 2] = b + dither;
      data[i + 3] = 255;
    }
  }

  // Stars: ~300 single pixels at fixed positions, only in the upper sky,
  // fading in from dusk 0.5 to 1, with varied brightness.
  const starFade = clamp((d - 0.5) / 0.5, 0, 1);
  if (starFade > 0) {
    const starYMax = Math.max(1, Math.floor(skyBottom * 0.8));
    for (let s = 0; s < STAR_COUNT; s++) {
      const x = Math.floor(hash2(s, 11) * width);
      const y = Math.floor(hash2(s, 12) * starYMax);
      const bright = 0.35 + 0.65 * hash2(s, 13);
      const amt = starFade * bright;
      const i = (y * width + x) * 4;
      data[i] += 200 * amt;
      data[i + 1] += 210 * amt;
      data[i + 2] += 235 * amt;
    }
  }
}