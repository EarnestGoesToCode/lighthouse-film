Status: in progress (qwen-2)

# T-010: Make the houses visible from the sea

## Goal
The film's camera stays low over the sea (6 to 10 m up), below the 23 m cliff
top. Today the three houses sit back on the flat top and are hidden behind the
cliff edge, and two are out of frame at the end. Move them near the edge,
around the lighthouse, on ground that rises gently inland, so their lit
windows are seen from the water for the whole film.

## Files this ticket may touch
- src/models.js
- test/models.test.js
- src/render3d.js (send-back 1)
- test/render3d.test.js (send-back 1)

Read first (do not edit): src/camera.js, src/mesh.js, tools/preview-light.js.

## Spec
- `heightAt`: add an inland rise after the existing terms:
  `h += 0.15 * clamp(zz + 45, 0, 120) * mask` (`zz` is the warped z already used
  for the front mask). The land now climbs about 15 cm per metre going inland
  from the cliff edge, up to +18 m. `heightAt(30, 0)` must stay between 18 and 32.
- `HOUSE_SITES`: one house left of the lighthouse and two right of it. Start
  from `[-28, -22]`, `[86, -20]`, `[124, -4]` and adjust if a test below fails.
  Limits: x within -70..135, z within -38..12, at least 22 m from the
  lighthouse centre `[30, 0]`, at least 16 m between houses.
- Each house box bottom is `(lowest heightAt of its four footprint corners) - 1`
  and its floor level (where the 7 m walls and the windows are measured from)
  is the HIGHEST of the four corners, so no gap shows on the downhill side and
  the windows stay above ground. Roof and windows move with the floor level.
- Everything else (lighthouse shape, window sizes, tags, colours) stays.
- Export `windowCentres()` -> array of `{ light, pos: [x, y, z], normal }`, one
  per window face (9 entries), for tests and later tickets.

## Done when
- The test command below passes (whole suite; older model tests still pass,
  adjust only numbers that this change legitimately moves).
- New tests in test/models.test.js:
  1. Site limits above hold; every footprint corner has `heightAt > 15`; the
     four corner heights of each house differ by less than 3 m.
  2. Seen from the sea. For camera A `createCamera({ pos: [-22, 9.5, -165], target: [30, 44, 0], fov: 40 })`
     and camera B `createCamera({ pos: [-8, 7.4, -380], target: [30, 42, 0], fov: 40 })`:
     for EVERY house, both front windows (normal facing `-z`) project to
     `x` within 40..1240 and `y` within 0..720, and the line of sight is
     clear: walking from the camera to the window centre in 400 equal steps,
     at every step that is more than 3 m from the window the ground
     `heightAt(x, z)` is below the line's y.
  3. The lighthouse stays visible: the same clear line of sight from cameras A
     and B to the point 3 m above `LIGHTHOUSE_POS`.
  4. `windowCentres()` has 9 entries, 3 per house tag, each `pos` 0.05 m
     outside its wall.
- `node tools/preview-light.js` still runs. In `out/light-3.png` the lit
  windows of house0 and house2 must now be visible. (Do not edit the tool.)

## Test
```
./test.sh
node tools/preview-light.js
```

## Notes from the boss
### Send-back 1
The houses are now seen from the sea and the layout is accepted. One defect,
which you reported correctly: a window can be painted over by its own wall,
because faces are sorted by the depth of their centre. Fix it in the renderer:
1. src/render3d.js: the sort depth of a face becomes
   `depth - (face.sortBias || 0)`. The `depth` passed to `shade` stays the true depth.
2. src/models.js: every window face gets `sortBias: 6` (metres), so it is
   always painted after its own wall.
3. test/render3d.test.js: add a test with a large wall quad and a small quad
   0.05 m in front of it, placed near the wall's far end, seen at an angle so
   the small quad's centre is deeper than the wall's centre. Without
   `sortBias` the small quad is hidden; with `sortBias: 6` its colour shows.
4. test/models.test.js: every window face has `sortBias` 6.
Then check `out/light-3.png`: both front windows of house0 and of house2 glow.

- Tests use `node:test` and `node:assert/strict` only.
- If test 2 cannot pass with the starting sites, move the houses closer to
  the cliff edge (smaller z) or to higher ground, within the limits. Report
  the final sites.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
