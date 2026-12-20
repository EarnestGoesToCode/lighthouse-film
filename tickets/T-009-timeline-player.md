Status: in progress (qwen-1)

# T-009: Camera path, timeline, and the index.html live player

## Goal
One module that says, for any frame 0..899, where the camera is, which lights
are on and where the beam points; and a browser page that plays the scene
live on a canvas. This ticket does NOT touch src/scene.js (the scene ticket
will call the timeline later).

## Files this ticket may touch
- src/timeline.js
- src/player.js
- index.html
- tools/serve.js
- test/timeline.test.js
- test/browser-safe.test.js

Read first (do not edit): src/camera.js, src/mathutil.js, src/vec3.js,
src/models.js (for `LAMP_POS`), src/scene.js, src/buffer.js, render.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. 30 frames per second, 900 frames,
`t = frame / 30` seconds. Every function accepts fractional frames.

**src/timeline.js**
- `timeAt(frame)` -> seconds.
- `cameraAt(frame, width = 1280, height = 720)` -> a camera from
  `createCamera`, `fov: 40`. With `p = frame / 899` and `e = smoothstep(0, 1, p)`:
  - `pos.z` from -600 to -165 using `mix(-600, -165, 0.35 * p + 0.65 * e)` (always
    moving, slow start and slow end);
  - `pos.x` from 0 to -22 by `e` (a slight arc to the left, for parallax);
  - `pos.y` = `mix(6, 9.5, e) + 0.22 * Math.sin(t * 2 * Math.PI / 7)` (gentle bob
    like a boat on the swell);
  - `target` = `[30, mix(40, 44, e), 0]`.
- `lightsAt(frame)` -> `{ lamp, house0, house1, house2 }`, each 0..1:
  `lamp` rises 0 to 1 from t = 8.0 to 9.5 (smoothstep). Houses switch on at
  t = 13.0 (`house1`), 17.5 (`house0`), 21.0 (`house2`): each rises 0 to 1 in
  0.25 s, and never goes back down.
- `beamAt(frame)` -> `{ strength, dir }`: `strength` rises 0 to 1 from t = 9.5 to
  12 (smoothstep), stays 1. `dir` is a normalized horizontal vector
  `[x, 0, z]` that turns at a constant rate, one turn every 7.5 s, clockwise
  seen from above, with the phase set so that at frame 899 it points exactly
  from `LAMP_POS` towards `cameraAt(899).pos` (ignoring height). So the beam
  also crosses the camera direction about every 7.5 s before that.
- `export const BEAM_PERIOD = 7.5;`

**src/player.js** (browser only): imports `WIDTH, HEIGHT, FPS, FRAMES, renderFrame`
from ./scene.js and `createBuffer` from ./buffer.js. Finds
`<canvas id="film">`, makes one buffer, and on each `requestAnimationFrame`
computes the frame from elapsed time (`Math.floor(elapsed * FPS) % FRAMES`, so
it loops and keeps real-time speed even if rendering is slow), calls
`renderFrame(buf, frame)` and shows it with
`ctx.putImageData(new ImageData(buf.data, WIDTH, HEIGHT), 0, 0)`. Controls:
a Play/Pause button (`id="play"`), a range slider (`id="scrub"`, 0..899) that
shows and sets the frame, and a text readout (`id="info"`) with the frame
number, time in seconds and the render time of the last frame in ms. Skip
rendering when the frame number has not changed.

**index.html**: a dark page with the title "Lighthouse", the canvas
(1280x720, scaled down with CSS to fit the window, keeping 16:9), the
controls, and `<script type="module" src="./src/player.js"></script>`.
No external files or CDNs.

**tools/serve.js** (Node only, built-ins only): a small static file server for
this folder so ES modules load: `node tools/serve.js [port]` (default 8080),
correct content types for .html, .js, .png, .mp4, refuses paths outside the
folder, prints the URL.

## Done when
- The test command below passes (whole suite).
- test/timeline.test.js covers: `cameraAt(0)` is at `[0, about 6, -600]` and
  `cameraAt(899)` at `[-22, about 9.5, -165]` (y within 0.3); the camera z never
  decreases across all 900 frames and no step between two frames is larger
  than 1.2 m (smooth, no jumps); the lamp target projects inside the frame at
  every 30th frame; lights are 0 at frame 0, each only ever rises, the order
  of switching on is lamp, house1, house0, house2, and all are 1 at frame 899;
  beam strength is 0 before t = 9.5 and 1 after t = 12; `dir` is unit length
  and horizontal at every frame; at frame 899 `dir` points at the camera
  (dot with the horizontal lamp-to-camera direction above 0.9999); the angle
  between `dir` at frames f and f + 225 (7.5 s) is 0; fractional frames work.
- test/browser-safe.test.js: starting from src/player.js, follow every
  relative `import ... from './x.js'` and check that no file reached contains
  `node:` or imports a bare package name, and that index.html contains
  `id="film"`, `id="play"`, `id="scrub"`, `id="info"` and the module script tag.
- `node tools/serve.js` starts, and `curl -s -o /dev/null -w "%{http_code} %{content_type}" http://localhost:8080/src/player.js`
  prints `200 text/javascript` (charset suffix allowed). Stop the server afterwards.

## Test
```
./test.sh
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
