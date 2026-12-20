Status: in progress (qwen-2)

# T-019: Rock detail on the cliff face

## Goal
The cliff is the biggest thing in most frames and it is a flat brown wall of
large triangles: you can read the mesh. Break it up per pixel with mottling
and horizontal strata, strongest on the steep faces and absent on the flat
grass on top, so the headland reads as rock. New module only; this ticket
does NOT touch src/scene.js, src/env.js, src/groundfx.js or src/surf.js.

## Files this ticket may touch
- src/rockfx.js
- tools/preview-rock.js
- test/rockfx.test.js

Read first (do not edit): src/groundfx.js (copy its plane cache and its
pixel loop — this pass works the same way over the same ids map),
src/surf.js (`vnoise`, which it exports; import it, do not copy it),
src/mathutil.js (`smoothstep`), tools/preview-surf.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. No arrays allocated per pixel.

**src/rockfx.js**

`drawRockFx(buf, cam, faces, ids, opts = {})` changes only pixels whose face
(`faces[ids[i] - 1]`) has `ground: true`, exactly like `drawGroundFx`.
`opts` is `{ strength = 0.55, scale = 0.35, steep = 0.5, strataScale = 1.3,
mottle = 0.6 }`. Does nothing when `strength <= 0`.

For each such pixel:
1. World point `P`: intersect the view ray through the pixel centre with the
   plane of that face, with the plane cached per face for the call.
2. Steepness from that face's normal `N`: `steepness = 1 - Math.abs(N[1])`,
   so 0 on flat ground and 1 on a vertical wall. Then
   `rock = smoothstep(steep - 0.15, steep + 0.15, steepness)`.
   **Skip the pixel when `rock <= 0`** — the grass on top is untouched and
   pays almost nothing.
3. Mottling, in three octaves. The cliff varies with height as much as it
   does along its length, so the noise takes a horizontal coordinate and a
   vertical one: with `q = (P[0] + P[2]) * scale` and `r = P[1] * scale`,
   `n = 0.5 * vnoise(q, r) + 0.3 * vnoise(q * 2.7, r * 2.7) + 0.2 * vnoise(q * 6.1, r * 6.1)`.
4. Strata: `strata = 0.5 + 0.5 * Math.sin(P[1] * strataScale + 2 * n)`.
5. `shade = 1 + rock * strength * (mottle * (n - 0.5) + (1 - mottle) * (strata - 0.5))`.
6. Multiply the pixel's three colour channels by `shade`. Alpha is not changed.

**tools/preview-rock.js** (Node only). The same scene and ids as
tools/preview-surf.js and the same camera (`pos [-30, 9, -120]`,
`target [20, 4, -10]`, `fov 45`, 1280x720), sunset env.
- `out/rock-1.png`: the scene with no rock pass.
- `out/rock-2.png`: the same with `drawRockFx` at its defaults.
Print each render time and the time of the rock pass alone.

## Done when
- The test command below passes (whole suite).
- Tests cover: `strength 0` leaves the buffer byte-identical; pixels of a
  non-ground face and empty pixels (`ids` 0) are never changed; alpha never
  changes; on a test scene holding one flat quad at `y = 0` and one vertical
  quad, both tagged `ground: true`, every pixel of the flat quad is
  unchanged and some pixels of the vertical quad are brighter and some
  darker than before (it is mottling, not a tint); the mean brightness of
  the vertical quad moves by less than 3 (the pass adds detail without
  changing the exposure); doubling `strength` makes the spread of the
  vertical quad's brightness wider; the same call twice from the same start
  gives the same bytes; the pass on the 2560x1440 preview scene takes under
  150 ms.
- `node tools/preview-rock.js` writes the two PNGs. The boss looks at
  rock-2: mottled rock with soft horizontal banding, the triangles of the
  mesh no longer the first thing you see, the grass on top untouched, and no
  repeating tile pattern.

## Test
```
./test.sh
node tools/preview-rock.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
