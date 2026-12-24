#!/usr/bin/env python3
"""Report local text-size metrics and optional observed provider telemetry."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import sys
from common import repo_path


def analyze(path: Path) -> dict:
    data = path.read_bytes()
    text = data.decode("utf-8", errors="replace")
    return {"path": str(path), "utf8_bytes": len(data), "characters": len(text), "lines": len(text.splitlines()), "token_count": None, "token_count_source": "unavailable: no provider tokenizer/telemetry supplied"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", action="append", required=True, help="In-repository text file; repeatable")
    parser.add_argument("--observed-input-tokens", type=int)
    parser.add_argument("--observed-output-tokens", type=int)
    parser.add_argument("--model-requests", type=int)
    parser.add_argument("--tool-seconds", type=float)
    parser.add_argument("--observed-cost", type=float, help="Cost supplied by the actual provider usage record")
    parser.add_argument("--cost-currency", help="Currency/unit exactly as reported by the provider")
    args = parser.parse_args()
    for label, value in (("observed-input-tokens", args.observed_input_tokens), ("observed-output-tokens", args.observed_output_tokens), ("model-requests", args.model_requests), ("tool-seconds", args.tool_seconds), ("observed-cost", args.observed_cost)):
        if value is not None and value < 0:
            parser.error(f"--{label} must be nonnegative")
    if args.observed_cost is not None and not args.cost_currency:
        parser.error("--observed-cost requires --cost-currency exactly as reported")
    try:
        files = [analyze(repo_path(item)) for item in args.input]
    except (ValueError, OSError) as exc:
        print(f"token analyzer: {exc}", file=sys.stderr)
        return 2
    telemetry_present = args.observed_input_tokens is not None or args.observed_output_tokens is not None
    result = {
        "files": files,
        "totals": {"utf8_bytes": sum(f["utf8_bytes"] for f in files), "characters": sum(f["characters"] for f in files), "lines": sum(f["lines"] for f in files)},
        "observed_model_telemetry": {"input_tokens": args.observed_input_tokens, "output_tokens": args.observed_output_tokens, "total_tokens": (args.observed_input_tokens + args.observed_output_tokens) if args.observed_input_tokens is not None and args.observed_output_tokens is not None else None, "requests": args.model_requests, "tool_seconds": args.tool_seconds, "cost": args.observed_cost, "cost_currency": args.cost_currency, "available": telemetry_present or args.model_requests is not None or args.tool_seconds is not None or args.observed_cost is not None},
        "note": "Bytes/chars are not token estimates. Missing provider usage values remain null; model cost, latency, and call counts are not inferred."
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
