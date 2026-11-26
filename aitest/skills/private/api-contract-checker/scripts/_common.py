#!/usr/bin/env python3

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any


TEXT_EXTENSIONS = {
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".json",
    ".md",
    ".yaml",
    ".yml",
    ".graphql",
    ".gql",
}


@dataclass
class ScriptError(Exception):
    code: str
    message: str
    details: dict[str, Any] | None = None


def parse_args(description: str) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--input", help="JSON input file path")
    parser.add_argument(
        "--pretty", action="store_true", help="Pretty-print JSON output"
    )
    return parser.parse_args()


def load_json_input(args: argparse.Namespace) -> dict[str, Any]:
    if args.input:
        return json.loads(Path(args.input).read_text(encoding="utf-8"))
    raw = sys.stdin.read().strip()
    if not raw:
        return {}
    return json.loads(raw)


def dump_json_output(payload: dict[str, Any], pretty: bool = False) -> None:
    kwargs: dict[str, Any] = {"ensure_ascii": False, "sort_keys": False}
    if pretty:
        kwargs["indent"] = 2
    sys.stdout.write(json.dumps(payload, **kwargs))
    sys.stdout.write("\n")


def fail(error: ScriptError, pretty: bool = False) -> None:
    dump_json_output(
        {
            "success": False,
            "error": {
                "code": error.code,
                "message": error.message,
                "details": error.details or {},
            },
        },
        pretty=pretty,
    )
    raise SystemExit(1)


def absolute_path(path_str: str) -> Path:
    path = Path(path_str)
    if not path.is_absolute():
        raise ScriptError(
            "INVALID_INPUT",
            "workspace must be an absolute path",
            {"workspace": path_str},
        )
    return path


def normalize_api_dependency(value: str) -> str:
    normalized = re.sub(r"\s+", " ", value.strip())
    return normalized


def is_text_file(path: Path) -> bool:
    return path.suffix.lower() in TEXT_EXTENSIONS


def iter_text_files(workspace: Path) -> list[Path]:
    files: list[Path] = []
    for path in workspace.rglob("*"):
        if not path.is_file():
            continue
        if (
            ".git" in path.parts
            or "node_modules" in path.parts
            or "dist" in path.parts
            or "build" in path.parts
        ):
            continue
        if is_text_file(path):
            files.append(path)
    return files


def safe_read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return path.read_text(encoding="utf-8", errors="ignore")
