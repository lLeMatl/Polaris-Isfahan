---
name: task-planning
description: Plan independent, dependent, and critical tasks; resume only stale/failed work.
---
# Task planning

1. Turn the request into measurable acceptance criteria and a small dependency graph.
2. Classify each step: independent (parallel-safe), dependent (ordered), critical (security/policy/merge or irreversible).
3. Register work with `scripts/task_tracker.py start ID --input path --work "operation/spec-version" [--depends-on ID] [--critical]`. Shared active inputs are a conflict; dependencies must already be successful. Changing `--work` or input bytes invalidates the cached completion.
4. Mark success only after a concrete command/check/result; critical tasks additionally require `--verified-by` evidence. Record a concise output path/result.
5. A completed task with unchanged input fingerprint is skipped. Changed inputs or a failed task permit the smallest necessary retry. Do not rerun completed unaffected tasks.
6. For review, tests, and deployment, sequence dependent checks; never merge with any required check pending or failed.
