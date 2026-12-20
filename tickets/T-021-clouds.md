Status: in progress (qwen-1)

# T-021: Clouds on a high plane

## Goal
The dusk sky is a clean gradient with nothing in it, which is the last place
the film reads as flat. Add cloud bands on a high horizontal plane, drawn in
perspective so they crowd together towards the horizon and drift with the
wind, lit warm where they are near the sun and dark where they are not. New
module only; this ticket does NOT touch src/sky.js, src/scene.js or
src/env.js (a later ticket wires it in).

## Files this ticket may touch
- src/clouds.js
- tools/preview-clouds.js
- test/clouds.test.js

Read first (do not edit): src/sky.js (`drawSky`'s pixel loop, `sunDirAt`,
`skyColor`, `horizonColor`), src/surf.js (`vnoise`, which it exports; import
it, do not copy it), src/camera.js (`horizonY`), src/color.js (`mixColor`),
src/mathutil.js (`smoothstep`, `clamp`).

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. No arrays allocated per pixel.

**src/clouds.js**

`drawClouds(buf, cam, t, opts)` blends cloud over the sky. It only touches
rows above the horizon: loop `py` from 0 to `Math.min(buf.height, Math.ceil(horizonY(cam)))`.
`opts` is `{ dusk, sunDir, height = 900, scale = 0.0016, cover = 0.52,
soft = 0.16, opacity = 0.85, wind = 7, far = 9000, lit, dark }` where
`sunDir` is the normalized sun vector, and `lit` and `dark` are the two
cloud colours `[r, g, b]`. Does nothing when `opacity <= 0`.

For each pixel, with `D` the unit view ray through the pixel centre:
1. Skip when `D[1] <= 1e-6` (the ray does not rise to the cloud plane).
2. `dist = (height - cam.pos[1]) / D[1]`; skip when it is not positive.
3. World point on the plane: `wx = cam.pos[0] + dist * D[0]`,
   `wz = cam.pos[2] + dist * D[2]`, then
   `u = (wx + wind * t) * scale`, `w = wz * scale`.
4. Three octaves of `vnoise`, each half the weight and 2.3 times the
   frequency of the one before:
   `n = 0.53 * vnoise(u, w) + 0.3 * vnoise(u * 2.3, w * 2.3) + 0.17 * vnoise(u * 5.3, w * 5.3)`.
5. Coverage: `c = smoothstep(cover - soft, cover + soft, n)`; skip the
   pixel when `c <= 0` — most of the sky costs almost nothing.
6. Distance fade, so the band does not end in a hard line at the horizon:
   `fade = Math.exp(-dist / far)`.
7. Lighting: `gdot = clamp(D . sunDir, -1, 1)` (the three-component dot of
   the view ray with the sun), and
   `warm = smoothstep(0.55, 0.995, gdot)` — clouds near the sun catch the
   light. The cloud colour is `mixColor(dark, lit, clamp(warm + 0.55 * (n - cover), 0, 1))`,
   so the thicker parts also catch more. Use `mixColor` from src/color.js.
8. Alpha of the cloud: `a = opacity * c * fade`. Blend it over what is
   already there, per channel: `pixel = pixel * (1 - a) + colour * a`.
   The image's alpha channel is not changed.

**tools/preview-clouds.js** (Node only). 1280x720, a camera on the water
looking out as in tools/preview-seaglint.js (`pos [0, 6, -260]`,
`target [30, 20, 0]`, `fov 45`). For each of two times of day, draw the sky
with `drawSky` and then the clouds on top, with `sunDir = sunDirAt(dusk)`,
`lit = [255, 196, 150]`, `dark = [86, 74, 104]`:
- `out/clouds-1.png`: `dusk 0.05`, `t 0`.
- `out/clouds-2.png`: `dusk 0.45`, `t 0`.
- `out/clouds-3.png`: `dusk 0.05`, `t 120` — the same sky with the clouds
  drifted, so the boss can see they moved.
Print each render time and the time of the cloud pass alone.

## Done when
- The test command below passes (whole suite).
- Tests cover: `opacity 0` leaves the buffer byte-identical; no pixel at or
  below `horizonY(cam)` is ever changed; the image's alpha channel never
  changes; some pixels above the horizon do change; raising `cover` to 0.9
  leaves fewer changed pixels than the default and lowering it to 0.2
  leaves more; the pass at `t = 0` and at `t = 60` give different bytes (the
  clouds drift) while two calls at the same `t` from the same start give
  the same bytes; a cloud pixel whose ray is within 5 degrees of `sunDir` is
  warmer (red minus blue is larger) than one more than 60 degrees away;
  the pass on a 1280x720 buffer takes under 80 ms.
- `node tools/preview-clouds.js` writes the three PNGs. The boss looks at
  clouds-1: cloud bands that get thinner and closer together towards the
  horizon and fade into it, warm where they are near the sun and dull
  violet away from it, with soft edges and no visible tiling or grid.

## Test
```
./test.sh
node tools/preview-clouds.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
