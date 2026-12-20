# Crew starter

A Claude boss and two local Qwen4 workers in OpenCode. See AGENTS.md for the rules.

## Set up on the Mac Mini
1. Copy this folder into ~/Desktop/Programming under the pilot's name.
2. In Terminal, from that folder: `sh setup.sh` (git repo + one worktree per worker).
3. Ollama needs two slots for both workers to run at once: set `OLLAMA_NUM_PARALLEL=2`
   for the Homebrew service, keeping `OLLAMA_KV_CACHE_TYPE=q8_0`, then restart it.
4. In OpenCode, add your Anthropic API key under providers, then open this folder.
   The boss is the default agent.
5. Set the real test command in test.sh once the pilot's language is picked.
6. Tell the boss the goal. It writes tickets and hands them to qwen-1 and qwen-2.

Close Firefox and any virtual machines before a run: memory is tight with them open.
