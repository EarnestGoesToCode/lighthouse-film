// Scene constants and per-frame drawing: the whole film frame in one call.
// Must also run in a browser, so no Node imports here.
import { createBuffer } from './buffer.js';
import { cameraAt } from './timeline.js';
import { envAt } from './env.js';
import { drawSky, sunGlow, sunDirAt } from './sky.js';
import { drawClouds } from './clouds.js';
import { horizonY } from './camera.js';
import { drawSea } from './sea.js';
import { drawSeaGlint } from './seaglint.js';
import { allModels, windowCentres, LAMP_POS } from './models.js';
import { drawFaces } from './render3d.js';
import { drawGroundFx, sceneDepth } from './groundfx.js';
import { drawRockFx } from './rockfx.js';
import { drawSurf } from './surf.js';
import { makeShade } from './lighting.js';
import { drawBeam, drawGlow, beamFacing } from './beam.js';
import { clearLayer, compositeLayer, bloom, vignette } from './post.js';

export const WIDTH = 1280, HEIGHT = 720, FPS = 30, FRAMES = 900;

// The models and the windows are built once at module load, not per frame.
const MODELS = allModels();
const WINDOWS = windowCentres();

// The 2x layer the models are antialiased into, the per-pixel face ids the
// ground fx and the depth pass read, and the scene depth the beam is hidden
// behind. Kept between calls; they are only re-created when the frame size
// changes. The ids are cleared and the depth is refilled on every call, so
// nothing leaks from one frame into the next.
let layer = null;
let ids = null;
let depth = null;
// The { data, width, height } object handed to drawBeam as its depth, kept
// between calls like the arrays it wraps.
const depthOpts = { data: null, width: 0, height: 0 };

// Closes the seam under the sun: the sea gets the same sun glow the sky has,
// so the two meet at the horizon with no hard line. Every sea pixel adds
// sunGlow(gdot, 0, dusk) * hazeFactor times the glow colour [255, 170, 70],
// exactly as the old placeholder sea did. Plain numbers only, no per-pixel
// allocation; writes straight into buf.data on top of the real sea.
function drawSunSeam(buf, cam, dusk) {
  const { width, height, data } = buf;
  const start = Math.max(0, Math.min(height, Math.ceil(horizonY(cam))));
  if (start >= height) return;

  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const [sunX, sunY, sunZ] = sunDirAt(dusk);
  const w2 = width / 2;
  const h2 = height / 2;
  const focal = cam.focal;
  const camY = cam.pos[1];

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
      const hazeFactor =
        dist === Infinity ? 1 : 1 - Math.exp(-dist * 0.0025);
      const gdot = (dx * sunX + dy * sunY + dz * sunZ) / len;
      const glow = sunGlow(gdot, 0, dusk) * hazeFactor;
      if (glow > 0) {
        const i = row + x * 4;
        data[i] += 255 * glow;
        data[i + 1] += 170 * glow;
        data[i + 2] += 70 * glow;
      }
    }
  }
}

// Draws the whole film frame into buf. opts = { models = true, beam = true,
// post = true }: each step can be switched off (the tests compare them).
export function renderLayers(buf, frame, opts = {}) {
  const { models = true, beam = true, post = true } = opts;

  // 1. The moving camera and the per-frame environment.
  const cam = cameraAt(frame, buf.width, buf.height);
  const env = envAt(frame);

  // 2. The sky.
  drawSky(buf, cam, env.dusk);

  // 3. The clouds over the sky, lit for the time of day: warm and bright
  //    over the sunset, cooling and dimming into the night so the stars
  //    still read through them. Part of the sky, so it is not behind any
  //    of the opts switches.
  drawClouds(buf, cam, env.t, env.clouds);

  // 4. The real sea, then the sun glow that closes the seam under the sun.
  //    The glow is gone by dusk 0.6 (sunGlow strength 0): skip the pass.
  drawSea(buf, cam, env.t, env.sea);
  if (env.dusk < 0.6) drawSunSeam(buf, cam, env.dusk);

  // 5. The beam's light on the water: where the beam cone meets the sea a
  //    soft pool of light with sparkle on the wave slopes inside it. It is
  //    part of the beam, so it runs only when the beam is not switched off.
  if (beam !== false) {
    drawSeaGlint(buf, cam, env.t, { lamp: LAMP_POS, ...env.glint });
  }

  // 6. The models, antialiased in a 2x layer and composited on top. The
  //    ground fx run on the layer with the ids, so they are antialiased
  //    with everything else; the scene depth then hides the beam behind
  //    the land.
  if (models) {
    const lw = 2 * buf.width;
    const lh = 2 * buf.height;
    if (!layer || layer.width !== lw || layer.height !== lh) {
      layer = createBuffer(lw, lh);
      ids = new Uint16Array(lw * lh);
      depth = new Float32Array(lw * lh);
    }
    clearLayer(layer);
    const cam2 = cameraAt(frame, lw, lh);
    ids.fill(0);
    drawFaces(layer, cam2, MODELS, makeShade(env.shade), ids);
    // The rock detail: mottling and soft strata on the steep faces, straight
    // after the faces and before the ground fx, so the contact shadows and
    // the light pools darken and light the textured rock rather than the
    // other way round.
    drawRockFx(layer, cam2, MODELS, ids, env.rock);
    drawGroundFx(layer, cam2, MODELS, ids, env.ground);
    // The surf: the foam where the rock meets the sea, on the 2x layer with
    // the ids so it is antialiased with everything else. env.surf carries
    // every drawSurf option but the t, which scene.js adds here.
    drawSurf(layer, cam2, MODELS, ids, { t: env.t, ...env.surf });
    compositeLayer(buf, layer, 2);
    sceneDepth(cam2, MODELS, ids, depth);
    depthOpts.data = depth;
    depthOpts.width = lw;
    depthOpts.height = lh;
  }

  // 7. The beam, the lamp glow and the window glows.
  if (beam) {
    const beamOpts = {
      lamp: LAMP_POS,
      dir: env.beam.dir,
      strength: env.beam.strength,
    };
    if (models) beamOpts.depth = depthOpts;
    drawBeam(buf, cam, beamOpts);
    const facing = beamFacing(cam, LAMP_POS, env.beam.dir) * env.beam.strength;
    drawGlow(buf, cam, LAMP_POS, {
      strength: env.lights.lamp * (0.9 + 1.5 * facing),
      radius: 3 + 16 * facing,
      ...env.flare(facing),
    });
    for (const w of WINDOWS) {
      const v = env.lights[w.light];
      if (v > 0) {
        drawGlow(buf, cam, w.pos, {
          strength: 0.35 * v,
          radius: 1.2,
          minPixels: 2,
          colour: [255, 190, 110],
        });
      }
    }
  }

  // 8. Bloom and vignette.
  if (post) {
    bloom(buf, { threshold: 215, radius: 24, amount: 0.42 });
    vignette(buf, 0.25);
  }
}

// The whole frame, everything on.
export function renderFrame(buf, frame) {
  renderLayers(buf, frame);
}