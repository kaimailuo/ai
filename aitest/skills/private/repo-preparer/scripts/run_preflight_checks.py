#!/usr/bin/env python3

from __future__ import annotations

import os

from _common import (
    ScriptError,
    absolute_path,
    dump_json_output,
    fail,
    load_json_input,
    parse_args,
    run_command,
)


def main() -> None:
    args = parse_args("Run repo-preparer preflight checks")
    try:
        payload = load_json_input(args)
        workspace = absolute_path(payload["workspace"])
        branch = payload.get("branch")
        if not branch:
            raise ScriptError("INVALID_INPUT", "branch is required")

        if args.dry_run:
            dump_json_output(
                {
                    "success": True,
                    "workspace": str(workspace),
                    "prepareChecks": {
                        "cleanWorktree": False,
                        "branchReady": False,
                        "depsReady": False,
                        "runtimeReady": payload.get("nodeVersion")
                        not in (None, "unknown"),
                        "envReady": False,
                        "codegenReady": not payload.get("needsCodegen", False),
                    },
                    "warnings": [
                        "dryRun mode does not validate git cleanliness or env readiness"
                    ],
                },
                pretty=args.pretty,
            )
            return

        git_status = run_command(
            ["git", "status", "--porcelain"], cwd=workspace
        ).stdout.strip()
        current_branch = run_command(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=workspace
        ).stdout.strip()
        required_env = payload.get("requiredEnv") or []
        missing_env = [name for name in required_env if not os.getenv(name)]
        needs_codegen = bool(payload.get("needsCodegen"))
        codegen = payload.get("codegen") or {}

        dump_json_output(
            {
                "success": True,
                "workspace": str(workspace),
                "prepareChecks": {
                    "cleanWorktree": git_status == "",
                    "branchReady": current_branch == branch,
                    "depsReady": bool(payload.get("depsReady")),
                    "runtimeReady": payload.get("nodeVersion") not in (None, "unknown")
                    and bool(payload.get("packageManager")),
                    "envReady": len(missing_env) == 0,
                    "codegenReady": (not needs_codegen) or bool(codegen.get("command")),
                },
                "missingEnv": missing_env,
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
