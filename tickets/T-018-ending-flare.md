Status: in progress (qwen-1)

# T-018: Tame the flare at the end of the film

## Goal
The last shot is ruined. At frame 895, when the beam comes round into the
lens, the lamp glow grows into a white ball about a third of the frame
across: the tower, the beam and the headland behind it all disappear into
it. The ending should be a bright, wide, soft flare that still reads as a
lighthouse lamp — the tower stays visible as a silhouette, the shaft of the
beam still comes at the camera, and the horizon does not vanish. Fix the
numbers; the shapes are already right.

## Files this ticket may touch
- src/env.js
- src/scene.js
- test/env.test.js
- test/scene.test.js

Read first (do not edit): src/beam.js (`drawGlow`, and how `coreWeight` and
`haloWeight` feed its two terms; `beamFacing`), src/post.js (`bloom`).

## Spec (use these exact numbers)
Three changes, all of them numbers that already exist.

**src/env.js** — `flare(facing)` becomes
`{ coreWeight: 1 - 0.45 * facing, haloWeight: 0.35 + 0.55 * facing }`.
At facing 0 it is unchanged; at facing 1 the halo is 0.9, not 1.95.

**src/scene.js** — the lamp `drawGlow` call: `strength` becomes
`env.lights.lamp * (0.9 + 1.5 * facing)` (was `0.9 + 3 * facing`) and
`radius` becomes `3 + 16 * facing` (was `3 + 40 * facing`). Nothing else
about the call changes.

**src/scene.js** — the bloom call becomes
`bloom(buf, { threshold: 215, radius: 24, amount: 0.42 })`, so the flare
spreads a little less into the sky around it.

## Done when
- The test command below passes (whole suite). Several scene tests pin
  frame bytes or hashes from before this change; those are the numbers this
  ticket legitimately moves — re-measure them and say in the report exactly
  which test values you changed and why. Do NOT change a test that does not
  involve the lamp glow or bloom.
- New tests, all on a full 1280x720 `renderFrame`:
  - `flare(0)` is `{ coreWeight: 1, haloWeight: 0.35 }` and `flare(1)` is
    `{ coreWeight: 0.55, haloWeight: 0.9 }`.
  - At frame 895 the pixels that are at least 250 in all three channels are
    more than 0.05 percent of the frame (there is still a real flare) and
    fewer than 2.5 percent of it (it is no longer a ball).
  - At frame 895 the bounding box of those saturated pixels is less than
    45 percent of the frame height tall and less than 45 percent of its
    width wide.
  - At frame 895 the lighthouse is still readable: take the column of
    pixels through the middle of the tower, `x = 640`, and assert that
    somewhere in the rows between the lamp and the clifftop there is a
    pixel darker than 110 in all three channels (the dark tower against the
    glow). Find those two row numbers from the scene, do not guess them —
    project `LAMP_POS` and `LIGHTHOUSE_POS` with `project` from
    src/camera.js and use the rows they give.
  - At frame 300, where the beam points away and `facing` is near 0, the
    frame is byte-identical to the same frame rendered before this change
    (pin it with a hash measured on the current main).
- `node render.js --frame 895` and `node render.js --frame 899`. The boss
  looks at 895: a wide soft flare, the dark tower still standing in it, the
  beam still a shaft, the clifftop and the lit windows still there.

## Test
```
./test.sh
node render.js --frame 895 && node render.js --frame 899
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
