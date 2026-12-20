Status: in progress (qwen-2)

# T-002: Camera and perspective projection math

## Goal
Pure math modules that turn 3D world points into 2D screen pixels, with unit
tests. No drawing in this ticket. Everything later (headland, lighthouse, sea,
beam) is placed with these functions, so the conventions below are fixed.

## Files this ticket may touch
- src/vec3.js
- src/mathutil.js
- src/camera.js
- test/vec3.test.js
- test/mathutil.test.js
- test/camera.test.js

## Conventions (do not change)
- World units are metres. `+x` is right, `+y` is up, `+z` is forward, away from
  the starting camera (left-handed). Sea level is `y = 0`.
- A vector is a plain array `[x, y, z]`. Functions return new arrays and never
  change their inputs.
- Screen: `x` grows right, `y` grows DOWN, origin at the top-left pixel.
- ES modules (`export function ...`). No Node imports in src/: these files must
  also run in a browser. No npm packages.

## Spec (use these exact names; other tickets depend on them)

**src/vec3.js**: `add(a, b)`, `sub(a, b)`, `scale(a, s)`, `dot(a, b)`,
`cross(a, b)`, `length(a)`, `normalize(a)` (returns `[0, 0, 0]` for a zero
vector, never NaN), `lerp(a, b, t)`.

**src/mathutil.js**: `clamp(x, lo, hi)`, `mix(a, b, t)` (numbers),
`smoothstep(edge0, edge1, x)` (0 below edge0, 1 above edge1, `t*t*(3-2*t)`
between), `degToRad(d)`.

**src/camera.js**
- `createCamera({ pos, target, up = [0, 1, 0], fov = 50, width = 1280, height = 720, near = 0.1 })`
  returns `{ pos, target, fov, width, height, near, focal, right, up, forward }` where
  - `fov` is the VERTICAL field of view in degrees,
  - `focal = (height / 2) / Math.tan(degToRad(fov) / 2)` (focal length in pixels),
  - `forward = normalize(target - pos)`,
  - `right = normalize(cross(up, forward))`,
  - `up` (returned) `= cross(forward, right)`.
  Check: pos `[0,0,0]`, target `[0,0,1]` gives right `[1,0,0]`, up `[0,1,0]`, forward `[0,0,1]`.
- `worldToCamera(cam, p)` -> `[xc, yc, zc]` = `[dot(d, right), dot(d, up), dot(d, forward)]`
  with `d = p - cam.pos`. `zc` is the depth in front of the camera.
- `project(cam, p)` -> `null` when `zc <= cam.near`, otherwise
  `{ x, y, depth, scale }` with
  `x = width / 2 + focal * xc / zc`, `y = height / 2 - focal * yc / zc`,
  `depth = zc`, `scale = focal / zc` (pixels per metre at that depth).
  Points outside the screen are still returned (not clipped).
- `screenRay(cam, sx, sy)` -> normalized world direction of the ray from the
  camera through screen pixel `(sx, sy)`:
  `normalize(forward*focal + right*(sx - width/2) + up*(height/2 - sy))`.
- `horizonY(cam)` -> screen y of the sea horizon (assumes no camera roll):
  `height / 2 + focal * forward[1] / Math.hypot(forward[0], forward[2])`.

## Done when
- The test command below passes.
- test/camera.test.js covers at least (use a tolerance of 1e-6 where needed):
  1. The basis check above.
  2. A point straight ahead projects to exactly the screen centre (640, 360).
  3. A point to the right has `x > 640`; a point above has `y < 360`.
  4. Perspective: the same sideways offset at twice the depth lands at half
     the distance from the centre, and `scale` halves.
  5. A point behind the camera, and a point at depth exactly `near`, give `null`.
  6. fov: with fov 60, the point `[0, d * Math.tan(30 deg), d]` projects to `y = 0`.
  7. Round trip: for several pixels `(sx, sy)`, `project(cam, pos + screenRay(cam, sx, sy) * 100)`
     gives back `(sx, sy)`.
  8. A camera that is not at the origin and not axis-aligned (e.g. pos
     `[10, 5, -20]`, target `[0, 0, 30]`): the target projects to the centre,
     and right, up, forward are unit length and mutually perpendicular.
  9. `horizonY` is `height / 2` for a level camera, less than `height / 2`
     when the camera looks down, and a far sea-level point straight ahead
     (`y = 0`, 1e7 m away) projects within 1 pixel of `horizonY`.
  10. Inputs are not mutated.
- test/vec3.test.js and test/mathutil.test.js cover every exported function,
  including `normalize([0,0,0])` and smoothstep outside its edges.

## Test
```
./test.sh
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- There is no package.json in your worktree yet (ticket T-001 adds it). Node 22
  detects ES module syntax on its own, so plain `import`/`export` in `.js` works.
  Do NOT create package.json.
- Do not touch any file not listed above. Ask in your report if you need one.
