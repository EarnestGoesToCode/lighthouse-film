// The sea: a receding water plane with swell lines, sky reflection, a
// glitter path under the sun and haze. Sea level is the plane y = 0.
// No Node imports; browser-safe. No Math.random.

import { horizonY } from './camera.js';

const G = 9.81; // gravity, m/s^2

function makeWave(dir, length, amp, phase) {
  const len = Math.hypot(dir[0], dir[1]);
  const k = (2 * Math.PI) / length;
  return {
    dir: [dir[0] / len, dir[1] / len],
    length,
    amp,
    phase,
    k,
    omega: Math.sqrt(G * k),
  };
}

// The swell set. The main swell travels towards +z (towards the land).
export const WAVES = [
  makeWave([0.2, 1], 60, 0.6, 0.0),
  makeWave([-0.35, 1], 31, 0.3, 2.1),
  makeWave([0.6, 0.8], 13, 0.12, 4.2),
  makeWave([-0.7, 0.7], 5.5, 0.05, 5.3),
];

// Sea surface height in metres at [x, z] at time t (seconds).
export function waveHeight(x, z, t) {
  let h = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    h += w.amp * Math.sin(w.k * (w.dir[0] * x + w.dir[1] * z) - w.omega * t + w.phase);
  }
  return h;
}

// Fills every pixel with y >= horizonY(cam) (rows from Math.ceil(horizonY)
// down) with the sea. env = { sky, deep, haze, hazeDensity, sunDir,
// sunColour, sunStrength }: sky(elevation) is the sky colour for elevation
// 0 (horizon) to 1 (straight up), deep is the dark water colour, haze the
// horizon colour, hazeDensity per metre, sunDir a normalized world vector,
// sunColour [r, g, b], sunStrength 0..1.
//
// Speed: no array allocation per pixel; env.sky is sampled into a 256-entry
// lookup table once per call; per-wave constants are precomputed outside the
// pixel loops; plain numbers in the inner loop; alpha is always 255.
export function drawSea(buf, cam, t, env) {
  const py0 = Math.max(0, Math.ceil(horizonY(cam)));
  if (py0 >= buf.height) return; // horizon below the screen: nothing to draw

  // Sky lookup table, sampled once per call.
  const lut = new Float64Array(768);
  for (let i = 0; i < 256; i++) {
    const c = env.sky(i / 255);
    lut[i * 3] = c[0];
    lut[i * 3 + 1] = c[1];
    lut[i * 3 + 2] = c[2];
  }

  // Per-wave constants, outside the pixel loops.
  const nw = WAVES.length;
  const wk = new Float64Array(nw);
  const wdx = new Float64Array(nw);
  const wdz = new Float64Array(nw);
  const wamp = new Float64Array(nw);
  const wlen = new Float64Array(nw);
  const wpt = new Float64Array(nw);
  for (let i = 0; i < nw; i++) {
    const w = WAVES[i];
    wk[i] = w.k;
    wdx[i] = w.k * w.dir[0];
    wdz[i] = w.k * w.dir[1];
    wamp[i] = w.amp;
    wlen[i] = w.length;
    wpt[i] = w.phase - w.omega * t;
  }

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
  const sdx = env.sunDir[0];
  const sdy = env.sunDir[1];
  const sdz = env.sunDir[2];
  const scr = env.sunColour[0];
  const scg = env.sunColour[1];
  const scb = env.sunColour[2];
  const sunStrength = env.sunStrength;
  const hazeDensity = env.hazeDensity;
  const hazr = env.haze[0];
  const hazg = env.haze[1];
  const hazb = env.haze[2];
  const deepR = env.deep[0];
  const deepG = env.deep[1];
  const deepB = env.deep[2];
  const invFocalCy = 1 / (focal * cy);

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

      const i4 = (py * width + px) * 4;
      if (dy >= 0) {
        // Cannot happen below the horizon; paint haze so there is never
        // a hole or a hard line.
        d[i4] = hazr;
        d[i4 + 1] = hazg;
        d[i4 + 2] = hazb;
        d[i4 + 3] = 255;
        continue;
      }

      // 1. Ray hits the plane y = 0.
      const dist = -cy / dy;
      const wx = cx + dx * dist;
      const wz = cz + dz * dist;

      // 2. + 3. Wave slope with the distance fade: a wave is fully shown
      // when one wavelength covers 12 or more pixels and is gone below 3
      // pixels, so fine stripes fade out smoothly instead of turning to
      // noise.
      const footprint = dist * dist * invFocalCy;
      const invFoot = 1 / footprint;
      let dhx = 0;
      let dhz = 0;
      for (let w = 0; w < nw; w++) {
        let f = (wlen[w] * invFoot - 3) / 9;
        if (f < 0) f = 0;
        else if (f > 1) f = 1;
        const c = Math.cos(wdx[w] * wx + wdz[w] * wz + wpt[w]);
        dhx += f * wamp[w] * wdx[w] * c;
        dhz += f * wamp[w] * wdz[w] * c;
      }
      // Normal = normalize([-dhdx, 1, -dhdz]).
      const nl = 1 / Math.sqrt(dhx * dhx + 1 + dhz * dhz);
      const nx = -dhx * nl;
      const ny = nl;
      const nz = -dhz * nl;

      // V from the water to the camera.
      const vvx = cx - wx;
      const vvy = cy;
      const vvz = cz - wz;
      const vl = 1 / Math.sqrt(vvx * vvx + vvy * vvy + vvz * vvz);
      const Vx = vvx * vl;
      const Vy = vvy * vl;
      const Vz = vvz * vl;

      // 4. Fresnel and the reflected direction R = reflect(-V, N).
      const dt = Vx * nx + Vy * ny + Vz * nz;
      let dn = dt;
      if (dn < 0) dn = 0;
      const fr = 0.02 + 0.98 * Math.pow(1 - dn, 5);
      const Rx = -Vx + 2 * dt * nx;
      const Ry = -Vy + 2 * dt * ny;
      const Rz = -Vz + 2 * dt * nz;

      // Sky reflection from the lookup table.
      let e = Ry;
      if (e < 0) e = 0;
      else if (e > 1) e = 1;
      const li = (((e * 255 + 0.5) | 0) * 3);
      let r = deepR + (lut[li] - deepR) * fr;
      let g = deepG + (lut[li + 1] - deepG) * fr;
      let b = deepB + (lut[li + 2] - deepB) * fr;

      // 5. Glitter path under the sun.
      if (sunStrength > 0) {
        const gd = Rx * sdx + Ry * sdy + Rz * sdz;
        if (gd > 0) {
          const gl = sunStrength * Math.pow(gd, 250);
          r += scr * gl;
          g += scg * gl;
          b += scb * gl;
        }
      }

      // 6. Haze towards the horizon.
      const hf = 1 - Math.exp(-dist * hazeDensity);
      r += (hazr - r) * hf;
      g += (hazg - g) * hf;
      b += (hazb - b) * hf;

      // 7. Dither by a small hash of (x, y), +-0.5.
      let n = (Math.imul(px, 374761393) + Math.imul(py, 668265263)) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      n ^= n >>> 16;
      const dither = (n >>> 0) / 4294967296 - 0.5;

      d[i4] = r + dither;
      d[i4 + 1] = g + dither;
      d[i4 + 2] = b + dither;
      d[i4 + 3] = 255;
    }
  }
}