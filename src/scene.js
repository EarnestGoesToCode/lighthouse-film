// Scene constants and per-frame drawing. Must also run in a browser,
// so no Node imports here.
import { createCamera, horizonY } from './camera.js';
import { duskAt, drawSky, horizonColor, SUN_DIR } from './sky.js';
import { mixColor, hash2 } from './color.js';

export const WIDTH = 1280, HEIGHT = 720, FPS = 30, FRAMES = 900;

// The sea placeholder: a dark blue-green that darkens with dusk.
const SEA_BASE = [16, 58, 60];
const SEA_DARK = [5, 16, 24];
const SEA_HAZE_DENSITY = 0.0025;

// Every pixel at or below the horizon: the pixel's ray intersected with the
// plane y = 0 gives the distance, and the sea colour is hazed into the
// horizon colour by that distance. Same maths as applyHaze, inlined to avoid
// per-pixel allocations; writes straight into buf.data.
function drawSea(buf, cam, dusk) {
  const { width, height, data } = buf;
  const start = Math.max(0, Math.min(height, Math.ceil(horizonY(cam))));
  if (start >= height) return;

  const [seaR, seaG, seaB] = mixColor(SEA_BASE, SEA_DARK, dusk);
  const [horR, horG, horB] = horizonColor(dusk);
  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const w2 = width / 2;
  const h2 = height / 2;
  const focal = cam.focal;
  const camY = cam.pos[1];

  // The sea reflects the sun glow, scaled by the haze factor: full strength
  // at the horizon (where it meets the sky, so there is no hard line) and
  // nearly nothing close to the camera. Same glow colour as drawSky.
  const glowStrength = Math.min(1, Math.max(0, 1 - dusk / 0.6));
  const [sunX, sunY, sunZ] = SUN_DIR;

  for (let y = start; y < height; y++) {
    const vUp = h2 - y;
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const sx = x - w2;
      const dx = fx * focal + rx * sx + ux * vUp;
      const dy = fy * focal + ry * sx + uy * vUp;
      const dz = fz * focal + rz * sx + uz * vUp;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const dirY = dy / len;
      // Distance from the camera to the plane y = 0 along this ray.
      const dist = dirY < 0 ? -camY / dirY : Infinity;
      const f =
        dist === Infinity ? 1 : 1 - Math.exp(-dist * SEA_HAZE_DENSITY);
      let r = seaR + (horR - seaR) * f;
      let g = seaG + (horG - seaG) * f;
      let b = seaB + (horB - seaB) * f;
      if (glowStrength > 0) {
        const gdot = (dx * sunX + dy * sunY + dz * sunZ) / len;
        if (gdot > 0) {
          const glow = glowStrength * Math.pow(gdot, 24) * f;
          r += 217 * glow;
          g += 153 * glow;
          b += 85 * glow;
        }
      }
      const dither = hash2(x, y) - 0.5;
      const i = row + x * 4;
      data[i] = r + dither;
      data[i + 1] = g + dither;
      data[i + 2] = b + dither;
      data[i + 3] = 255;
    }
  }
}

export function renderFrame(buf, frame) {
  // Fixed camera for now; the camera path is a later ticket.
  const cam = createCamera({
    pos: [0, 6, -600],
    target: [30, 40, 0],
    fov: 40,
    width: buf.width,
    height: buf.height,
  });
  const dusk = duskAt(frame);
  drawSky(buf, cam, dusk);
  drawSea(buf, cam, dusk);
}