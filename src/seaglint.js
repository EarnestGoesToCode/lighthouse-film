// The beam's light on the water: a soft pool of light on the sea where the
// beam cone meets the surface, with sparkle on the wave slopes inside it,
// fading with distance. Additive light on sea pixels only; alpha is never
// touched. No Node imports; browser-safe. No Math.random.

import { horizonY } from './camera.js';
import { WAVES } from './sea.js';

// drawSeaGlint(buf, cam, t, opts) adds light to sea pixels only.
// opts = { lamp, dir, strength, spread = 0.06, colour = [255, 236, 180],
//          reach = 400, sharpness = 60, sheen = 0.25 }. `lamp` is the world
// position of the lamp [x, y, z], `dir` a normalized horizontal world vector
// [x, 0, z] (where the beam points), `strength` 0..1. Does nothing when
// strength <= 0.
//
// Speed: only the rows below the horizon are looped over, and a pixel pays
// for the wave normal only when it is inside the beam cone (mask >= 0.01);
// every vector component is a plain local number and no array is allocated
// per pixel.
export function drawSeaGlint(buf, cam, t, opts) {
  const {
    lamp,
    dir,
    strength,
    spread = 0.06,
    colour = [255, 236, 180],
    reach = 400,
    sharpness = 60,
    sheen = 0.25,
  } = opts;
  if (!(strength > 0)) return;

  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  if (py0 >= buf.height) return; // horizon below the screen: nothing to do

  const d = buf.data;
  const width = buf.width;
  const height = buf.height;
  const hw = cam.width / 2;
  const hh = cam.height / 2;
  const focal = cam.focal;
  const cx = cam.pos[0];
  const cy = cam.pos[1];
  const cz = cam.pos[2];
  const fx = cam.forward[0];
  const fy = cam.forward[1];
  const fz = cam.forward[2];
  const rx = cam.right[0];
  const ry = cam.right[1];
  const rz = cam.right[2];
  const ux = cam.up[0];
  const uy = cam.up[1];
  const uz = cam.up[2];
  const lx0 = lamp[0];
  const ly0 = lamp[1];
  const lz0 = lamp[2];
  const dx0 = dir[0];
  const dz0 = dir[2];
  const cr = colour[0];
  const cg = colour[1];
  const cb = colour[2];
  const invSpread2 = 1 / (spread * spread);
  const invReach = 1 / reach;
  const invSheen = 1 - sheen;

  // The wave normal needs central differences of waveHeight with step e.
  // By angle addition, h(x + e, z) - h(x - e, z) = sum over waves of
  // amp * 2 * cos(theta) * sin(k * dx * e), so one cos per wave gives both
  // differences; the coefficients below already include the 1 / (2 * e) of
  // the difference quotient. The per-wave constants are hoisted out of the
  // pixel loops, the style of sea.js.
  const e = 0.5;
  const nw = WAVES.length;
  const wtx = new Float64Array(nw); // k * dir[0]
  const wtz = new Float64Array(nw); // k * dir[1]
  const wph = new Float64Array(nw); // phase - omega * t
  const wcx = new Float64Array(nw); // amp * sin(k * dir[0] * e) / e
  const wcz = new Float64Array(nw); // amp * sin(k * dir[1] * e) / e
  for (let i = 0; i < nw; i++) {
    const w = WAVES[i];
    wtx[i] = w.k * w.dir[0];
    wtz[i] = w.k * w.dir[1];
    wph[i] = w.phase - w.omega * t;
    wcx[i] = (w.amp * Math.sin(w.k * w.dir[0] * e)) / e;
    wcz[i] = (w.amp * Math.sin(w.k * w.dir[1] * e)) / e;
  }

  for (let py = py0; py < height; py++) {
    const sy = py + 0.5;
    // Row-constant part of the ray direction, before right * s.
    const ax = fx * focal + ux * (hh - sy);
    const ay = fy * focal + uy * (hh - sy);
    const az = fz * focal + uz * (hh - sy);

    for (let px = 0; px < width; px++) {
      const s = px + 0.5 - hw;
      const vx = ax + rx * s;
      const vy = ay + ry * s;
      const vz = az + rz * s;
      const inv = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz);
      const dx = vx * inv;
      const dy = vy * inv;
      const dz = vz * inv;

      // 1. The ray must go down to the water.
      if (dy >= -1e-6) continue;

      // 2. Where it meets the plane y = 0: P = cam.pos + dist * D.
      const dist = -cy / dy;
      if (!(dist > 0)) continue;
      const wx = cx + dx * dist;
      const wz = cz + dz * dist;

      // 3. Cone mask: the angle between the water point (as seen from the
      // lamp) and the beam direction.
      const lx = wx - lx0;
      const lz = wz - lz0;
      const ldist = Math.sqrt(lx * lx + lz * lz);
      if (ldist < 1e-6) continue;
      let cosA = (lx * dx0 + lz * dz0) / ldist;
      if (cosA > 1) cosA = 1;
      else if (cosA < -1) cosA = -1;
      const angle = Math.acos(cosA);
      const mask = Math.exp(-(angle * angle) * invSpread2);
      // Only pixels inside the cone pay for the wave normal below.
      if (mask < 0.01) continue;

      // 4. Distance fade.
      const fade = Math.exp(-ldist * invReach);

      // 5. Wave normal: central differences of waveHeight with step e, in
      // the hoisted style of sea.js (see the coefficients above). One cos
      // per wave gives both difference quotients.
      let dhx = 0;
      let dhz = 0;
      for (let w = 0; w < nw; w++) {
        const c = Math.cos(wtx[w] * wx + wtz[w] * wz + wph[w]);
        dhx += wcx[w] * c;
        dhz += wcz[w] * c;
      }
      const nl = 1 / Math.sqrt(dhx * dhx + 1 + dhz * dhz);
      const nx = -dhx * nl;
      const ny = nl;
      const nz = -dhz * nl;

      // 6. Sparkle: Lv from the water to the lamp, V from the water to the
      // camera (= -D), H the half vector.
      const lvx = lx0 - wx;
      const lvy = ly0; // P[1] = 0
      const lvz = lz0 - wz;
      const ll = 1 / Math.sqrt(lvx * lvx + lvy * lvy + lvz * lvz);
      const hvx = lvx * ll - dx; // Lv + V
      const hvy = lvy * ll - dy;
      const hvz = lvz * ll - dz;
      const hl = Math.sqrt(hvx * hvx + hvy * hvy + hvz * hvz);
      let ndh = 0;
      if (hl > 0) {
        ndh =
          nx * (hvx / hl) + ny * (hvy / hl) + nz * (hvz / hl);
      }
      const spec = Math.pow(Math.max(0, ndh), sharpness);

      // 7. Add the light.
      const a = strength * mask * fade * (sheen + invSheen * spec);
      const i4 = (py * width + px) * 4;
      d[i4] += cr * a;
      d[i4 + 1] += cg * a;
      d[i4 + 2] += cb * a;
    }
  }
}