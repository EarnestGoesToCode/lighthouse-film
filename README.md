# Lighthouse film crew

Any capable agent can be the director; the contract it follows is in AGENTS.md.
Two local workers write the code for free.

## Running it with any director
- `node render.js --all` writes the 900 frames and `out/film.mp4`.
- `node crew/stats.mjs --with-tests` refreshes the dashboard's numbers.
- `node tools/serve.js` serves the dashboard at `dashboard.html` and the
  live player at `index.html`, on http://localhost:8080/.

The director is swappable: the contract is AGENTS.md, and the workers are
reached only through `crew/dispatch.mjs`.

## Resume
- **Any agent tool:** open this folder and paste the text of KICKOFF.txt.
- **Claude desktop app:** Code tab, open this folder, paste the text of KICKOFF.txt.
- **Terminal:** run `claude auth login --claudeai` once, then `./director.sh "$(cat KICKOFF.txt)"`.

Ollama must be running. Close Firefox and virtual machines first: memory is tight.

## Parts
- `crew/dispatch.mjs` hands one ticket to a worker, checks the result, prints a short report.
- `crew/still.sh` makes one small still for review.
- `crew/config/` allows workers only the local Ollama models.
- `.crew/` (not in git) holds worker logs and the director's own cost note, `director.json`.
