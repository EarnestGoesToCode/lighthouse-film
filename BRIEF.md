# Pilot brief: a 30-second film that looks 3D, drawn in 2D

## Goal
A 30-second, one-take animated shot at 1280x720, 30 fps (900 frames), that looks like
a real 3D scene but is drawn with plain 2D drawing: no WebGL, no 3D library.
Depth comes from tricks the crew writes itself: perspective projection, painter's
order (far to near), parallax layers, atmospheric haze, shading by light direction,
soft shadows, fog and light bloom.

## Scene (the human may change this)
A lighthouse on a rocky headland at dusk. The camera drifts slowly toward it over
the sea while the sky darkens, the beam starts turning, waves roll in, and lights
come on in a few houses on the cliff. Ends on the beam sweeping past the camera.

## How it is built (zero installs)
- Plain JavaScript (ES modules) that runs in Node and in the browser.
- The renderer draws into its own RGBA pixel buffer. Node writes frames as PNG
  with the built-in zlib, so no npm packages are needed.
- `node render.js --frame 450` writes one still to out/frame-0450.png.
- `node render.js --all` writes all 900 frames. If ffmpeg is present, it also
  joins them into out/film.mp4.
- `index.html` plays the same scene live in a browser through a canvas.

## Suggested ticket order
1. Pixel buffer, PNG writer and render.js CLI (a solid-colour frame).
2. Camera and perspective projection math, with unit tests.
3. Sky gradient with time of day, and haze by distance.
4. Polygon fill with depth sorting; the headland and lighthouse as simple shapes.
5. Shading by light direction, then soft shadows.
6. Sea: wave bands with parallax and highlights.
7. Lighthouse beam and glow (additive light, bloom).
8. Camera path and timing over 30 s; index.html live player.
9. Polish passes chosen by the director after looking at stills.

## How the director checks work
- Tests: `node --test` must pass (math, PNG writer, frame size).
- Looks: after each visual ticket, the director looks at one still, the frame that shows
  the change best. A still that looks flat or wrong is a send-back,
  with notes on what to change.
- Speed: one frame should render in under 1 second, so the full film takes
  under 15 minutes.

## Budget
The director keeps its own messages short and reviews stills, not every line of code.
