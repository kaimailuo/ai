#!/usr/bin/env python3

from __future__ import annotations

import os
from pathlib import Path

from _common import (
    ScriptError,
    absolute_path,
    dump_json_output,
    fail,
    load_json_input,
    parse_args,
    run_command,
)


def ensure_clean_git_workspace(workspace: Path, branch: str) -> tuple[bool, bool]:
    status = run_command(["git", "status", "--porcelain"], cwd=workspace).stdout.strip()
    current_branch = run_command(
        ["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=workspace
    ).stdout.strip()
    return status == "", current_branch == branch


def main() -> None:
    args = parse_args("Prepare git state for repo workspace")
    try:
        payload = load_json_input(args)
        repo = payload.get("repo")
        clone_repo = payload.get("cloneRepo") or payload.get("cloneUrl") or repo
        branch = payload.get("branch")
        if not repo or not branch:
            raise ScriptError("INVALID_INPUT", "repo and branch are required")

        workspace = absolute_path(payload["workspace"])
        mirror_path = absolute_path(payload["mirrorPath"])
        strategy = payload.get("strategy", "git-worktree")

        if args.dry_run:
            dump_json_output(
                {
                    "success": True,
                    "workspace": str(workspace),
                    "mirrorPath": str(mirror_path),
                    "strategy": strategy,
                    "branch": branch,
                    "prepareChecks": {
                        "cleanWorktree": False,
                        "branchReady": False,
                        "depsReady": False,
                    },
                    "notes": [
                        "dryRun mode does not clone, fetch, or checkout git state"
                    ],
                },
                pretty=args.pretty,
            )
            return

        mirror_path.parent.mkdir(parents=True, exist_ok=True)
        if not mirror_path.exists():
            run_command(["git", "clone", clone_repo, str(mirror_path)])
        else:
            run_command(["git", "fetch", "--all", "--prune"], cwd=mirror_path)

        branch_exists = (
            run_command(
                ["git", "rev-parse", "--verify", f"origin/{branch}"],
                cwd=mirror_path,
                check=False,
            ).returncode
            == 0
        )
        if not branch_exists:
            raise ScriptError(
                "BRANCH_NOT_FOUND",
                "Target branch does not exist on origin",
                {"branch": branch, "repo": repo, "cloneRepo": clone_repo},
            )

        if workspace.exists() and any(workspace.iterdir()):
            if not (workspace / ".git").exists() and not (workspace / ".git").is_file():
                raise ScriptError(
                    "WORKSPACE_NOT_AVAILABLE",
                    "Existing workspace is not a git worktree",
                    {"workspace": str(workspace)},
                )
        else:
            workspace.parent.mkdir(parents=True, exist_ok=True)
            run_command(
                [
                    "git",
                    "worktree",
                    "add",
                    "-B",
                    branch,
                    str(workspace),
                    f"origin/{branch}",
                ],
                cwd=mirror_path,
            )

        run_command(["git", "fetch", "--all", "--prune"], cwd=workspace)
        run_command(["git", "checkout", branch], cwd=workspace)
        clean_worktree, branch_ready = ensure_clean_git_workspace(workspace, branch)
        dump_json_output(
            {
                "success": True,
                "workspace": str(workspace),
                "mirrorPath": str(mirror_path),
                "cloneRepo": clone_repo,
                "branch": branch,
                "prepareChecks": {
                    "cleanWorktree": clean_worktree,
                    "branchReady": branch_ready,
                    "depsReady": False,
                },
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
