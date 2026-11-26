#!/usr/bin/env python3

from __future__ import annotations

import argparse
import json
import os
import re
import shlex
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any


ROOT_DIR = Path(__file__).resolve().parents[4]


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
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview actions without mutating the filesystem",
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


def load_profile(relative_path: str) -> dict[str, Any]:
    return json.loads((ROOT_DIR / relative_path).read_text(encoding="utf-8"))


def repo_slug(repo: str) -> str:
    cleaned = repo.rstrip("/")
    last = cleaned.split("/")[-1]
    last = last.split(":")[-1]
    if last.endswith(".git"):
        last = last[:-4]
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", last).strip("-")
    return slug or "repo"


def absolute_path(path_str: str) -> Path:
    path = Path(path_str)
    if not path.is_absolute():
        raise ScriptError("INVALID_INPUT", "Path must be absolute", {"path": path_str})
    return path


def run_command(
    command: list[str], cwd: Path | None = None, check: bool = True
) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        command,
        cwd=str(cwd) if cwd else None,
        capture_output=True,
        text=True,
        check=False,
    )
    if check and result.returncode != 0:
        raise ScriptError(
            "COMMAND_FAILED",
            "Command execution failed",
            {
                "command": command,
                "cwd": str(cwd) if cwd else None,
                "returncode": result.returncode,
                "stdout": result.stdout,
                "stderr": result.stderr,
            },
        )
    return result


def read_text_if_exists(path: Path) -> str | None:
    if not path.exists():
        return None
    return path.read_text(encoding="utf-8").strip()


def read_package_json(workspace: Path) -> dict[str, Any]:
    package_json = workspace / "package.json"
    if not package_json.exists():
        return {}
    return json.loads(package_json.read_text(encoding="utf-8"))


def resolve_repository_profile(
    input_payload: dict[str, Any], profile: dict[str, Any]
) -> dict[str, Any]:
    app_key = input_payload.get("appKey")
    repo = input_payload.get("repo")
    repositories = profile.get("repositories", [])

    if app_key:
        for item in repositories:
            if item.get("appKey") == app_key:
                return item

    if repo:
        for item in repositories:
            if item.get("repo") == repo:
                return item

    raise ScriptError(
        "REPO_PROFILE_NOT_FOUND",
        "No repository profile matched appKey or repo",
        {"appKey": app_key, "repo": repo},
    )


def detect_package_manager(
    workspace: Path, hint: str | None, profile_value: str | None
) -> tuple[str, list[str]]:
    warnings: list[str] = []
    detected: str | None = None
    if (workspace / "pnpm-lock.yaml").exists():
        detected = "pnpm"
    elif (workspace / "yarn.lock").exists():
        detected = "yarn"
    elif (workspace / "package-lock.json").exists():
        detected = "npm"
    else:
        package_json = read_package_json(workspace)
        package_manager = package_json.get("packageManager")
        if isinstance(package_manager, str):
            detected = package_manager.split("@", 1)[0]

    final_value = detected or hint or profile_value or "npm"
    if detected and profile_value and detected != profile_value:
        warnings.append(
            f"profile packageManager={profile_value}, but repo facts indicate {detected}"
        )
    return final_value, warnings


def detect_node_version(
    workspace: Path, profile_value: str | None
) -> tuple[str, list[str]]:
    warnings: list[str] = []
    nvmrc = read_text_if_exists(workspace / ".nvmrc")
    if nvmrc:
        return nvmrc, warnings

    package_json = read_package_json(workspace)
    engines = package_json.get("engines")
    if isinstance(engines, dict) and isinstance(engines.get("node"), str):
        return engines["node"], warnings

    if profile_value:
        return profile_value, warnings

    warnings.append("nodeVersion not detected from repo facts or profile")
    return "unknown", warnings


def merge_install_command(
    package_manager: str,
    repository_profile: dict[str, Any],
    root_profile: dict[str, Any],
) -> str:
    if repository_profile.get("installCommand"):
        return repository_profile["installCommand"]
    return (
        root_profile.get("defaults", {})
        .get("install", {})
        .get(package_manager, f"{package_manager} install")
    )


def is_engine_error(error: ScriptError) -> bool:
    details = error.details or {}
    text = "\n".join(
        str(details.get(key, "")) for key in ("stdout", "stderr", "message")
    )
    lowered = text.lower()
    markers = [
        "unsupported environment",
        "unsupported engine",
        "engines.pnpm",
        "engines.node",
        "bad pnpm and/or node.js version",
    ]
    return any(marker in lowered for marker in markers)


def run_shell_command(
    script: str, cwd: Path | None = None, check: bool = True
) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        ["bash", "-lc", script],
        cwd=str(cwd) if cwd else None,
        capture_output=True,
        text=True,
        check=False,
    )
    if check and result.returncode != 0:
        raise ScriptError(
            "COMMAND_FAILED",
            "Shell command execution failed",
            {
                "script": script,
                "cwd": str(cwd) if cwd else None,
                "returncode": result.returncode,
                "stdout": result.stdout,
                "stderr": result.stderr,
            },
        )
    return result


def install_with_fallbacks(
    install_command: str,
    cwd: Path,
    fallback_commands: list[str],
) -> tuple[int, list[dict[str, Any]]]:
    attempts: list[dict[str, Any]] = []
    try:
        run_command(shlex.split(install_command), cwd=cwd)
        attempts.append({"mode": "direct", "command": install_command, "success": True})
        return 1, attempts
    except ScriptError as error:
        attempts.append(
            {
                "mode": "direct",
                "command": install_command,
                "success": False,
                "details": error.details or {},
            }
        )
        if not is_engine_error(error):
            raise ScriptError(
                "DEPENDENCY_INSTALL_FAILED",
                "Dependency installation failed",
                {"attempts": attempts},
            )

    nvm_bootstrap = (
        'export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"'
    )
    for index, fallback in enumerate(fallback_commands, start=2):
        script = f"set -e; {nvm_bootstrap}; {fallback}; {install_command}"
        try:
            run_shell_command(script, cwd=cwd)
            attempts.append({"mode": "fallback", "command": fallback, "success": True})
            return index, attempts
        except ScriptError as error:
            attempts.append(
                {
                    "mode": "fallback",
                    "command": fallback,
                    "success": False,
                    "details": error.details or {},
                }
            )

    raise ScriptError(
        "DEPENDENCY_INSTALL_FAILED",
        "Dependency installation failed after nvm fallback attempts",
        {"attempts": attempts},
    )
