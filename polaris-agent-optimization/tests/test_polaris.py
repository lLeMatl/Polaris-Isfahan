from __future__ import annotations
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "polaris-agent-optimization/scripts"


def run_script(name: str, *args: str, state: Path | None = None) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    if state:
        env["POLARIS_STATE_DIR"] = str(state)
    return subprocess.run([sys.executable, str(SCRIPTS / name), *args], cwd=ROOT, env=env, capture_output=True, text=True)


class ContextTests(unittest.TestCase):
    def test_agent_rule_tasks_force_root_entry_point_only(self):
        result = run_script("context_optimizer.py", "--task", "review agent rules and project instructions", "--format", "json")
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)
        paths = {item["path"] for item in data["selected"]}
        self.assertIn("AGENTS.md", paths)
        self.assertEqual(data["missing_required"], [])
        self.assertIn("no source content read", data["method"])
        self.assertNotIn("root entry point", result.stdout)

    def test_security_and_merge_tasks_include_recovery_protocol(self):
        result = run_script("context_optimizer.py", "--task", "security review and merge checks", "--format", "json")
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)
        paths = {item["path"] for item in data["selected"]}
        self.assertIn("AUTONOMOUS-RECOVERY-PROTOCOL.md", paths)
        self.assertEqual(data["missing_required"], [])

    def test_user_supplied_include_outside_repo_is_rejected(self):
        result = run_script("context_optimizer.py", "--task", "test", "--include", "/etc/passwd")
        self.assertEqual(result.returncode, 2)


class OutputTests(unittest.TestCase):
    def test_compression_keeps_errors_and_exact_archive(self):
        raw = ("progress: normal repeated line\n" * 200 + "ERROR src/state/store.js:42 failed exit status 1\n" + "tail info\n" * 40 + "API_KEY=super-secret\n").encode()
        with tempfile.TemporaryDirectory() as temp:
            env = os.environ.copy(); env["POLARIS_STATE_DIR"] = temp
            proc = subprocess.run([sys.executable, str(SCRIPTS / "output_compressor.py"), "--label", "fixture"], input=raw, cwd=ROOT, env=env, capture_output=True)
            self.assertEqual(proc.returncode, 0, proc.stderr.decode())
            capsule = proc.stdout.decode()
            self.assertIn("ERROR src/state/store.js:42 failed exit status 1", capsule)
            self.assertIn("API_KEY=<redacted>", capsule)
            self.assertNotIn("super-secret", capsule)
            self.assertIn("sha256=", capsule)
            archives = list((Path(temp) / "archive").glob("*.log"))
            self.assertEqual(len(archives), 1)
            self.assertEqual(archives[0].read_bytes(), raw)
            recovered = subprocess.run([sys.executable, str(SCRIPTS / "output_compressor.py"), "--retrieve", archives[0].stem], cwd=ROOT, env=env, capture_output=True)
            self.assertEqual(recovered.returncode, 0, recovered.stderr.decode())
            self.assertEqual(recovered.stdout, raw)

    def test_token_analyzer_never_invents_token_count(self):
        result = run_script("token_analyzer.py", "--input", "package.json")
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)
        self.assertIsNone(data["files"][0]["token_count"])
        self.assertIn("not token estimates", data["note"])


