#!/usr/bin/env python3
"""Local dependency-aware task journal with input invalidation and write-conflict guards."""
from __future__ import annotations
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import fcntl
import hashlib
import json
from pathlib import Path
import re
import sys
from common import STATE, atomic_json, file_fingerprint, repo_path

ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")

@contextmanager
def locked_state():
    STATE.mkdir(parents=True, exist_ok=True)
    lock_path = STATE / "task-state.lock"
    with lock_path.open("a+") as lock:
        fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
        file = STATE / "task-state.json"
        data = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {"version": 1, "tasks": {}}
        yield data
        atomic_json(file, data)


def validate_id(value: str) -> None:
    if not ID_RE.fullmatch(value):
        raise ValueError(f"invalid task id: {value}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    start = sub.add_parser("start")
    start.add_argument("task_id")
    start.add_argument("--input", action="append", required=True)
    start.add_argument("--work", required=True, help="Stable description/version of the exact operation being tracked")
    start.add_argument("--depends-on", action="append", default=[])
    start.add_argument("--critical", action="store_true")
    start.add_argument("--force", action="store_true", help="Re-run a completed unchanged task deliberately")
    finish = sub.add_parser("finish")
    finish.add_argument("task_id")
    finish.add_argument("--status", choices=["success", "failure"], required=True)
    finish.add_argument("--output", action="append", default=[])
    finish.add_argument("--verified-by", help="Required for successful critical work")
    finish.add_argument("--note", default="")
    sub.add_parser("list")
    args = parser.parse_args()
    try:
        if args.command == "start":
            validate_id(args.task_id)
            inputs = [repo_path(raw) for raw in args.input]
            rels = sorted(path.relative_to(repo_path(".")).as_posix() for path in inputs)
            raw_fingerprint = file_fingerprint(inputs)
            fingerprint = hashlib.sha256(json.dumps({"inputs": raw_fingerprint, "work": args.work}, sort_keys=True).encode()).hexdigest()
            with locked_state() as data:
                tasks = data.setdefault("tasks", {})
                for dep in args.depends_on:
                    validate_id(dep)
                    record = tasks.get(dep)
                    if not record or record.get("status") != "success":
                        raise ValueError(f"dependency {dep} is not completed successfully")
                prior = tasks.get(args.task_id)
                if prior and prior.get("status") == "active":
                    raise ValueError(f"task {args.task_id} is already active")
                if prior and prior.get("status") == "success" and prior.get("input_fingerprint") == fingerprint and not args.force:
                    print(json.dumps({"task": args.task_id, "action": "skip", "reason": "completed inputs unchanged", "input_fingerprint": fingerprint}))
                    return 0
                for other_id, other in tasks.items():
                    if other_id == args.task_id or other.get("status") != "active":
                        continue
                    overlap = sorted(set(rels) & set(other.get("inputs", [])))
                    if overlap:
                        raise ValueError(f"active task {other_id} shares input files: {', '.join(overlap)}")
                history = prior.get("attempts", []) if prior else []
                attempt = {"status": "active", "started_at": datetime.now(timezone.utc).isoformat(), "input_fingerprint": fingerprint, "raw_input_fingerprint": raw_fingerprint, "work": args.work, "inputs": rels, "depends_on": args.depends_on, "critical": args.critical, "output": [], "note": ""}
                history.append(attempt)
                tasks[args.task_id] = {"status": "active", "input_fingerprint": fingerprint, "inputs": rels, "depends_on": args.depends_on, "critical": args.critical, "attempts": history}
                print(json.dumps({"task": args.task_id, "action": "started", "input_fingerprint": fingerprint, "inputs": rels, "conflict_check": "passed"}, ensure_ascii=False))
            return 0
        if args.command == "finish":
            validate_id(args.task_id)
            outputs = [repo_path(raw).relative_to(repo_path(".")).as_posix() for raw in args.output]
            with locked_state() as data:
                record = data.get("tasks", {}).get(args.task_id)
                if not record or record.get("status") != "active":
                    raise ValueError(f"task {args.task_id} is not active")
                if args.status == "success" and record.get("critical") and not args.verified_by:
                    raise ValueError("critical task requires --verified-by evidence before success")
                if args.status == "success":
                    current = file_fingerprint([repo_path(rel) for rel in record.get("inputs", [])])
                    saved_inputs = record["attempts"][-1].get("raw_input_fingerprint")
                    if current != saved_inputs:
                        raise ValueError("declared inputs changed during task; do not mark stale work successful")
                attempt = record["attempts"][-1]
                attempt.update({"status": args.status, "finished_at": datetime.now(timezone.utc).isoformat(), "output": outputs, "verified_by": args.verified_by, "note": args.note})
                record.update({"status": args.status, "output": outputs, "verified_by": args.verified_by, "note": args.note})
                print(json.dumps({"task": args.task_id, "status": args.status, "output": outputs}, ensure_ascii=False))
            return 0
        state_file = STATE / "task-state.json"
        current = json.loads(state_file.read_text(encoding="utf-8")) if state_file.exists() else {"version": 1, "tasks": {}}
        print(json.dumps(current, ensure_ascii=False, indent=2))
        return 0
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        print(f"task tracker: {exc}", file=sys.stderr)
        return 2

if __name__ == "__main__":
    raise SystemExit(main())
