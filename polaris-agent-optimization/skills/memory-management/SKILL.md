---
name: memory-management
description: Keep task state, project facts, and reusable lessons in separate lifetimes without conflicts.
---
# Memory management

- Short-term: `.polaris/short-term/` local ignored state for the current task; do not commit private scratch or raw logs.
- Project: `polaris-agent-optimization/memory/project.md` for stable architecture and tool facts.
- Long-term: `polaris-agent-optimization/memory/lessons.md` for verified reusable lessons and failure patterns, with date/evidence and review-for-staleness note.
- `polaris-agent-optimization/memory/README.md` explains this layout; keep persistent records in that folder, not in scattered copies.
- Before adding a fact, search existing memory; reconcile contradictions against code/tests and mark stale claims rather than duplicating them.
- Store structured facts, source path/hash, date, confidence, and expiry/review trigger. Never store secrets or user-private data in shared memory.
- A summary is a pointer, not a substitute for required evidence; avoid repeated summarization of unchanged facts.
