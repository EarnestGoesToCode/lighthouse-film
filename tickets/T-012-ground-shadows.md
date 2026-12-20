Status: in progress (qwen-1)

# T-012: Soft shadows and light pools on the ground

## Goal
Soft contact shadows around the lighthouse and the houses, a long soft shadow
stretching away from the sunset, and warm pools of light on the grass in
front of lit windows. Done per pixel, so they are smooth, not faceted: the
renderer records which face each pixel shows, and a second pass re-lights
only the ground pixels. This ticket does NOT touch src/scene.js or src/env.js.

## Files this ticket may touch
- src/raster.js
- src/render3d.js
- src/models.js (only to tag ground faces and export occluders)
- src/groundfx.js
- tools/preview-ground.js
- test/raster.test.js
- test/render3d.test.js
- test/models.test.js
- test/groundfx.test.js

Read first (do not edit): src/camera.js, src/lighting.js, src/sea.js (style
of a fast pixel loop), tools/preview-light.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. No arrays allocated per pixel.

**src/raster.js**: `fillPolygon(buf, pts, colour, alpha = 1, ids = null, id = 0)`.
When `ids` is given (a `Uint16Array` of `buf.width * buf.height`), every pixel
that is filled also gets `ids[py * width + px] = id`. Nothing else changes.

**src/render3d.js**: `drawFaces(buf, cam, faces, shade = null, ids = null)`.
When `ids` is given, each face is filled with `id = (its index in the faces array) + 1`,
so after the call `ids` holds, per pixel, the face seen there (0 = none).
The caller clears `ids` (`ids.fill(0)`) before the call.

**src/models.js**
- Every headland face gets `ground: true`.
- `occluders()` -> `[{ pos: [x, z], radius }]`: the lighthouse (`radius 4.5`)
  and each house (`radius 6`), centres from `LIGHTHOUSE_POS` and `HOUSE_SITES`.

**src/groundfx.js**
- `drawGroundFx(buf, cam, faces, ids, fx)` changes only pixels whose face
  (`faces[ids[i] - 1]`) has `ground: true`. `fx` is
  `{ occluders, ao = 0.55, shadowDir = null, shadowStrength = 0, points = [] }`:
  `shadowDir` is a normalized horizontal `[x, z]` pointing AWAY from the sun;
  `points` are `{ pos: [x, y, z], colour: [r, g, b], strength, radius }`.
  For each such pixel:
  1. World point `P`: intersect the view ray through the pixel centre with
     the plane of that face (plane normal and offset computed once per face
     and cached in typed arrays for the call, not per pixel).
  2. Contact shadow: for each occluder, `g = Math.max(0, horizontal distance from P to its centre - radius)`,
     `k = ao * Math.exp(-(g * g) / 36)`; `light *= 1 - k`.
  3. Long shadow (only when `shadowStrength > 0`): for each occluder, with
     `v = P.xz - centre`, `along = dot(v, shadowDir)`, `across = |v - along * shadowDir|`:
     if `along > 0`, `w = radius + 0.12 * along`,
     `k = shadowStrength * Math.exp(-(across * across) / (w * w)) * Math.exp(-along / 60)`;
     `light *= 1 - k`.
  4. Pixel colour is multiplied by `light`.
  5. Light pools: for each point, `d` = distance from `P` to `pos`, face
     normal `N`: `a = strength * Math.max(0, dot(N, (pos - P) / d)) / (1 + (d / radius) * (d / radius))`;
     add `face.colour * colour / 255 * a` per channel.
  Alpha is not changed. Skip the whole pass quickly for pixels with id 0.
- `sceneDepth(cam, faces, ids, out)`: fills `out` (a `Float32Array` of
  `cam.width * cam.height`, same size as `ids`) with, per pixel, the distance
  along the unit view ray through the pixel centre to the plane of the face
  seen there (ANY face, not only ground), or `Infinity` where `ids` is 0. If
  the ray is nearly parallel to the plane (`|dot(N, D)| < 1e-6`) or the
  distance comes out negative, use the distance to the face centre instead.
  Returns `out`. (A later ticket uses it to hide the beam behind the land.)

**tools/preview-ground.js** (Node only): scenes as in tools/preview-light.js,
drawn with `ids`, then `drawGroundFx`. Use a raised camera so the ground is
well seen: `pos [-60, 55, -150], target [40, 28, -5], fov 40`.
- `out/ground-1.png`: sunset env (light-1), no ground fx.
- `out/ground-2.png`: sunset env, `drawGroundFx` with `occluders()`,
  `shadowDir` = normalized `[0.35, -1]`, `shadowStrength 0.5`, no points.
- `out/ground-3.png`: night env (light-3) with all house lights on,
  `shadowStrength 0`, `points` = one per window from `windowCentres()`:
  `pos` = window pos moved 2.5 m along its normal and 0.5 m down,
  `colour [255, 180, 100]`, `strength 0.9`, `radius 5`.
Print each render time and the time of the ground pass alone.

## Done when
- The test command below passes (whole suite).
- Tests cover: `fillPolygon` with `ids` writes the id on exactly the pixels
  it colours and leaves the rest; without `ids` behaves as before;
  `drawFaces` with `ids`: a pixel inside the near face holds its index + 1,
  an empty pixel holds 0, and the picture is identical with and without `ids`;
  every headland face has `ground: true` and no other face has it;
  `occluders()` has 4 entries. `drawGroundFx` on a flat test ground (one big
  quad at `y = 0` tagged `ground: true`, camera looking down at it): a pixel
  right beside an occluder is darker than before by about `ao` (within 0.1 of
  the factor), a pixel 40 m away is unchanged (within 1); with `shadowDir`
  the pixel 20 m down-shadow is darker than the pixel 20 m up-shadow and
  darker than one 20 m to the side; a point light brightens the ground under
  it and not 60 m away; pixels of a non-ground face and empty pixels are
  never changed; alpha never changes; the pass on the 1280x720 preview scene
  takes under 120 ms; same call twice from the same start gives the same bytes.
  `sceneDepth`: on the flat test ground with the camera at height `h`, the
  depth at a ground pixel equals `h / -D[1]` for that pixel's ray (within
  0.1 percent); empty pixels are `Infinity`; a pixel on a nearer wall quad
  gives the nearer distance; on the 2560x1440 preview scene it takes under 120 ms.
- `node tools/preview-ground.js` writes the three PNGs. The boss looks at
  them: smooth dark contact shadows at the foot of the tower and houses, a
  soft long shadow fading with distance in ground-2, warm pools under the
  windows in ground-3, and no facet edges or blocks inside the shadows.

## Test
```
./test.sh
node tools/preview-ground.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
