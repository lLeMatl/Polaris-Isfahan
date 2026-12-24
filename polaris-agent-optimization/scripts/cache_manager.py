#!/usr/bin/env python3
"""Content-addressed cache for caller-selected deterministic local artifacts."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from common import SETTINGS, STATE, repo_path

CACHE = STATE / "cache"
VERSION = "polaris-cache-v1"


def make_key(command: str, inputs: list[str]) -> tuple[str, dict]:
    records = []
    digest = hashlib.sha256(VERSION.encode() + b"\0" + command.encode() + b"\0")
    for raw in sorted(inputs):
        path = repo_path(raw)
        payload = path.read_bytes()
        item = {"path": path.relative_to(repo_path(".")).as_posix(), "sha256": hashlib.sha256(payload).hexdigest(), "bytes": len(payload)}
        records.append(item)
        digest.update(item["path"].encode() + b"\0" + bytes.fromhex(item["sha256"]))
    return digest.hexdigest(), {"version": VERSION, "command": command, "inputs": records}


def valid_key(value: str) -> bool:
    return bool(re.fullmatch(r"[a-f0-9]{64}", value))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    key = sub.add_parser("key")
    key.add_argument("--command", required=True, help="Stable command/version descriptor; nothing is executed")
    key.add_argument("--input", action="append", required=True)
    put = sub.add_parser("put")
    put.add_argument("--key", required=True)
    put.add_argument("--command", required=True)
    put.add_argument("--input", action="append", required=True)
    put.add_argument("--file", required=True, help="Repository file containing deterministic output")
    get = sub.add_parser("get")
    get.add_argument("--key", required=True)
    get.add_argument("--command", required=True)
    get.add_argument("--input", action="append", required=True)
    get.add_argument("--output", help="Repository path; omit to stream exact bytes to stdout")
    has = sub.add_parser("has")
    has.add_argument("--key", required=True)
    args = parser.parse_args()
    try:
        if not SETTINGS["cache"]["enabled"]:
            raise ValueError("cache disabled by polaris-agent-optimization/config/settings.yaml")
        CACHE.mkdir(parents=True, exist_ok=True)
        if args.action == "key":
            value, details = make_key(args.command, args.input)
            print(json.dumps({"key": value, **details}, ensure_ascii=False, indent=2))
            return 0
        if not valid_key(args.key):
            raise ValueError("key must be a lowercase SHA-256 hex digest")
        artifact = CACHE / f"{args.key}.bin"
        metadata = CACHE / f"{args.key}.json"
        if args.action == "has":
            print("hit" if artifact.is_file() and metadata.is_file() else "miss")
            return 0 if artifact.is_file() and metadata.is_file() else 1
        if args.action == "put":
            expected_key, descriptor = make_key(args.command, args.input)
            if expected_key != args.key:
                raise ValueError("provided key does not match the declared command and current input contents")
            source = repo_path(args.file)
            payload = source.read_bytes()
            fd, temp_name = tempfile.mkstemp(dir=CACHE, prefix=".tmp-")
            with os.fdopen(fd, "wb") as handle:
                handle.write(payload)
            os.replace(temp_name, artifact)
            metadata.write_text(json.dumps({"key": args.key, "descriptor": descriptor, "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest(), "source": source.relative_to(repo_path(".")).as_posix()}, indent=2) + "\n", encoding="utf-8")
            print(json.dumps({"stored": args.key, "bytes": len(payload), "cache_dir": str(CACHE)}))
            return 0
        expected_key, _ = make_key(args.command, args.input)
        if expected_key != args.key:
            raise ValueError("requested key does not match the current declared command and input contents")
        if not artifact.is_file() or not metadata.is_file():
            print("cache miss", file=sys.stderr)
            return 1
        info = json.loads(metadata.read_text(encoding="utf-8"))
        payload = artifact.read_bytes()
        if hashlib.sha256(payload).hexdigest() != info.get("sha256") or len(payload) != info.get("bytes"):
            raise ValueError("cached artifact failed integrity check")
        if args.output:
            dest = repo_path(args.output)
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(payload)
            print(f"restored {len(payload)} bytes to {dest.relative_to(repo_path('.'))}")
        else:
            sys.stdout.buffer.write(payload)
        return 0
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        print(f"cache manager: {exc}", file=sys.stderr)
        return 2

if __name__ == "__main__":
    raise SystemExit(main())
