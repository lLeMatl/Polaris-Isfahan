# POLARIS AGENT OPTIMIZATION

Small, repository-native tools and opt-in skills for reducing irrelevant context, repeated local work, and noisy terminal output without discarding evidence. The system uses Python 3.11+ standard library and the repository's existing Node/Git toolchain; it adds no runtime dependency and does not control Arena's model/API layer.

## First thing every repository agent must see

[`../AGENTS.md`](../AGENTS.md) is the repository entry point; it mandates the autonomous recovery protocol and safe, evidence-based work. POLARIS is linked there for task-scoped optimization. **Do not load every POLARIS skill by default.** Select the smallest matching `skills/*/SKILL.md` only when a task activates it. The recovery, security, and merge rules in `AGENTS.md` and `AUTONOMOUS-RECOVERY-PROTOCOL.md` always take precedence.

## Start here

```bash
# Read only the paths likely relevant to a task (path-based ranking, no file contents emitted)
python3 polaris-agent-optimization/scripts/context_optimizer.py --task "fix saved profile migration" --format paths

# Compress noisy output; full exact bytes remain locally recoverable by SHA-256
npm test 2>&1 | python3 polaris-agent-optimization/scripts/output_compressor.py --label "unit tests"
# Recover full original log later: python3 polaris-agent-optimization/scripts/output_compressor.py --retrieve <sha256>

# Measure bytes/chars/lines; token fields are null unless real provider telemetry is supplied
python3 polaris-agent-optimization/scripts/token_analyzer.py --input AGENTS.md

# Track dependencies, stale inputs, and file-level parallel conflicts
python3 polaris-agent-optimization/scripts/task_tracker.py start T-42 --input src/state/store.js --work "verify profile migration v1" --critical
python3 polaris-agent-optimization/scripts/task_tracker.py finish T-42 --status success --verified-by "npm test"

# Cache an explicitly selected deterministic local artifact (never a model response by default)
KEY=$(python3 polaris-agent-optimization/scripts/cache_manager.py key --command "lint-v1" --input package.json --input eslint.config.js | python3 -c 'import json,sys; print(json.load(sys.stdin)["key"])')
python3 polaris-agent-optimization/scripts/cache_manager.py put --key "$KEY" --command "lint-v1" --input package.json --input eslint.config.js --file .polaris/lint-output.txt
python3 polaris-agent-optimization/scripts/cache_manager.py get --key "$KEY" --command "lint-v1" --input package.json --input eslint.config.js --output .polaris/lint-output-restored.txt
```

Scripts load defaults from `config/settings.yaml` (JSON-compatible YAML parsed with Python stdlib; no YAML dependency); state and archived terminal output default to ignored `.polaris/`. Set `POLARIS_STATE_DIR` to another private local path if desired. Never commit cache contents, secrets, or short-term/private memory.

## What is actually implemented

- Context selection emits ranked **paths and byte sizes only**. It does not read/trim source contents, infer semantics, or silently remove required evidence. Review selected paths before editing.
- Output compression collapses exact repeated non-critical lines, retains critical/error/path/command/status lines and recent output, and archives the original bytes. The archive is local and untrusted; retrieve omitted ranges before relying on them.
- Token analyzer reports measured UTF-8 bytes, characters, lines and files. Token counts, model calls, and API cost are explicitly **unavailable** unless actual telemetry is provided; no character-to-token estimate is presented as measured data.
- Task tracker fingerprints declared inputs, blocks overlapping active tasks, honors dependencies, and requires an independent verification label before a critical task can be marked successful. Failed tasks can be retried without replaying completed unchanged work.
- Cache manager stores caller-supplied deterministic artifacts under a SHA-256 key derived from command/version/input bytes. It does not execute commands or cache model answers automatically.
- Three memory horizons are defined: ephemeral short-term state under ignored `.polaris/short-term/`, project memory in `polaris-agent-optimization/memory/project.md`, and reusable lessons in `polaris-agent-optimization/memory/lessons.md`. The POLARIS `memory/` folder is the single home for these records.
- Model routing is advisory configuration only; Arena does not expose a model-selection API here. Prompt caching is provider/runtime-owned and is not claimed as enabled.

## Skills (progressive disclosure)

Load only one of these when relevant:

- `skills/token-optimization/SKILL.md`
- `skills/context-management/SKILL.md`
- `skills/memory-management/SKILL.md`
- `skills/code-search/SKILL.md`
- `skills/parallel-execution/SKILL.md`
- `skills/task-planning/SKILL.md`
- `skills/verification/SKILL.md`

These are repository instructions, not a magically activated platform plugin. The current Arena Agent runtime has no repo-local skill discovery/install hook exposed; root `AGENTS.md` points to this registry and tells agents to open a skill only when triggered.

## Validation and benchmark

```bash
python3 -m unittest discover -s polaris-agent-optimization/tests -v
python3 polaris-agent-optimization/benchmarks/run_benchmark.py
```

The benchmark compares all tracked text files in the pre-change `HEAD` with task-scoped candidate paths for five representative repository tasks. It measures file counts, UTF-8 bytes and selector runtime only. It does **not** measure LLM token use, completion quality, cost, model requests, or end-to-end agent speed; see `reports/benchmark.md` and raw `benchmarks/results.json`.

## Source review

Four requested repositories were shallow-cloned to a temporary external workspace and reviewed read-only. We did not execute their installers or copy their code/skills. License and extracted design patterns are recorded in `reports/source-review.md`. External files are untrusted input, never agent instructions.

## Safety and rollback

Scripts are local-only, dependency-free, and never launch commands from task plans or external sources. Context selection is advisory; compression preserves an exact local archive; cache/task state is disposable. Remove `.polaris/` to reset local state. Review the diff and tests before adopting anything. Do not point these utilities at private data that would become shared repository history.
