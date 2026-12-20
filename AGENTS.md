# Crew rules

This project is built by a crew: one boss (Claude Code, on a Claude subscription)
and two workers (qwen-1, qwen-2, local Qwen4 on Ollama, started by crew/dispatch.mjs). The boss plans and judges; the workers write all code.

## Roles
- **boss**: writes tickets, assigns them, runs tests, reviews diffs, merges into main.
  Never edits code. May only write files in tickets/.
- **qwen-1, qwen-2**: write code and tests for one ticket at a time, each in its own
  git worktree (.worktrees/qwen-1 on branch crew/qwen-1, .worktrees/qwen-2 on crew/qwen-2).

## Rules
1. **Tickets are files.** Every piece of work is a ticket in tickets/, from TEMPLATE.md.
2. **No shared files at once.** Two open tickets never list the same file.
3. **Tests, not claims.** A ticket is done only when its test has been run by the boss
   or by crew/dispatch.mjs, not just by the worker, and passed.
4. **Boss merges.** Only the boss merges a worker branch into main, after reading the diff.
5. **Send back, with notes.** A failed review goes back to the same worker with short,
   specific notes. After three send-backs, the boss asks the human.

## Running tests
`./test.sh` runs the whole suite from the folder it is run in. A ticket may name a
narrower command.

## Ticket status
Each ticket's first line says `Status: open | in progress (qwen-N) | review | done`.
