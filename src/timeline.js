// The film's timeline: for any frame 0..899 (fractional allowed) this says
// where the camera is, which lights are on and where the beam points.
// 30 frames per second, 900 frames, t = frame / 30 seconds.
// No Node imports; browser-safe.

import { createCamera } from './camera.js';
import { mix, smoothstep } from './mathutil.js';
import { LAMP_POS } from './models.js';

const FPS = 30;
const FRAMES = 900;

// One full turn of the beam takes this many seconds.
export const BEAM_PERIOD = 7.5;

// Seconds since the start of the film for a given frame.
export function timeAt(frame) {
  return frame / FPS;
}

// The camera for a frame: drifting in from the sea towards the lighthouse,
// arcing slightly left for parallax, bobbing gently like a boat on the
// swell, and looking a little higher up the tower as it gets closer.
export function cameraAt(frame, width = 1280, height = 720) {
  const t = timeAt(frame);
  const p = frame / (FRAMES - 1);
  const e = smoothstep(0, 1, p);
  return createCamera({
    pos: [
      mix(0, -22, e),
      mix(6, 9.5, e) + 0.22 * Math.sin((t * 2 * Math.PI) / 7),
      mix(-600, -165, 0.35 * p + 0.65 * e),
    ],
    target: [30, mix(40, 44, e), 0],
    fov: 40,
    width,
    height,
  });
}

// Which lights are on, each 0..1. The lamp rises first; then the houses
// switch on one by one and never go back down.
export function lightsAt(frame) {
  const t = timeAt(frame);
  return {
    lamp: smoothstep(8.0, 9.5, t),
    house1: smoothstep(13.0, 13.25, t),
    house0: smoothstep(17.5, 17.75, t),
    house2: smoothstep(21.0, 21.25, t),
  };
}

// The beam phase is set so that at the last frame it points from the lamp
// exactly at the camera (ignoring height); it turns at a constant rate,
// one turn every BEAM_PERIOD seconds.
const [LAMP_X, , LAMP_Z] = LAMP_POS;
const END_POS = cameraAt(FRAMES - 1).pos;
const A_END = Math.atan2(END_POS[0] - LAMP_X, END_POS[2] - LAMP_Z);

// The beam: how bright it is, and where it points. `dir` is a normalized
// horizontal vector [x, 0, z].
export function beamAt(frame) {
  const t = timeAt(frame);
  const strength = smoothstep(9.5, 12, t);
  const a = A_END + ((2 * Math.PI) / BEAM_PERIOD) * (t - (FRAMES - 1) / FPS);
  return { strength, dir: [Math.sin(a), 0, Math.cos(a)] };
}