class TrackerTests(unittest.TestCase):
    def test_dependency_conflict_idempotency_and_critical_gate(self):
        with tempfile.TemporaryDirectory() as temp:
            state = Path(temp)
            a = run_script("task_tracker.py", "start", "T-A", "--input", "package.json", "--work", "root build configuration v1", "--critical", state=state)
            self.assertEqual(a.returncode, 0, a.stderr)
            conflict = run_script("task_tracker.py", "start", "T-B", "--input", "package.json", "--work", "inspect config", state=state)
            self.assertEqual(conflict.returncode, 2)
            no_evidence = run_script("task_tracker.py", "finish", "T-A", "--status", "success", state=state)
            self.assertEqual(no_evidence.returncode, 2)
            done = run_script("task_tracker.py", "finish", "T-A", "--status", "success", "--verified-by", "python unittest", "--output", "package.json", state=state)
            self.assertEqual(done.returncode, 0, done.stderr)
            skip = run_script("task_tracker.py", "start", "T-A", "--input", "package.json", "--work", "root build configuration v1", "--critical", state=state)
            self.assertIn('"action": "skip"', skip.stdout)
            dependent = run_script("task_tracker.py", "start", "T-B", "--input", "README.md", "--work", "read project docs v1", "--depends-on", "T-A", state=state)
            self.assertEqual(dependent.returncode, 0, dependent.stderr)

    def test_declared_input_change_blocks_stale_success(self):
        state_root = ROOT / ".polaris"
        state_root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=state_root) as temp:
            temp_path = Path(temp)
            input_file = temp_path / "tracked-input.txt"
            input_file.write_text("version one", encoding="utf-8")
            relative = input_file.relative_to(ROOT).as_posix()
            with tempfile.TemporaryDirectory() as state:
                started = run_script("task_tracker.py", "start", "T-STALE", "--input", relative, "--work", "validate local fixture v1", state=Path(state))
                self.assertEqual(started.returncode, 0, started.stderr)
                input_file.write_text("version two", encoding="utf-8")
                stale = run_script("task_tracker.py", "finish", "T-STALE", "--status", "success", "--verified-by", "test", state=Path(state))
                self.assertEqual(stale.returncode, 2)
                self.assertIn("inputs changed", stale.stderr)


class CacheTests(unittest.TestCase):
    def test_content_key_store_and_retrieve_are_integrity_checked(self):
        with tempfile.TemporaryDirectory() as temp:
            state = Path(temp)
            key_result = run_script("cache_manager.py", "key", "--command", "lint-v1", "--input", "package.json", state=state)
            self.assertEqual(key_result.returncode, 0, key_result.stderr)
            key = json.loads(key_result.stdout)["key"]
            store = run_script("cache_manager.py", "put", "--key", key, "--command", "lint-v1", "--input", "package.json", "--file", "package.json", state=state)
            self.assertEqual(store.returncode, 0, store.stderr)
            restored = run_script("cache_manager.py", "get", "--key", key, "--command", "lint-v1", "--input", "package.json", state=state)
            self.assertEqual(restored.returncode, 0, restored.stderr)
            self.assertEqual(restored.stdout, (ROOT / "package.json").read_text(encoding="utf-8"))
            mismatch = run_script("cache_manager.py", "put", "--key", key, "--command", "different-command", "--input", "package.json", "--file", "package.json", state=state)
            self.assertEqual(mismatch.returncode, 2)
            stale_read = run_script("cache_manager.py", "get", "--key", key, "--command", "lint-v1", "--input", "README.md", state=state)
            self.assertEqual(stale_read.returncode, 2)


class BenchmarkTests(unittest.TestCase):
    def test_five_task_benchmark_is_explicit_about_unavailable_telemetry(self):
        results_path = ROOT / "polaris-agent-optimization/benchmarks/results.json"
        previous_results = results_path.read_bytes() if results_path.exists() else None
        try:
            result = subprocess.run([sys.executable, str(ROOT / "polaris-agent-optimization/benchmarks/run_benchmark.py")], cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            data = json.loads(result.stdout)
            self.assertEqual(len(data["results"]), 5)
            self.assertTrue(all(row["input_tokens"] is None and row["model_requests"] is None for row in data["results"]))
            self.assertTrue(all(row["missing_task_files"] == [] for row in data["results"]))
            self.assertTrue(all(row["focused_verification"]["passed"] for row in data["results"]))
        finally:
            # Testing must not silently replace the committed, explicitly-run benchmark snapshot.
            if previous_results is None:
                results_path.unlink(missing_ok=True)
            else:
                results_path.write_bytes(previous_results)

if __name__ == "__main__":
    unittest.main()
