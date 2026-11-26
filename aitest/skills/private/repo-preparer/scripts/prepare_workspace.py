#!/usr/bin/env python3

from __future__ import annotations

from pathlib import Path

from _common import (
    ScriptError,
    absolute_path,
    dump_json_output,
    fail,
    load_json_input,
    load_profile,
    parse_args,
    repo_slug,
    resolve_repository_profile,
)


def main() -> None:
    args = parse_args("Prepare isolated workspace path")
    try:
        payload = load_json_input(args)
        profile = load_profile("profiles/repo-runtime-profile.json")
        repository_profile = resolve_repository_profile(payload, profile)
        workspace_profile = profile.get("workspace", {})
        app_key = (
            repository_profile.get("appKey")
            or payload.get("appKey")
            or repo_slug(payload["repo"])
        )
        run_id = payload.get("runId") or "adhoc-run"

        if payload.get("workingRoot"):
            working_root = absolute_path(payload["workingRoot"])
            workspace = working_root / app_key
        else:
            working_root = absolute_path(
                workspace_profile.get(
                    "root", "/Users/kaimailuo/projects/workspace/runs"
                )
            )
            path_template = workspace_profile.get("pathTemplate", "{runId}/{appKey}")
            workspace = working_root / Path(
                path_template.format(runId=run_id, appKey=app_key)
            )

        mirror_root = working_root / "_mirrors"
        mirror_path = mirror_root / repo_slug(payload["repo"])

        if not args.dry_run:
            workspace.parent.mkdir(parents=True, exist_ok=True)
            mirror_root.mkdir(parents=True, exist_ok=True)

        dump_json_output(
            {
                "success": True,
                "workspace": str(workspace),
                "workingRoot": str(working_root),
                "mirrorRoot": str(mirror_root),
                "mirrorPath": str(mirror_path),
                "strategy": workspace_profile.get("strategy", "git-worktree"),
                "appKey": app_key,
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
