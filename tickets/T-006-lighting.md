Status: in progress (qwen-2)

# T-006: Shading by light direction, haze on the models, glowing windows

## Goal
The headland, lighthouse and houses are lit: bright towards the sunset glow,
dark and cool on the far side, so the round tower reads as round and the cliff
as rock. Distant faces fade into the haze colour. The lantern room and house
windows can be switched on and glow. This ticket does NOT touch src/scene.js
or anything from T-003 (src/sky.js, src/color.js, src/haze.js). Soft shadows
are a later ticket.

## Files this ticket may touch
- src/lighting.js
- src/models.js
- test/lighting.test.js
- test/models.test.js
- tools/preview-light.js

Read first (do not edit): src/render3d.js, src/mesh.js, src/sea.js,
tools/preview-sea.js, src/vec3.js, src/mathutil.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`.

**src/models.js** (add, do not change the shapes that exist)
- Lantern room faces get `light: 'lamp'` and `glowColour: [255, 236, 170]`.
- Each house gets 2 windows on its front wall (the wall facing `-z`, towards
  the camera) and 1 on its left wall (facing `-x`): quads about 1.2 m wide and
  1.4 m tall, 0.05 m proud of the wall so they sort in front of it, normal
  pointing outward. Colour `[30, 34, 44]` (dark glass), `light: 'house0'`,
  `'house1'` or `'house2'` by house, `glowColour: [255, 190, 100]`.

**src/lighting.js**
- `makeShade(env)` returns a function `shade(face, normal, centre, depth)` ->
  `[r, g, b]` (0..255) for `drawFaces`. `env` is:
  `{ sunDir, sunColour, sunStrength, skyTop, seaBounce, haze, hazeDensity, lights, points }`
  - `sunDir` normalized world vector towards the sun; `sunColour` `[r, g, b]`;
    `sunStrength` 0..1.
  - `skyTop` `[r, g, b]`: light arriving from above; `seaBounce` `[r, g, b]`:
    dim light from below.
  - `haze` `[r, g, b]`, `hazeDensity` per metre.
  - `lights`: object like `{ lamp: 0..1, house0: 0..1, house1: 0..1, house2: 0..1 }`
    (missing keys count as 0).
  - `points`: array of `{ pos: [x, y, z], colour: [r, g, b], strength, radius }`
    point lights (may be empty or missing).
- The light on a face, per channel, as a multiplier where 255 means 1.0:
  1. hemisphere: `mix(seaBounce, skyTop, 0.5 + 0.5 * normal[1])`;
  2. plus sun with wrap, because the low sun lights a broad side:
     `w = Math.max(0, (dot(normal, sunDir) + 0.5) / 1.5)`, add `sunColour * sunStrength * w * w`;
  3. plus each point light: `L = pos - centre`, `d = length(L)`, add
     `colour * strength * Math.max(0, dot(normal, L / d)) / (1 + (d / radius) * (d / radius))`.
- Lit colour = `face.colour * light / 255` per channel, clamped to 0..255.
- Glow: when `face.light` is set and `g = env.lights[face.light]` is above 0,
  the colour becomes `mix(lit, face.glowColour, g)`.
- Haze last: mix towards `haze` by `1 - Math.exp(-depth * hazeDensity)`.
  Glowing faces get only half the haze amount, so lit windows carry through it.

**tools/preview-light.js** (Node only): like tools/preview-sea.js (vertical sky
gradient, `drawSea`, then `drawFaces(buf, cam, allModels(), makeShade(env))`).
Three 1280x720 PNGs, print each render time:
- `out/light-1.png` sunset: camera `pos [0, 6, -600], target [30, 40, 0], fov 40`;
  sea env as in sea-1; shade env `sunDir normalize([-0.35, 0.035, 1])`,
  `sunColour [255, 150, 90]`, `sunStrength 0.9`, `skyTop [120, 115, 150]`,
  `seaBounce [50, 45, 50]`, `haze [255, 170, 110]`, `hazeDensity 0.0012`, all lights 0.
- `out/light-2.png`: same env, camera `pos [-20, 9, -220], target [30, 40, 0]`.
- `out/light-3.png` night: camera `pos [-10, 8, -160], target [30, 42, 0]`; sea env
  as in sea-3; shade env `sunStrength 0`, `skyTop [40, 48, 72]`,
  `seaBounce [10, 12, 18]`, `haze [70, 80, 110]`, `hazeDensity 0.0012`,
  `lights { lamp: 1, house0: 1, house1: 0, house2: 1 }`,
  `points [{ pos: LAMP_POS, colour: [255, 220, 150], strength: 1.2, radius: 12 }]`.

## Done when
- The test command below passes (whole suite).
- test/lighting.test.js covers: a face turned towards the sun is brighter than
  the same face turned away; an upward face is brighter than a downward one
  with `sunStrength 0`; `sunStrength 0` versus 1 only makes faces brighter;
  at depth 0 with white light (`skyTop` and `seaBounce` both `[255, 255, 255]`,
  no sun) the result equals `face.colour`; at a huge depth the result equals
  `haze`; a point light brightens a face that looks at it, not one that looks
  away, and less with distance; a face with `light: 'lamp'` equals the plain lit
  colour when `lights.lamp` is 0 and equals `glowColour` at depth 0 when it is
  1; missing `lights` or `points` does not throw; results are always within
  0..255 and never NaN.
- test/models.test.js adds: exactly 9 window faces, 3 per house tag; each
  window normal points away from its house centre; lantern faces carry
  `light: 'lamp'`; the older model tests still pass.
- `node tools/preview-light.js` writes the three PNGs. The boss looks at them:
  the tower must read as a round column (smooth change of brightness around
  it, lit side towards the sunset on the left), the cliff as faceted rock, the
  far end of the headland paler than the near end, and at night the lantern
  and two houses' windows must glow.

## Test
```
./test.sh
node tools/preview-light.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Look at your own preview PNGs before reporting, if you can.
- Do not touch any file not listed above. Ask in your report if you need one.
