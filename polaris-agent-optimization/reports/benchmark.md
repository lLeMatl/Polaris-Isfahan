# POLARIS benchmark report

## Scope and honesty

The same five fixed repository tasks are defined in `benchmarks/tasks.json`. `run_benchmark.py` compares the pre-change Git `HEAD` (all tracked text files) with a task-scoped candidate context (explicit task files, mandatory root instructions, and required AIPC files for identity/scoring tasks). The exact baseline commit is stored in `benchmarks/results.json`. It measures tracked file count, UTF-8 bytes, local path-selector runtime, and pass/fail/runtime of a focused existing verification command for each workload. Raw per-task results (including the five-suite pass rate) are in `benchmarks/results.json`. Passing a test suite is not proof an LLM task completed correctly.

This is a **context-selection microbenchmark**, not an end-to-end agent experiment: source file contents are not given to a model and no programming tasks are actually completed by an LLM in the harness. Arena exposes no provider token/cost/latency/request telemetry to repository scripts. Consequently input tokens, output tokens, total tokens, API cost, model request count, end-to-end time, tool-read count, task success rate, and comparative correctness are reported as unavailable (`null`), never estimated. Existing project lint/unit/build/E2E checks are separate regression evidence, not a baseline-vs-optimized agent quality trial.

## Measured run (2026-12-06)

- Pre-change baseline (`0cfaaa7daea29787a7692a8cffebe3ad41b2104d`): **142 tracked text files / 1,481,548 UTF-8 bytes**.
- Task-scoped contexts: **5–18 files**, **26,426–295,204 bytes**; observed byte reductions **80.07%–98.22%** and file-count reductions **87.32%–96.48%** for these curated task path sets.
- Context selector runtime: about **4.5–5.1 ms** per task in this run (machine/session-specific, not total task time).
- Focused verification commands: **5/5 suites passed**; 12 Node test cases were reported by four focused test invocations, plus the AIPC validator succeeded. These verify existing repository behavior; they do not prove an LLM completed edits correctly.
- Raw per-task values, output test commands and timings: `benchmarks/results.json`.

## Interpretation

This is an honest context-surface comparison using the same five fixed tasks and current checkout, not a controlled before/after agent run. Path selection may omit a relevant file because it uses lexical path ranking and explicit task file lists; it is advisory and must be reviewed/expanded before edits. The required identity/scoring instructions remain mandatory. `output_compressor.py` records exact source hashes and local archive paths but byte reduction alone is not token reduction.

## Remaining benchmark work

A true paired benchmark requires the same task/model/runtime/initial repository state, verified task completion checks, and provider telemetry before/after. This environment has no model routing, prompt-cache controls, or token usage interface; do not claim those gains until a supported host exposes them.
