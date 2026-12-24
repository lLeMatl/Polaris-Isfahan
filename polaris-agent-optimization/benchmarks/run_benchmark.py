#!/usr/bin/env python3
"""Reproducible context-scope benchmark; explicitly not an LLM token benchmark."""
from __future__ import annotations
import json
from pathlib import Path
import sys
import time
import subprocess
from datetime import datetime, timezone
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "polaris-agent-optimization/scripts"))
from context_optimizer import select_context

TEXT = {".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".css", ".html", ".json", ".md", ".yaml", ".yml", ".toml", ".py", ".sh", ".txt", ".xml", ".svg"}

def main() -> int:
    specs = json.loads((ROOT / "polaris-agent-optimization/benchmarks/tasks.json").read_text(encoding="utf-8"))
    baseline = []
    total_bytes = 0
    head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
    tree = subprocess.run(["git", "ls-tree", "-rlz", head], cwd=ROOT, capture_output=True, check=True).stdout.split(b"\0")
    for record in tree:
        if not record:
            continue
        metadata, raw_path = record.split(b"\t", 1)
        fields = metadata.split()
        if len(fields) < 4:
            continue
        rel = raw_path.decode("utf-8", "surrogateescape")
        if Path(rel).suffix.lower() in TEXT:
            baseline.append(rel)
            total_bytes += int(fields[3])
    results = []
    for task in specs["tasks"]:
        started = time.perf_counter()
        selected = select_context(task["task"], task["files"], max_files=100, max_bytes=10**12)
        elapsed = (time.perf_counter() - started) * 1000
        missing = [p for p in task["files"] if not (ROOT / p).is_file()]
        selected_bytes = sum((ROOT / item["path"]).stat().st_size for item in selected["selected"] if (ROOT / item["path"]).is_file())
        baseline_bytes = total_bytes
        test_started = time.perf_counter()
        verified = subprocess.run(task["verification"], cwd=ROOT, capture_output=True, text=True)
        test_ms = (time.perf_counter() - test_started) * 1000
        test_output = verified.stdout + verified.stderr
        summary = {"command": task["verification"], "exit_code": verified.returncode, "runtime_ms": round(test_ms, 3), "passed": verified.returncode == 0}
        import re
        for label, pattern in (("tests", r"# tests (\d+)"), ("passed_tests", r"# pass (\d+)"), ("failed_tests", r"# fail (\d+)")):
            match = re.search(pattern, test_output)
            if match:
                summary[label] = int(match.group(1))
        if verified.returncode != 0:
            summary["output_tail"] = test_output[-4000:]
        results.append({"id": task["id"], "complexity": task["complexity"], "baseline_candidate_files": len(baseline), "selected_files": selected["selected_files"], "baseline_candidate_bytes": baseline_bytes, "selected_context_bytes": selected_bytes, "file_count_reduction_percent": round(100 * (1 - selected["selected_files"] / len(baseline)), 2) if baseline else None, "byte_reduction_percent": round(100 * (1 - selected_bytes / baseline_bytes), 2) if baseline_bytes else None, "selector_tool_runtime_ms": round(elapsed, 3), "focused_verification": summary, "missing_task_files": missing, "input_tokens": None, "output_tokens": None, "model_requests": None, "end_to_end_agent_time": None, "completion_accuracy": None})
    verified_count = sum(1 for item in results if item["focused_verification"]["passed"])
    report = {"generated_at_utc": datetime.now(timezone.utc).isoformat(), "scope": f"same fixed five tasks; baseline = all tracked text files in pre-change Git HEAD {head}; optimized = explicit task file set plus mandatory root instructions and recovery protocol", "metrics_measured": ["tracked file count", "UTF-8 byte count", "local selector runtime", "focused verification test result/runtime"], "focused_verification_success_rate_percent": round(100 * verified_count / len(results), 2) if results else None, "focused_verification_suites_passed": verified_count, "focused_verification_suites_total": len(results), "metrics_unavailable_not_estimated": ["model input/output tokens", "model requests", "API cost", "end-to-end agent time", "task completion accuracy", "tool read counts across a model run"], "source_data": "benchmarks/tasks.json", "results": results}
    out = ROOT / "polaris-agent-optimization/benchmarks/results.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if any(item["missing_task_files"] or not item["focused_verification"]["passed"] for item in results) else 0

if __name__ == "__main__":
    raise SystemExit(main())
