Status: in progress (qwen-2)

# T-004: Polygon fill with depth sorting; headland, lighthouse and houses

## Goal
Solid 3D shapes drawn with plain 2D polygon fills: a rocky headland, a
lighthouse on it and three small houses, projected with src/camera.js and
painted far to near. This ticket does NOT touch src/scene.js (T-003 owns it
right now). A preview script renders the models alone so the boss can look.

## Files this ticket may touch
- src/raster.js
- src/mesh.js
- src/render3d.js
- src/models.js
- tools/preview.js
- test/raster.test.js
- test/mesh.test.js
- test/render3d.test.js
- test/models.test.js

Read first (do not edit): src/buffer.js, src/vec3.js, src/mathutil.js, src/camera.js, src/png.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`: everything is repeatable.
World: metres, `+x` right, `+y` up, `+z` away from the camera, sea at `y = 0`.

**src/raster.js**
- `fillPolygon(buf, pts, colour, alpha = 1)`. `pts` is `[[x, y], ...]` in
  screen pixels (floats), 3 or more points, convex or concave. `colour` is
  `[r, g, b]`. Scanline fill, even-odd rule. A pixel is filled when its centre
  `(px + 0.5, py + 0.5)` is inside. No antialiasing (a later ticket
  supersamples the whole frame). Clip to the buffer: points far off-screen must
  not throw and must not loop over off-screen rows or columns.
- Watertight: two polygons that share an edge fill every pixel along that edge
  exactly once (no gap, no double fill). Write straight into `buf.data` when
  `alpha` is 1, blend otherwise.

**src/mesh.js**. A face is `{ pts: [[x, y, z], ...], colour: [r, g, b] }`:
flat, convex, 3 or 4 points.
- `faceNormal(face)` = `normalize(cross(sub(p1, p0), sub(p2, p0)))`. Every
  builder below must order its points so this normal points OUTWARD.
- `faceCentre(face)` = average of the points.
- `box(min, max, colour)` -> 6 faces.
- `frustum(centre, y0, y1, r0, r1, sides, colour, caps = true)` -> a tapered
  round tower around the vertical line through `centre = [x, z]`: radius `r0`
  at height `y0`, `r1` at `y1`; `sides` flat quads; top and bottom caps as
  triangle fans when `caps` is true. `r1 = 0` gives a cone (use triangles).
- `gableRoof(min, max, ridgeHeight, colour)` -> pitched roof over the box
  footprint: two sloped quads and two end triangles, ridge along the longer side.

**src/render3d.js**
- `drawFaces(buf, cam, faces, shade = null)`:
  1. skip faces that point away: `dot(faceNormal, faceCentre - cam.pos) >= 0`;
  2. move points into camera space (`worldToCamera`) and clip the polygon
     against the near plane `zc = cam.near` (Sutherland-Hodgman), so a face that
     is partly behind the camera is cut, not dropped and not garbage;
  3. sort the remaining faces by camera depth of the face centre, far first;
  4. fill each with `fillPolygon`. Colour is `face.colour`, or
     `shade(face, normal, centre, depth)` when `shade` is given (it returns `[r, g, b]`).
  Returns the number of faces drawn.

**src/models.js**
- `heightAt(x, z)` -> ground height in metres, 0 where there is sea. The
  headland is a promontory: sea to the left and in front (towards `-z`), land
  running off to the right. Tip near `x = -100`, steep cliff along the front
  near `z = -60`, a fairly flat top about 22 to 28 m high with gentle bumps
  (smooth value noise built from `hash2`-style integer hashing, written in this
  file), rising slowly to about 35 m at `x = 500`. Cliffs must be steep, not a
  smooth dome. Suggested: `24 * Math.pow(land * front * back, 0.6) + bumps + rise`
  with `land = smoothstep(-110, -40, x)`, `front = smoothstep(-75, -45, z)`,
  `back = 1 - smoothstep(110, 155, z)`.
- `headland()` -> faces: a triangle grid over `x` -120..520 and `z` -80..160,
  20 m cells, two triangles per cell, heights from `heightAt`. Drop triangles
  whose three heights are all 0. Colour per triangle: grass green where the
  triangle is nearly flat (`normal[1] > 0.85`), grey-brown rock where steep,
  each varied a little (about +-8 per channel) by a hash of the cell so facets
  read separately.
- `LIGHTHOUSE_POS = [30, heightAt(30, 0), 0]` and `lighthouse()` -> faces, all
  built from `frustum` with 16 sides: white tower 26 m tall, radius 4.5 m at
  the base to 3.2 m at the top, with two red bands (stack several frusta);
  a dark gallery deck (radius 4.6, 0.8 m thick); a pale yellow lantern room
  (radius 2.4, 3.5 m tall); a dark red cone roof (radius 2.9 to 0, 2.6 m tall).
- `LAMP_POS` -> `[x, y, z]` centre of the lantern room (the beam ticket uses it).
- `HOUSE_SITES` -> three `[x, z]` sites right of the lighthouse, e.g.
  `[110, 30]`, `[155, 60]`, `[205, 15]`, and `houses()` -> faces: each a
  `box` about 10 x 6 x 7 m sitting on `heightAt`, with a `gableRoof`, walls
  off-white, roofs dark slate.
- `allModels()` -> `[...headland(), ...lighthouse(), ...houses()]`.

**tools/preview.js** (Node only): renders `allModels()` on a flat background
`clear(buf, 96, 110, 140)` at 1280x720 and writes three PNGs with `encodePNG`:
- `out/preview-1.png`: `createCamera({ pos: [0, 6, -600], target: [30, 40, 0], fov: 40 })`
- `out/preview-2.png`: `pos: [-40, 10, -160], target: [30, 40, 0], fov: 40`
- `out/preview-3.png`: `pos: [-220, 90, -220], target: [60, 20, 20], fov: 40`
Pass a simple throwaway `shade` so the shapes read: multiply `face.colour` by
`0.5 + 0.5 * Math.max(0, dot(normal, L))` with `L = normalize([-0.5, 0.6, -0.6])`.
Print each file name and its render time.

## Done when
- The test command below passes (the whole suite, including the older tests).
- test/raster.test.js: a 10x10 axis-aligned square at integer corners fills
  exactly 100 pixels; a concave L shape fills the exact expected count; two
  triangles sharing a diagonal, each drawn with alpha 0.5 over black, leave no
  pixel untouched and none blended twice inside their union; a huge polygon
  with points at +-1e6 fills the whole buffer without throwing and in under
  100 ms; a polygon fully off-screen changes nothing.
- test/mesh.test.js: for `box`, `frustum` (also with `r1 = 0`) and
  `gableRoof`, every face normal points away from the solid's centre; face
  counts are right.
- test/render3d.test.js: a near face covers a far face whichever order they
  are passed in; a face pointing away is not drawn; a face fully behind the
  camera is skipped; a face crossing the near plane draws some pixels and does
  not throw; `shade` is called and its colour is used.
- test/models.test.js: `heightAt(30, 0)` is between 18 and 32;
  `heightAt(-300, 0)` and `heightAt(0, -200)` are 0; `heightAt` never returns
  a negative number or NaN on a sample grid; `allModels()` gives the same
  result twice; fewer than 3000 faces; every lighthouse point is at or above
  `LIGHTHOUSE_POS[1] - 1`; drawing `allModels()` at 1280x720 takes under 300 ms.
- `node tools/preview.js` writes the three PNGs. The boss looks at them: the
  headland must read as a cliff with a flat top, the lighthouse as a round
  tapered tower with bands, lantern and roof, the houses as houses. No holes,
  no faces drawn in the wrong order, no cracks between triangles.

## Test
```
./test.sh
node tools/preview.js
```

## Notes from the boss
### Send-back 1 (raster, mesh, render3d, lighthouse and houses are accepted; only src/models.js and test/models.test.js change)
Looked at the three previews. The headland does not read as a cliff: it is a
30 degree ramp (24 m rise over 40 m) with a ruler-straight edge, painted in
red/green/grey stripes. Fix in `heightAt` and `headland()`:
1. Steep cliff. Use 10 m cells (64 x 24) and make the rise happen within about
   12 m: `front = smoothstep(-66, -54, zz)`, `land = smoothstep(-108, -94, xx)`.
   The face limit in the test becomes 4000.
2. Irregular coastline. Warp the inputs before the masks so the cliff line
   wanders about +-12 m with coves and buttresses:
   `zz = z + 24 * (valueNoise(x / 45, 3.7) - 0.5)`, `xx = x + 24 * (valueNoise(9.1, z / 45) - 0.5)`.
3. Rougher rock. Add a second, finer bump (period about 25 m, +-1.5 m) on top
   of the existing one, scaled by `mask` so the sea stays exactly 0.
4. Colour. Do not vary the three channels separately (that gave the patchwork).
   Use ONE brightness factor per triangle: `base * (0.92 + 0.16 * hash)`, with a
   different hash for the two triangles of a cell. Rock is one grey-brown hue.
5. Sink the lighthouse tower base and the house boxes 1 m into the ground so no
   gap shows on bumpy ground (`LIGHTHOUSE_POS` and `LAMP_POS` stay as specified).
Keep `heightAt(30, 0)` between 18 and 32 and the other test limits. Re-run
`./test.sh` and `node tools/preview.js`.

### Send-back 2 (only src/models.js and test/models.test.js change)
Cliff, coastline and colours are now right. One defect left: bright green
grass triangles sit at the foot of the cliff at the waterline (flat triangles
where the mask is just above 0). In `headland()`:
1. Grass only when `normal[1] > 0.85` AND the triangle's mean height is above
   8 m. Everything else is rock.
2. Triangles whose mean height is below 3 m are wet rock: the rock colour
   times 0.7 (before the per-triangle brightness factor).
3. Add a test: no headland face with mean height below 8 m has a colour where
   green is the largest channel.

- Tests use `node:test` and `node:assert/strict` only.
- Look at your own preview PNGs before reporting, if you can.
- Do not touch any file not listed above (not src/scene.js). Ask in your
  report if you need one.
