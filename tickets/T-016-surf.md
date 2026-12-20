Status: in progress (qwen-2)

# T-016: Surf at the waterline

## Goal
The sea meets the rock in a hard dark line: nothing breaks there. Add a band
of white water where the waves wash against the headland — bright at the
instantaneous water surface, rising and falling with the swell, broken up so
it is foam and not a stripe, fading as it goes up the rock. New module only;
this ticket does NOT touch src/sea.js, src/scene.js, src/env.js,
src/groundfx.js or src/seaglint.js (a later ticket wires it in).

## Files this ticket may touch
- src/surf.js
- tools/preview-surf.js
- test/surf.test.js

Read first (do not edit): src/groundfx.js (copy its plane cache and its
pixel loop almost exactly — this pass works the same way, over the same ids
map), src/sea.js (`waveHeight`, `WAVES`), src/color.js (`hash2`),
tools/preview-ground.js (how a preview sets up a scene, ids and a PNG).

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. No arrays allocated per pixel.

**src/surf.js**

`drawSurf(buf, cam, faces, ids, opts)` brightens only pixels whose face
(`faces[ids[i] - 1]`) has `ground: true`, exactly like `drawGroundFx`.
`opts` is `{ t, level = 0, band = 2.2, colour = [226, 238, 244],
strength = 0.9, texScale = 0.6, drop = 0.6 }`, where `t` is the time in
seconds. Does nothing when `strength <= 0`.

For each such pixel:
1. World point `P`: intersect the view ray through the pixel centre with the
   plane of that face, with the plane cached per face for the call (as
   `drawGroundFx` does).
2. Cheap reject first, before any wave work: skip the pixel when
   `Math.abs(P[1] - level) > band + 1.2`, where 1.2 is a little more than
   the total swell amplitude. This is what keeps the pass fast.
3. Water surface here: `h = level + waveHeight(P[0], P[2], t)`, and
   `d = P[1] - h`, the height of the rock point above the water.
4. Vertical shape: foam sits at and just above the water, and only a little
   below it:
   `const s = d >= 0 ? d / band : -d / (drop * band);`
   `let v = Math.exp(-s * s);` — so `v` is 1 at the waterline and falls off
   over `band` metres up and `drop * band` metres down.
5. Texture, so it is foam and not a painted stripe: with
   `u = P[0] * texScale`, `w = P[2] * texScale`,
   `n = hash2(Math.floor(u + 1.7 * t), Math.floor(w - 1.3 * t))` and a second
   sample `n2 = hash2(Math.floor(u * 2.3 - 0.9 * t), Math.floor(w * 2.3 + 1.1 * t))`,
   `tex = 0.35 + 0.65 * (0.6 * n + 0.4 * n2)`. (`hash2` returns 0..1 and is
   stable, so the same frame always gives the same foam.)
6. `a = strength * v * tex`; add `colour[c] * a` to each of the three
   channels. Alpha is not changed.

**tools/preview-surf.js** (Node only). The same scene and ids as
tools/preview-ground.js, but a camera low and close to the water so the
waterline fills the frame: `pos [-30, 9, -120]`, `target [20, 4, -10]`,
`fov 45`, 1280x720.
- `out/surf-1.png`: the scene with no surf.
- `out/surf-2.png`: the same with `drawSurf` at `t = 3`.
- `out/surf-3.png`: the same at `t = 3.6`, so the boss can see the foam has
  moved and the waterline has shifted with the swell.
Print each render time and the time of the surf pass alone.

## Done when
- The test command below passes (whole suite).
- Tests cover: `strength 0` leaves the buffer byte-identical; pixels of a
  non-ground face and empty pixels (`ids` 0) are never changed; alpha never
  changes; on a flat test wall tagged `ground: true` standing in front of
  the camera, a pixel at the waterline is brighter than one `3 * band` above
  it, and a pixel far above the water is unchanged; the brightest changed
  pixels move up or down when `t` changes by 0.3 (the waterline follows the
  swell) — assert the mean height of the changed pixels is different;
  doubling `band` makes more pixels change; the same call twice from the
  same start gives the same bytes, and two calls with the same `t` on
  different buffers agree; the pass on the 2560x1440 preview scene takes
  under 150 ms.
- `node tools/preview-surf.js` writes the three PNGs. The boss looks at
  them: a broken white band hugging the rock at the water, following the
  swell up and down, fading out above it, and clearly moved between surf-2
  and surf-3. No hard horizontal stripe and no foam floating in mid-air.

## Test
```
./test.sh
node tools/preview-surf.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.

### Send-back 1
The band is there and it follows the water, but it reads as a chessboard of
flat grey squares, not foam: the `Math.floor` hash gives hard cells and at
`texScale 0.6` each cell is 1.7 m across, which is enormous this close. It
is also a solid wall of equal brightness from end to end. Four changes, all
in src/surf.js (and the test values that pin them):

(a) Smooth the texture. Add a local helper `vnoise(x, y)`: with
`xi = Math.floor(x)`, `yi = Math.floor(y)`, `fx = x - xi`, `fy = y - yi`,
`ux = fx * fx * (3 - 2 * fx)`, `uy = fy * fy * (3 - 2 * fy)`, return the
bilinear blend of `hash2(xi, yi)`, `hash2(xi + 1, yi)`, `hash2(xi, yi + 1)`
and `hash2(xi + 1, yi + 1)` by `ux` then `uy`. No allocation, no `Math.random`.

(b) Finer and in three octaves. `texScale` default becomes 2.5 (was 0.6), and
with `u = P[0] * texScale`, `w = P[2] * texScale`:
`n1 = vnoise(u + 1.7 * t, w - 1.3 * t)`,
`n2 = vnoise(u * 2.3 - 0.9 * t, w * 2.3 + 1.1 * t)`,
`n3 = vnoise(u * 5.1 + 0.4 * t, w * 5.1 - 0.6 * t)`,
`tex = 0.25 + 0.75 * (0.5 * n1 + 0.33 * n2 + 0.17 * n3)`.

(c) Break the wall into patches. With
`patch = smoothstep(0.35, 0.75, vnoise(P[0] * 0.12 + 0.3 * t, P[2] * 0.12 - 0.2 * t))`
(`smoothstep` from src/mathutil.js), multiply `a` by `(0.35 + 0.65 * patch)`.

(d) Thinner and whiter: default `band` 2.2 -> 1.4, `drop` 0.6 -> 0.45,
`colour` [226, 238, 244] -> [240, 248, 252].

Keep everything else, including the cheap reject in step 2 (its 1.2 margin is
still right) and every test that already passes. Add one test that `vnoise`
is continuous: two points 0.001 apart differ by less than 0.01.
