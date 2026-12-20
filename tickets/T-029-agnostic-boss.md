Status: in progress (qwen-2)

# T-029: Make the boss contract model-agnostic

## Goal
The crew machinery does not care what model the boss is: dispatch.mjs,
the tickets, the worktrees and test.sh are plain Node and git. The only
thing that assumes Claude is the contract document itself, which lives in
CLAUDE.md — a filename only one tool looks for. Move the whole contract
into AGENTS.md, which Codex and most other agent tools read by default,
and leave CLAUDE.md as a pointer. Write down the review loop that actually
produced the film, so the next boss, whatever it is, runs the same loop.

This is a documentation ticket. Change no code and no test.

## Files this ticket may touch
- AGENTS.md
- CLAUDE.md
- KICKOFF.txt
- README.md

Read first (do not edit): BRIEF.md, crew/dispatch.mjs, crew/still.sh,
crew/stats.mjs, tools/contact-sheet.js, boss.sh, every ticket in tickets/
from T-012 on (they are the record of how the loop actually went).

## Spec

**AGENTS.md** becomes the single contract, holding what it has today plus
everything CLAUDE.md says, rewritten so it names no particular model or
vendor. Keep its present headings and add what is missing. It must cover:

- **Roles.** A boss (any capable agent, run by the human) plans, writes
  tickets, reviews and merges, and never writes or edits code — the only
  files it writes are in `tickets/`. Two local workers, qwen-1 and qwen-2,
  write all the code, one ticket each at a time, in their own worktrees.
- **What the boss needs to be able to do**, stated plainly as requirements
  of the tool, not of a brand: run shell commands in the background, read
  PNG images (the visual review depends on it), and read and write files.
  Say that if the boss cannot see images, the visual tickets cannot be
  reviewed and the human must look at the stills instead.
- **Cost.** The workers are free and local. The boss is not: whatever runs
  it should write its own cost into `.crew/boss.json` at the end of a
  session, as free-form JSON of string and number fields — for example
  `{ "model": "...", "sessionHours": 1.8, "note": "..." }`. `crew/stats.mjs`
  passes it to the dashboard untouched. No boss can measure this for
  itself from inside, so it is written by hand or by whatever wrapper runs it.
- **The session loop**, in order: read the brief and the ticket statuses;
  review what waits on the worker branches; merge or send back; then give
  each idle worker its next ticket.
- **Handing out a ticket**, as CLAUDE.md has it: write it from TEMPLATE.md
  with exact files, names, numbers and a test; two open tickets never share
  a file; set `Status: in progress (qwen-N)`; commit it on main; run
  `node crew/dispatch.mjs qwen-N T-NNN` in the background and wait without
  polling. Add that `CREW_MINUTES` sets the per-run cap and that 90 is a
  better default than 60, because a run that is cut off leaves the work
  uncommitted and reports failure even when the tests passed.
- **Reviewing**, as CLAUDE.md has it, plus: a ticket's Done-when must list
  every file the worker will have to touch, test files included, or the
  dispatch check fails the run for a file outside the ticket.
- **Polish rounds**, which is how the film was finished and is new writing.
  Once the features of the brief are all in the frame, the boss repeats:
  run `node tools/contact-sheet.js` and look at the one grid image; pick
  the two worst things in it; write one ticket for each with exact numbers
  and a measurable test; merge; shoot the sheet again. Stop when a round
  turns up nothing worth a ticket, or when the human says to ship. Say
  that a send-back must carry numbers, not adjectives: "the foam is a
  chessboard of 1.7 m cells; use smooth value noise at texScale 2.5" is a
  send-back, "make the foam look better" is not.
- **Shipping.** `node render.js --all` writes the 900 frames and
  `out/film.mp4`; `node crew/stats.mjs --with-tests` refreshes the
  dashboard's numbers; `node tools/serve.js` serves `dashboard.html` and
  the live player at `index.html`.

**CLAUDE.md** shrinks to a pointer of a few lines: this project's contract
is in AGENTS.md, read it first and follow it; the brief is in BRIEF.md.
Nothing else, no duplicated rules — two copies of a contract drift apart.

**KICKOFF.txt** becomes the one thing the human pastes to start a session,
and must work for any boss: tell it to read AGENTS.md and BRIEF.md, review
what is waiting, then keep both workers busy until the brief is done, and
report briefly after each merge.

**README.md** gains a short "Running it with any boss" section: the three
commands above, where the dashboard is, and the one-line statement that
the boss is swappable because the contract is AGENTS.md and the workers
are reached only through `crew/dispatch.mjs`.

## Done when
- The test command below passes (the whole suite — this ticket changes no
  code, so it must pass untouched; if anything fails, you changed something
  you should not have).
- AGENTS.md covers every bullet above, names no model or vendor anywhere
  except as examples of a boss, and does not contradict BRIEF.md.
- CLAUDE.md is a pointer only, and no rule appears in both files.
- `grep -ri claude AGENTS.md KICKOFF.txt` finds nothing but, at most, a
  passing example in a list of possible bosses. Say what it found in your
  report.
- The boss reads all four files and checks them against how the last
  fourteen tickets actually went.

## Test
```
./test.sh
```

## Notes from the boss
- Prose only. Do not touch any file not listed above, and change no code.
- Do not use the question tool: if something is unclear, make the simplest
  choice that fits the spec and say what you chose in your report.
- Keep the plain, flat tone the existing documents have. Short sentences,
  no marketing, no emoji.
- Commit as soon as the suite passes, then report.
