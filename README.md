# Lighthouse film crew

Claude Code is the boss, on your Claude subscription. Two local Qwen4 workers write the
code for free. No API key is used anywhere. CLAUDE.md has the boss rules.

## Resume
- **Claude desktop app:** Code tab, open this folder, paste the text of KICKOFF.txt.
- **Terminal:** run `claude auth login --claudeai` once, then `./boss.sh "$(cat KICKOFF.txt)"`.

Ollama must be running. Close Firefox and virtual machines first: memory is tight.

## Parts
- `crew/dispatch.mjs` hands one ticket to a worker, checks the result, prints a short report.
- `crew/still.sh` makes one small still for review.
- `crew/config/` allows workers only the local Ollama models.
- `.crew/` (not in git) holds worker logs.
