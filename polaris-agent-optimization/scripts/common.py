"""Shared, local-only helpers for POLARIS command-line tools."""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path
import tempfile

ROOT = Path(__file__).resolve().parents[2]
# settings.yaml is JSON-compatible YAML so standard-library parsing works without PyYAML.
SETTINGS = json.loads((ROOT / "polaris-agent-optimization/config/settings.yaml").read_text(encoding="utf-8"))
STATE = Path(os.environ.get("POLARIS_STATE_DIR", ROOT / SETTINGS.get("state_dir", ".polaris"))).expanduser().resolve()


def repo_path(raw: str) -> Path:
    path = (ROOT / raw).resolve() if not Path(raw).is_absolute() else Path(raw).resolve()
    try:
        path.relative_to(ROOT)
    except ValueError as exc:
        raise ValueError(f"path must remain inside repository: {raw}") from exc
    return path


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_fingerprint(paths: list[Path]) -> str:
    digest = hashlib.sha256()
    for path in sorted(paths, key=lambda p: p.as_posix()):
        try:
            rel = path.relative_to(ROOT).as_posix()
            payload = path.read_bytes()
            marker = b"FILE\0" + rel.encode() + b"\0" + hashlib.sha256(payload).digest()
        except FileNotFoundError:
            marker = b"MISSING\0" + path.as_posix().encode()
        digest.update(marker)
    return digest.hexdigest()


def atomic_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2, sort_keys=True)
        handle.write("\n")
        temporary = Path(handle.name)
    os.replace(temporary, path)


def tracked_files() -> list[str]:
    import subprocess
    result = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, check=True, capture_output=True)
    return [item.decode("utf-8", "surrogateescape") for item in result.stdout.split(b"\0") if item]
