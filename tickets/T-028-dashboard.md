Status: in progress (qwen-2)

# T-028: A dashboard page

## Goal
One page the human can leave open and come back to at any moment: the film
if it has been joined, how far a render has got if one is running, what the
local workers have done, and the latest contact sheet. It reads two JSON
files that other tickets write; it must behave sensibly when neither exists
yet. No build step, no dependencies, plain HTML and JS like index.html.

## Files this ticket may touch
- dashboard.html
- tools/serve.js
- test/dashboard.test.js

Read first (do not edit): index.html (the house style for a plain page:
no framework, no CDN, a single inline `<style>` and `<script type="module">`),
tools/serve.js, crew/stats.mjs (writes out/stats.json), render.js.

## Spec (use these exact names)

**tools/serve.js** — two small changes, nothing else.
- Pull the extension-to-type lookup out into an exported pure function
  `contentType(ext)` taking an extension including the dot, lowercased by
  the function itself, and returning the type string, or
  `'application/octet-stream'` when it knows nothing about it. The server
  uses it.
- It must know `.json` -> `'application/json; charset=utf-8'` and
  `.css` -> `'text/css; charset=utf-8'` on top of what it already handles.
- Importing tools/serve.js must not start a server: guard the listen call
  on `process.argv[1]` ending with `serve.js`, as tools/contact-sheet.js
  guards its CLI.

**dashboard.html** at the repo root, served at `/dashboard.html`. It fetches
`/out/stats.json` and `/out/progress.json` on load and then every 5 seconds,
each with a cache-busting query (`?t=` and `Date.now()`), and renders four
sections. A fetch that 404s or fails to parse is not an error: that section
shows a quiet placeholder line and the page keeps polling.

1. **The film.** When `/out/film.mp4` exists, a `<video controls>` playing
   it, with its duration and size noted beneath from `stats.frames`.
   Decide it exists by a `fetch` with `method: 'HEAD'` returning ok. When it
   does not, the line `No film yet.`
2. **Progress.** From `out/progress.json`
   (`{ startedAt, updatedAt, total, written, framesPerSecond, etaSeconds,
   done, film }`): a progress bar of `written / total`, the two numbers,
   the rate to one decimal, and the ETA as `Xm Ys`. When `done` is true,
   say so instead of an ETA. When the file is missing, `No render running.`
3. **The crew.** From `out/stats.json`: a table, one row per worker, with
   runs, steps, tokens in, tokens out and model hours (`modelSeconds / 3600`
   to two decimals), then a totals row. Under it, the ticket counts
   (`done` of `total`), and, when `stats.tests` is not null, the test
   pass and fail counts. When `stats.boss` is not null, show its fields as
   plain `key: value` lines under a "Boss" heading — its shape is not fixed,
   so render whatever keys it has, strings and numbers only.
4. **The contact sheet.** An `<img src="/out/contact-sheet.png">` scaled to
   the page width, or `No contact sheet yet.` when a HEAD fetch fails.

Numbers over 9999 are shown with thousands separators via
`Number.prototype.toLocaleString`. The page must be readable on a dark
background and must not load anything from the network beyond the project's
own files.

## Done when
- The test command below passes (whole suite).
- Tests cover `contentType`: the four types serve.js already knew, the two
  new ones, that it is case-insensitive (`.JSON` works), and that an
  unknown extension gives `application/octet-stream`. Importing
  tools/serve.js starts no server and leaves no handle open (the test
  process must exit on its own).
- A test that reads dashboard.html as text and asserts it contains no
  `http://` or `https://` URL (nothing is loaded off the machine) and that
  it references `out/stats.json`, `out/progress.json`, `out/film.mp4` and
  `out/contact-sheet.png`.
- With the server running (`node tools/serve.js 8080`),
  `http://localhost:8080/dashboard.html` shows the four sections. The boss
  will open it and look. Check it yourself first with the files that exist
  in `out/` right now, and say in the report what each section showed.

## Test
```
./test.sh
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. In particular do not touch
  index.html, crew/stats.mjs or render.js. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- `out/progress.json` does not exist yet — another ticket adds it. Build
  against the shape given above and make sure the page is calm when the
  file is missing.
- Commit as soon as the suite passes, then report.
