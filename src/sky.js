// The dusk sky: gradient by elevation, sun glow, stars and dither.
// No Node imports; browser-safe. No Math.random: everything is repeatable.

import { clamp, smoothstep } from './mathutil.js';
import { gradient, mixColor, hash2 } from './color.js';
import { normalize } from './vec3.js';
import { horizonY } from './camera.js';

// The sun's direction at a given dusk: the same compass direction as always
// (x : z = -0.35 : 1), but the elevation falls from +1.6 degrees at dusk 0 to
// -4 degrees at dusk 0.55 and beyond, so the disc sinks below the horizon.
export function sunDirAt(dusk) {
  const elevDeg = 1.6 - 5.6 * smoothstep(0, 0.55, dusk);
  const elev = (elevDeg * Math.PI) / 180;
  const h = Math.hypot(0.35, 1);
  return normalize([
    (-0.35 / h) * Math.cos(elev),
    Math.sin(elev),
    (1 / h) * Math.cos(elev),
  ]);
}

// The sun at dusk 0; use sunDirAt(dusk) for the setting sun.
export const SUN_DIR = sunDirAt(0);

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

// Sun glow as a number 0..~1.3, to be multiplied by the warm gold glow
// colour [255, 170, 70]. gdot is the cosine of the angle between the ray and
// the sun direction; elev is the ray's y part (0 at the horizon). A small
// tight disc plus a low, wide lobe that hugs the horizon. Gone by dusk 0.6,
// zero when gdot <= 0.
export function sunGlow(gdot, elev, dusk) {
  const strength = clamp(1 - dusk / 0.6, 0, 1);
  if (strength <= 0 || gdot <= 0) return 0;
  return (
    strength *
    (Math.pow(gdot, 3000) +
      0.35 * Math.pow(gdot, 60) * Math.exp(-9 * Math.max(0, elev)))
  );
}

const LUT_N = 1024;
const STAR_COUNT = 2500;

// Fills every pixel above the horizon with the dusk sky: elevation gradient,
// sun glow, stars and dither. Writes straight into buf.data; no per-pixel
// allocation (the elevation -> colour table is built once per frame).
export function drawSky(buf, cam, dusk) {
  const d = clamp(dusk, 0, 1);
  const { width, height, data } = buf;
  const horizon = horizonY(cam);
  const skyBottom = Math.min(height, Math.max(0, Math.ceil(horizon)));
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

  const [sunX, sunY, sunZ] = sunDirAt(d);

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
      const t = Math.pow(clamp(elev, 0, 1), 0.7);
      const li = (t * (LUT_N - 1)) | 0;
      let r = lutR[li];
      let g = lutG[li];
      let b = lutB[li];

      // Sun glow: cos of the angle between the ray and the sun direction.
      const gdot = (dx * sunX + dy * sunY + dz * sunZ) / len;
      const glow = sunGlow(gdot, elev, d);
      if (glow > 0) {
        r += 255 * glow;
        g += 170 * glow;
        b += 70 * glow;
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

  // Stars: ~2500 fixed WORLD directions (azimuth over the full circle,
  // elevation 6..80 degrees, spread evenly over the sphere half), projected
  // into this frame; roughly 150 to 300 land in view. Fading in from dusk
  // 0.5 to 1, with varied brightness, only above the horizon.
  const starFade = clamp((d - 0.5) / 0.5, 0, 1);
  if (starFade > 0) {
    const sinMin = Math.sin((6 * Math.PI) / 180);
    const sinMax = Math.sin((80 * Math.PI) / 180);
    for (let s = 0; s < STAR_COUNT; s++) {
      const az = hash2(s, 21) * 2 * Math.PI;
      const sinElev = sinMin + hash2(s, 22) * (sinMax - sinMin);
      const cosElev = Math.sqrt(1 - sinElev * sinElev);
      const dirX = cosElev * Math.sin(az);
      const dirY = sinElev;
      const dirZ = cosElev * Math.cos(az);
      const zc = dirX * fx + dirY * fy + dirZ * fz;
      if (zc <= 0) continue;
      const x = Math.floor(w2 + (focal * (dirX * rx + dirY * ry + dirZ * rz)) / zc);
      const y = Math.floor(h2 - (focal * (dirX * ux + dirY * uy + dirZ * uz)) / zc);
      if (x < 0 || x >= width || y < 0 || y >= horizon) continue;
      const bright = 0.35 + 0.65 * hash2(s, 23);
      const amt = starFade * bright;
      const i = (y * width + x) * 4;
      data[i] += 200 * amt;
      data[i + 1] += 210 * amt;
      data[i + 2] += 235 * amt;
    }
  }
}