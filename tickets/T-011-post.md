Status: in progress (qwen-2)

# T-011: Post effects: antialiased layer composite, bloom, vignette

## Goal
Three small image passes that the scene will use: (1) composite a layer that
was drawn at 2x size onto the frame, which antialiases the polygon edges;
(2) bloom, so bright lights bleed softly; (3) a vignette. This ticket does
NOT touch src/scene.js. A preview script shows the result.

## Files this ticket may touch
- src/post.js
- tools/preview-post.js
- test/post.test.js

Read first (do not edit): src/buffer.js, src/raster.js, src/render3d.js,
src/camera.js, tools/preview-light.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. No arrays allocated per pixel.
Scratch arrays may be cached in module variables and reused when sizes match.

**src/post.js**
- `clearLayer(layer)`: sets every byte of `layer.data` to 0 (transparent).
  A "layer" is a normal buffer from `createBuffer` whose alpha means
  coverage: 0 = nothing drawn, 255 = drawn (`fillPolygon` with alpha 1 writes 255).
- `compositeLayer(dst, layer, factor = 2)`: `layer` is `factor` times wider and
  taller than `dst`. For each `dst` pixel, look at its `factor * factor` layer
  pixels: `n` = how many have alpha above 0, `avg` = the average colour of
  those. If `n` is 0 leave the pixel alone; otherwise
  `dst = dst + (avg - dst) * n / (factor * factor)`. dst alpha stays 255.
  Throws an Error if the sizes do not match.
- `bloom(buf, opts)` with `opts = { threshold = 200, radius = 24, amount = 0.6 }`:
  1. Make a quarter-size bright image (each cell = average of a 4x4 block,
     per channel `Math.max(0, value - threshold)`).
  2. Blur it with three passes of a separable box blur (horizontal then
     vertical, running-sum so cost does not depend on the radius) of radius
     `Math.round(radius / 4 / 2)` cells: three box passes look like a gaussian.
  3. Add it back to `buf`, scaled by `amount * 255 / (255 - threshold)`,
     reading the small image with bilinear interpolation so no 4 pixel blocks
     show. Additive only: no pixel ever gets darker. Alpha untouched.
  Does nothing when `amount <= 0`.
- `vignette(buf, amount = 0.25)`: multiplies each pixel by
  `1 - amount * q * q` where `q` is the distance from the centre divided by the
  distance from the centre to a corner (0 at the centre, 1 in the corners).

**tools/preview-post.js** (Node only):
- `out/post-1.png`: the light-3 night scene of tools/preview-light.js at
  `pos [-10, 8, -160], target [30, 42, 0]`, drawn the plain way (models
  straight into the 1280x720 buffer). No post effects.
- `out/post-2.png`: same scene, but the models are drawn into a 2560x1440
  layer (`clearLayer`, a camera made with `width: 2560, height: 1440`, then
  `drawFaces(layer, cam2, allModels(), shade)`) and put on the frame with
  `compositeLayer`; then `bloom(buf, {})` and `vignette(buf)`.
- `out/post-3.png`: a 4x crop-and-enlarge of the lighthouse top from post-1
  (left half) next to the same region from post-2 (right half), nearest
  neighbour, so the edge quality can be compared.
Print each render time and the time of each post pass.

## Done when
- The test command below passes (whole suite).
- test/post.test.js covers: `compositeLayer` with an empty layer changes
  nothing; a fully covered block gives exactly the layer colour; a block with
  2 of 4 pixels covered gives the half-way mix; size mismatch throws; dst
  alpha stays 255. `bloom`: a black image stays black; a single 8x8 white
  square on black keeps its centre at 255, lights up pixels 10 pixels outside
  the square (above 0), leaves pixels 200 pixels away at exactly 0, and the
  glow is symmetric left/right and up/down (within 1); an image with nothing
  above the threshold is unchanged; `amount 0` changes nothing; no pixel gets
  darker on a pseudo-random test image (built with a simple hash, not
  Math.random). `vignette`: centre pixel unchanged, corners darker by the
  given amount (within 1), `amount 0` changes nothing. Speed at 1280x720:
  `compositeLayer` under 60 ms, `bloom` under 60 ms, `vignette` under 25 ms.
- `node tools/preview-post.js` writes the three PNGs. The boss looks at them:
  in post-3 the right half must have clearly smoother edges than the left; in
  post-2 the lantern and lit windows must have a soft halo with no blocks.

## Test
```
./test.sh
node tools/preview-post.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
