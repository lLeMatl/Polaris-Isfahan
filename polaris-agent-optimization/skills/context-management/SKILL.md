---
name: context-management
description: Select task-relevant repository context, keep required constraints, and avoid rereading unchanged files.
---
# Context management

- Read root `AGENTS.md` and `AUTONOMOUS-RECOVERY-PROTOCOL.md` first; read only the skills and memory relevant to this task. Security and merge rules remain mandatory.
- Start with `scripts/context_optimizer.py --task "..." --include path --format json`. It ranks tracked paths only; manually review before reading. It does not inspect semantic content or truncate code.
- Search with targeted `rg -n "pattern" src tests --glob '!**/node_modules/**'`; request narrow file ranges. Record file paths + hashes in task state if revisiting.
- Keep user constraints, failing errors, commands/exit codes, changed paths, test evidence, decisions and blockers. Compress only repetitive output; the source is archived and retrievable.
- If selected context seems incomplete, expand it. Correctness and explicit user-requested depth override context budgets.
