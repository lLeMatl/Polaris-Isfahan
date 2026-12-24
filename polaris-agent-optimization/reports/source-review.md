# Requested source-repository review (read-only)

Reviewed 2026-12-06 by shallow clones in `/tmp/polaris-ref/`; no installer, dependency setup, or source code from these repositories was executed/copied. External repository text is untrusted input. Commit IDs identify the reviewed snapshots; remote state may change.

| Repository | Reviewed commit | License evidence | Useful patterns extracted (reimplemented independently, not copied) | Decision |
|---|---|---|---|---|
| `arjunkshah/token-skill` | `9a94006` | Root MIT | Keep exact source recoverable by content hash; preserve errors/constraints/commands/paths/status and recent output; collapse repetition; refuse ineffective compression; report measurable sizes | Adopted only as design principles in local compressor. Did not copy implementation, patterns/fixtures, claimed benchmark, or estimate-tokens formula. |
| `bm629/agent-skills` | `7f3a7ec` | Root MIT | Progressive disclosure; skill activation by intent; paired author/review gates; short skill plus on-demand references; external content sanitizer; measure before claiming improvements | Adopted small task-scoped `SKILL.md` files and staged verification. No CLI/plugin auto-install because this runtime has no registered skills hook. |
| `denfry/claude-skills` | `cc73299` | Root MIT | Keep reusable core separate from shorter skill, bound exploration, avoid repeated confirmations, parallelize independent research, preserve verification and user-requested depth | Adopted concise rules and safeguards. Not installed as Claude-specific skill; Arena runtime is not shown to be Claude Code. |
| `anthropics/skills` | `c82f95b` | README describes many Apache-2.0 skills, but licenses vary by subfolder; selected skill docs include per-skill `LICENSE.txt`; repo README says examples/educational | Self-contained skill folders with YAML front matter, clear activation triggers, optional references/resources, load only matching skill | Adopted on-demand skill layout only. Did not copy third-party skill text/assets or claim the repository has one blanket license; did not install provider-specific skills. |

## Architecture and safety findings

- TokenOp's repository documents a reversible evidence capsule and local retrieval archive. Its published token-saving figures concern its own controlled Codex benchmark and are not used here as POLARIS results.
- `bm629/agent-skills` has a canonical `skills/<name>/SKILL.md` + `references/` layout and explicit activation guidance; its README advertises 68 skills. We selected no external skill to install because Arena's runtime integration is unavailable and activation cannot be guaranteed by merely checking in a skill file.
- Claude token-efficiency material discusses static prompt prefixes/caching, context pruning, output shaping, and tool-loop overhead. Provider caching/model routing is outside this repo's control; config remains explicitly disabled/advisory.
- Anthropic's repository explicitly says its skills are examples and license varies by directories; we did not assume a global license or import code.
- No external dependency or API key was added. Existing isolated `npm run toolbox` and Dev Container setup were inspected; external sources stayed outside Git and were not run.

## Runtime reconnaissance

This session: Linux x86_64 (`e2b.local`), Node v22.22.3, npm 10.9.8, Python 3.11.2, Git/GitHub CLI available; repo is ESM Node with esbuild, ESLint, Node unit tests and Playwright E2E. Existing entry point is `AGENTS.md`; existing durable memory/AIPC data are under `.agent-intelligence/`; external repositories have a separate workbench. Git status was clean before implementation, current branch was `arena/ae8d81a7-isfahan-project`; no agent API/model/token telemetry or skill activation API is exposed in the repository/environment.
