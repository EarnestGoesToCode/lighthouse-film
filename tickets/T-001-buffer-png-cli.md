Status: in progress (qwen-1)

# T-001: Pixel buffer, PNG writer and render.js CLI

## Goal
`node render.js --frame 450` writes a valid 1280x720 solid-colour PNG to
out/frame-0450.png using only Node built-ins (no npm packages, no canvas).
This is the base every later ticket draws into.

## Files this ticket may touch
- package.json
- .gitignore
- render.js
- src/buffer.js
- src/png.js
- src/scene.js
- test/buffer.test.js
- test/png.test.js
- test/render.test.js

## Spec (use these exact names; other tickets depend on them)

**package.json**: `{ "name": "lighthouse-film", "private": true, "type": "module" }`.
No dependencies, no scripts needed.

**.gitignore**: add a line `out/` (keep the existing `.worktrees/` line).

**src/buffer.js** (must also run in a browser: no Node imports here)
- `createBuffer(width, height)` -> `{ width, height, data }` where `data` is a
  `Uint8ClampedArray(width * height * 4)`, RGBA, row-major, top row first.
- `clear(buf, r, g, b, a = 255)` fills every pixel.
- `setPixel(buf, x, y, r, g, b, a = 255)` overwrites one pixel. x, y are
  floored. Out-of-bounds is silently ignored (no throw, no wrap to next row).
- `getPixel(buf, x, y)` -> `[r, g, b, a]`, or `null` when out of bounds.
- `blendPixel(buf, x, y, r, g, b, alpha)` source-over blend, alpha 0..1,
  result alpha stays 255. Out-of-bounds ignored.
- `addPixel(buf, x, y, r, g, b)` additive: adds to the existing r, g, b
  (the clamped array saturates at 255). Out-of-bounds ignored.

**src/png.js** (Node only)
- `encodePNG(buf)` -> Node `Buffer` holding a complete PNG file: signature,
  IHDR (8-bit, colour type 6 = RGBA, no interlace), one IDAT (zlib deflate via
  `node:zlib`, each scanline prefixed by filter byte 0), IEND. Every chunk has a
  correct CRC-32 over type + data.

**src/scene.js** (must also run in a browser: no Node imports here)
- `export const WIDTH = 1280, HEIGHT = 720, FPS = 30, FRAMES = 900;`
- `export function renderFrame(buf, frame)` draws frame number `frame`
  (0..899) into `buf`. For this ticket it only calls
  `clear(buf, 24, 32, 64)`. Later tickets replace the body.

**render.js** (CLI, Node only)
- `node render.js --frame N` -> writes `out/frame-NNNN.png` (4 digits, zero
  padded, e.g. `out/frame-0450.png`) and prints the path and the render time in ms.
- `node render.js --stills` -> writes frames 0, 300, 600 and 899.
- `node render.js --all` -> writes all 900 frames, printing progress every 30
  frames. Then, if `ffmpeg` is on the PATH, joins them:
  `ffmpeg -y -framerate 30 -i <out>/frame-%04d.png -c:v libx264 -pix_fmt yuv420p -crf 18 <out>/film.mp4`.
  If ffmpeg is missing, print a note and exit 0.
- `--out DIR` changes the output folder (default `out`). Create it if missing.
- No arguments, an unknown argument, or a frame that is not an integer in
  0..899: print a usage message to stderr and exit with code 1.

## Done when
- The test command below passes.
- test/buffer.test.js covers: size of `data`; clear; setPixel/getPixel round
  trip; out-of-bounds set/get/blend/add do not throw and change nothing
  (check `x = width` does NOT write to the next row); blendPixel at alpha 0,
  0.5 and 1; addPixel saturates at 255.
- test/png.test.js encodes a 3x2 buffer with six different pixel colours, then
  decodes it by hand in the test: checks the 8-byte signature, walks the chunks,
  re-computes each chunk CRC, checks IHDR fields, inflates IDAT with
  `zlib.inflateSync`, checks every filter byte is 0 and every pixel byte matches.
- test/render.test.js runs `node render.js --frame 450 --out <temp dir>` with
  `child_process.spawnSync`, checks exit code 0, the file `frame-0450.png`
  exists, IHDR says 1280x720, and the first pixel decodes to 24,32,64,255.
  It also checks `--frame 900` and no arguments both exit with code 1.
  Use `fs.mkdtempSync(path.join(os.tmpdir(), 'lh-'))` for the temp dir.
- One frame renders in well under 1 second.
- Nothing is installed; `out/` is not committed.

## Test
```
./test.sh
node render.js --frame 450 && file out/frame-0450.png
```
The second command must print `PNG image data, 1280 x 720, 8-bit/color RGBA, non-interlaced`.

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Ask in your report if you need one.
