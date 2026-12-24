---
name: parallel-execution
description: Parallelize independent read-only work while preventing conflicting writes and shared-context noise.
---
# Parallel execution

- Classify work as independent, dependent, or critical. Execute independent read-only checks together; dependent steps wait for their inputs; critical security/merge changes need human-policy compliance and verification.
- Before concurrent work, declare each task's `--input` files in `scripts/task_tracker.py start`. The tracker rejects overlapping active file sets. Do not bypass the conflict guard; split files or sequence the work.
- Give each parallel task a concrete output and bounded file/query scope. Combine results as short facts with evidence paths, not duplicated transcripts.
- Never run two formatters/generators that write the same files concurrently. Recheck Git diff after parallel work.
