// Clouds: bands on a high horizontal plane, drawn in perspective over the
// sky so they crowd together towards the horizon, drift with the wind, and
// are warm near the sun and dull violet away from it. Only rows above the
// horizon are touched; the image's alpha channel is not changed.
// No Node imports; browser-safe. No Math.random: everything is repeatable.

import { horizonY } from './camera.js';
import { clamp, smoothstep } from './mathutil.js';
import { mixColor } from './color.js';
import { vnoise } from './surf.js';

// Blends cloud over the sky. opts = { dusk, sunDir, height = 900,
// scale = 0.0016, cover = 0.52, soft = 0.16, opacity = 0.85, wind = 7,
// far = 9000, lit, dark }; sunDir is the normalized sun vector and lit and
// dark are the two cloud colours [r, g, b]. dusk is kept for interface
// parity with drawSky and is not used here (the sun enters via sunDir).
// Does nothing when opacity <= 0.
export function drawClouds(buf, cam, t, opts) {
  const {
    dusk,
    sunDir,
    height: planeH = 900,
    scale = 0.0016,
    cover = 0.52,
    soft = 0.16,
    opacity = 0.85,
    wind = 7,
    far = 9000,
    lit,
    dark,
  } = opts;
  if (opacity <= 0) return;

  const { width, height, data } = buf;
  // Only rows above the horizon: the plane is above the camera, so a ray
  // that does not rise never reaches it.
  const skyBottom = Math.min(height, Math.ceil(horizonY(cam)));
  if (skyBottom <= 0) return;

  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const w2 = width / 2;
  const h2 = height / 2;
  const focal = cam.focal;
  const cx = cam.pos[0];
  const cy = cam.pos[1];
  const cz = cam.pos[2];
  const [sunX, sunY, sunZ] = sunDir;
  // The wind drift and the rise to the plane, both constant over the frame.
  const windX = wind * t;
  const rise = planeH - cy;

  for (let py = 0; py < skyBottom; py++) {
    const sy = py + 0.5;
    // Row-constant part of the ray direction, before right * s.
    const ax = fx * focal + ux * (h2 - sy);
    const ay = fy * focal + uy * (h2 - sy);
    const az = fz * focal + uz * (h2 - sy);
    const row = py * width * 4;
    for (let px = 0; px < width; px++) {
      const sx = px + 0.5 - w2;
      const dx = ax + rx * sx;
      const dy = ay + ry * sx;
      const dz = az + rz * sx;
      // The ray does not rise (dy <= 0 means the unit ray's y part is at
      // most 0), so it never reaches the plane above.
      if (dy <= 0) continue;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const inv = 1 / len;
      const Dx = dx * inv;
      const Dy = dy * inv;
      const Dz = dz * inv;
      if (Dy <= 1e-6) continue;
      const dist = rise / Dy;
      if (!(dist > 0)) continue;

      // World point on the plane, into the drifting noise coordinates.
      const wx = cx + dist * Dx;
      const wz = cz + dist * Dz;
      const u = (wx + windX) * scale;
      const w = wz * scale;

      // Three octaves of value noise: half the weight and 2.3 times the
      // frequency of the one before.
      const n =
        0.53 * vnoise(u, w) +
        0.3 * vnoise(u * 2.3, w * 2.3) +
        0.17 * vnoise(u * 5.3, w * 5.3);
      const c = smoothstep(cover - soft, cover + soft, n);
      // Most of the sky is clear: it costs almost nothing.
      if (c <= 0) continue;

      // Distance fade, so the band does not end in a hard line at the
      // horizon, and the sun-side lighting.
      const fade = Math.exp(-dist / far);
      const gdot = clamp(Dx * sunX + Dy * sunY + Dz * sunZ, -1, 1);
      const warm = smoothstep(0.55, 0.995, gdot);
      const col = mixColor(dark, lit, clamp(warm + 0.55 * (n - cover), 0, 1));

      // Blend over what is already there; alpha is not touched.
      const a = opacity * c * fade;
      const ia = 1 - a;
      const i4 = row + px * 4;
      data[i4] = data[i4] * ia + col[0] * a;
      data[i4 + 1] = data[i4 + 1] * ia + col[1] * a;
      data[i4 + 2] = data[i4 + 2] * ia + col[2] * a;
    }
  }
}
