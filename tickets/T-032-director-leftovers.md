Status: open

> **Mostly done by hand, not dispatched.** On 2026-12-20 Eisley asked the
> director to finish the rename itself and to start no more local agents,
> so points 1, 2 (crew/dispatch.mjs only) and 6 were done directly:
> boss.sh is now director.sh, the dispatcher's comment says director, and
> the three AGENTS.md lines the longer word pushed past the wrap were
> re-wrapped. The suite stayed at 296 pass, 0 fail.
>
> **What is left,** blocked by this session's own guardrails, which deny
> edits under tools/ and test/:
> - the word "boss" in ten comments across tools/preview-*.js;
> - the trailing newline T-030 dropped from test/dashboard.test.js;
> - points 3 and 4, the CREW_MINUTES=90 and CREW_MODEL defaults, which are
>   still worth doing and touch only crew/dispatch.mjs.

# T-032: Finish the rename, and two dispatcher defaults

## Goal
T-030 renamed the lead role to director, but its file list left out the
files its own check covered, so eleven comments still say "boss" and the
launcher script is still called boss.sh while README.md now points at
director.sh. Finish it. While you are in crew/dispatch.mjs, fix two
defaults that cost us real time.

## Files this ticket may touch
- boss.sh (rename it to director.sh with `git mv`, then edit it)
- README.md
- AGENTS.md
- crew/dispatch.mjs
- tools/preview.js
- tools/preview-beam.js
- tools/preview-clouds.js
- tools/preview-ground.js
- tools/preview-light.js
- tools/preview-post.js
- tools/preview-rock.js
- tools/preview-sea.js
- tools/preview-seaglint.js
- tools/preview-surf.js
- test/dashboard.test.js

Do NOT touch src/, render.js, index.html or any other test file: qwen-2 is
working in those right now and a merge conflict there costs an hour.

## Spec
1. **The launcher.** `git mv boss.sh director.sh`, then update the word in
   its comment. Its behaviour does not change. README.md already says
   `./director.sh`, so this makes README true again — check that it does.
2. **The comments.** Every remaining "boss" in `crew/dispatch.mjs` and the
   ten `tools/preview-*.js` files becomes "director". Comments only; no
   behaviour changes anywhere in this step.
3. **`CREW_MINUTES` defaults to 90, not 60.** Sixty minutes repeatedly cut
   a worker off before it could commit, so every dispatch has had to pass
   90 by hand. Make 90 the default. Update the line in AGENTS.md under
   "Handing out a ticket" that still explains the 60 default, keeping its
   point that a cut-off run reports failure even when the tests passed.
4. **The model becomes configurable.** `const MODEL = 'ollama/qwen4:35b-a3b'`
   becomes `const MODEL = process.env.CREW_MODEL || 'ollama/qwen4:35b-a3b'`.
   The default is unchanged, so nothing about today's runs changes. The
   report line that already prints the model covers it.
5. **The trailing newline.** `test/dashboard.test.js` lost the newline at
   end of file in T-030. Put it back. Change nothing else in that file —
   its new test is correct and must keep passing.
6. **Re-wrap AGENTS.md.** "director" is three characters longer than
   "boss", and T-030 left several lines past the file's 76-column wrap.
   Re-wrap only the paragraphs it lengthened. Change no wording.

## Done when
- `./test.sh` passes with no failures.
- `grep -rin '\bboss\b' AGENTS.md CLAUDE.md KICKOFF.txt README.md BRIEF.md
  crew/ dashboard.html src/ tools/ render.js index.html director.sh` finds
  nothing at all. Paste the command's output in your report. tickets/ and
  test/dashboard.test.js are excluded on purpose: old tickets are history,
  and that test asserts the word is absent, so it has to name it.
- `ls boss.sh` fails and `ls director.sh` succeeds.
- `node -e "console.log(require('fs').readFileSync('crew/dispatch.mjs','utf8').match(/CREW_MINUTES \|\| \d+/)[0])"`
  prints 90.
- `CREW_MODEL=test/model node crew/dispatch.mjs` with no other arguments
  still prints its usage line and exits non-zero — the new env var must not
  change argument handling. Say what it printed.
- No line in AGENTS.md is longer than 80 characters. Say the longest.

## Test
```
./test.sh
grep -rin '\bboss\b' AGENTS.md CLAUDE.md KICKOFF.txt README.md BRIEF.md crew/ dashboard.html src/ tools/ render.js index.html director.sh
```

## Notes from the director
- This is a tidy-up: comments, one file rename, two one-line defaults and a
  re-wrap. No behaviour changes beyond the two defaults in point 3 and 4.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
