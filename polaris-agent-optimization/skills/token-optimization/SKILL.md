---
name: token-optimization
description: Reduce redundant context and tool output while preserving exact evidence. Activate on token/context cost, verbose logs, repeated reads, or repeated deterministic work.
---
# Token optimization

1. First honor root `AGENTS.md`: recovery, security and merge rules come before efficiency.
2. Scope inputs using `scripts/context_optimizer.py`; use targeted `rg`, `git diff -- <path>`, and line ranges instead of dumping repositories.
3. For long output, pipe through `scripts/output_compressor.py`. It writes a local SHA-256 archive; retrieve exact omitted lines before relying on them. Never hide errors, constraints, exit status, paths, commands, diffs, decisions, or acceptance criteria.
4. Use `scripts/token_analyzer.py` for measured bytes/characters/lines. Report actual token counts only from provider telemetry; do not convert bytes/chars to claimed tokens.
5. Use content-addressed cache only for deterministic work with explicit inputs/version. Never reuse stale or sensitive results; don't cache model responses by default.
6. Load this skill and deeper references only when relevant. Never shorten required user output or verification to save tokens.
