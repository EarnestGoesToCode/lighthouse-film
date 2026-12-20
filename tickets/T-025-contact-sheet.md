Status: in progress (qwen-1)

# T-025: A contact sheet of the whole film

## Goal
Every feature in the brief is now in the frame, and what is left is to judge
the film as a whole: pacing, the light changing, anything that only shows up
in one stretch of the 30 seconds. One still at a time is a poor way to do
that. Make a tool that renders frames spread evenly across the film,
shrinks them and lays them out in one grid PNG, so the whole film can be
read in a single image. Node only; this ticket touches no src/ file.

## Files this ticket may touch
- tools/contact-sheet.js
- test/contactsheet.test.js

Read first (do not edit): render.js (how it renders a frame and writes a
PNG), src/scene.js (`WIDTH`, `HEIGHT`, `FRAMES`, `renderFrame`),
src/buffer.js (`createBuffer`), src/png.js, crew/still.sh.

## Spec (use these exact names)
Node is allowed here: this file lives in tools/, not src/.

**tools/contact-sheet.js** exports two pure helpers and runs as a CLI.

- `downscale(buf, factor)` -> a new buffer (from `createBuffer`) of
  `Math.floor(buf.width / factor)` by `Math.floor(buf.height / factor)`,
  where every output pixel is the mean of its `factor` x `factor` block of
  input pixels, per channel, rounded with `Math.round`, alpha included.
  Throws a `RangeError` when `factor` is not an integer of 1 or more.
- `pasteInto(dst, src, x, y)` copies `src` into `dst` with its top-left
  corner at `(x, y)`, clipped to `dst`: nothing is written outside it and
  nothing throws. Copies all four channels.
- CLI: `node tools/contact-sheet.js [--cols N] [--rows M] [--scale F] [--out PATH]`,
  defaults `cols 5`, `rows 4`, `scale 4`,
  `out out/contact-sheet.png`. It renders `cols * rows` frames whose numbers
  are `Math.round(i * (FRAMES - 1) / (cols * rows - 1))` for `i` from 0, each
  with `renderFrame` into a `WIDTH` x `HEIGHT` buffer, downscales each by
  `scale` and pastes it into the grid in reading order (left to right, top to
  bottom). The sheet is `cols * tileWidth` by `rows * tileHeight` and is
  written as a PNG with the project's own writer. Print the frame numbers as
  it goes and the total time at the end.
- Running the file must be what triggers the CLI: importing it from a test
  must render nothing. Guard the CLI on
  `process.argv[1]` ending with `contact-sheet.js`.

## Done when
- The test command below passes (whole suite).
- Tests cover: `downscale` by 1 returns the same pixels; `downscale` of a
  4x4 buffer by 2 gives a 2x2 buffer whose pixels are the block means (use
  a buffer you fill by hand so the means are known exactly); it rounds
  rather than truncates (a block whose mean is x.5 goes up); a non-integer
  or zero `factor` throws `RangeError`; the alpha channel is averaged too.
  `pasteInto` puts the source at the right offset and leaves the rest of
  the destination alone; a paste partly off the right edge and one partly
  off the bottom write only the part that fits and throw nothing; a paste
  at a negative x or y writes only the visible part. Importing the module
  does not write any file.
- `node tools/contact-sheet.js` writes `out/contact-sheet.png`, 1600x720
  with the defaults. The boss reads that one image to review the whole film.

## Test
```
./test.sh
node tools/contact-sheet.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
