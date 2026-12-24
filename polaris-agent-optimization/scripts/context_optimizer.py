#!/usr/bin/env python3
"""Rank tracked paths for a task without reading or truncating their contents."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import re
import sys
from common import ROOT, SETTINGS, tracked_files

TEXT_SUFFIXES = {".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".css", ".html", ".json", ".md", ".yaml", ".yml", ".toml", ".py", ".sh", ".txt", ".xml", ".svg"}
SKIP_PARTS = {"node_modules", "dist", "build", ".git", ".dev", "assets", ".cache", "coverage"}
BASE_REQUIRED = ["AGENTS.md"]
RECOVERY_TERMS = re.compile(r"security|privacy|secret|sensitive|merge|pull request|امنیت|خصوصی|محرمانه|مرج|ادغام", re.I)


def words(text: str) -> set[str]:
    return {word.lower() for word in re.findall(r"[A-Za-z0-9_-]{2,}|[\u0600-\u06ff]{3,}", text)}


def select_context(task: str, includes: list[str] | None = None, max_files: int = 14, max_bytes: int = 160000) -> dict:
    include = list(dict.fromkeys([*BASE_REQUIRED, *(includes or [])]))
    for rel in include:
        candidate = (ROOT / rel).resolve()
        try:
            candidate.relative_to(ROOT)
        except ValueError as exc:
            raise ValueError(f"include path must remain inside repository: {rel}") from exc
    if RECOVERY_TERMS.search(task):
        include.append("AUTONOMOUS-RECOVERY-PROTOCOL.md")
    include = list(dict.fromkeys(include))
    candidates: list[tuple[int, str, int, list[str]]] = []
    task_words = words(task)
    for rel in tracked_files():
        path = Path(rel)
        if path.suffix.lower() not in TEXT_SUFFIXES or SKIP_PARTS.intersection(path.parts):
            continue
        try:
            size = (ROOT / path).stat().st_size
        except OSError:
            continue
        path_words = words(path.as_posix().replace("/", " "))
        hits = sorted(task_words & path_words)
        score = len(hits) * 10
        if path.parts and path.parts[0] in task_words:
            score += 4
        if rel in include:
            score += 10000
        if score > 0:
            candidates.append((score, rel, size, hits))
    # Stable ordering: mandatory/include files first, then relevance, then path.
    candidates.sort(key=lambda row: (-row[0], row[1]))
    selected = []
    selected_names = set()
    used = 0
    for _, rel, size, hits in candidates:
        required = rel in include
        if rel in selected_names:
            continue
        if not required and (len(selected) >= max_files or used + size > max_bytes):
            continue
        selected.append({"path": rel, "bytes": size, "matched_terms": hits, "required": required})
        selected_names.add(rel)
        used += size
    # Explicit required paths must exist and cannot silently disappear because of budgets.
    missing = [rel for rel in include if not (ROOT / rel).is_file()]
    for rel in include:
        if rel not in selected_names and (ROOT / rel).is_file():
            size = (ROOT / rel).stat().st_size
            selected.insert(0, {"path": rel, "bytes": size, "matched_terms": [], "required": True})
            selected_names.add(rel)
            used += size
    return {"task": task, "method": "tracked-path lexical ranking; no source content read", "selected": selected, "selected_files": len(selected), "selected_bytes": used, "missing_required": missing, "warning": "Advisory only: confirm completeness before editing; no file content is truncated or omitted by this tool."}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--task", required=True)
    parser.add_argument("--include", action="append", default=[], help="Explicit in-repository path to include; repeatable")
    parser.add_argument("--max-files", type=int, default=SETTINGS["context"]["max_files"])
    parser.add_argument("--max-bytes", type=int, default=SETTINGS["context"]["max_bytes"])
    parser.add_argument("--format", choices=["paths", "json"], default="paths")
    args = parser.parse_args()
    try:
        result = select_context(args.task, args.include, args.max_files, args.max_bytes)
    except (ValueError, OSError) as exc:
        print(f"context optimizer: {exc}", file=sys.stderr)
        return 2
    if args.format == "json":
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        for item in result["selected"]:
            print(f"{item['path']}\t{item['bytes']} B" + ("\t[required]" if item["required"] else ""))
        print(f"# {result['selected_files']} paths; {result['selected_bytes']} bytes; advisory, no content read")
        if result["missing_required"]:
            print(f"# missing required paths: {', '.join(result['missing_required'])}", file=sys.stderr)
    return 0 if not result["missing_required"] else 1

if __name__ == "__main__":
    raise SystemExit(main())
