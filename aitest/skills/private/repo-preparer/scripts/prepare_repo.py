#!/usr/bin/env python3

from __future__ import annotations

from typing import Any

from _common import (
    ScriptError,
    absolute_path,
    detect_node_version,
    detect_package_manager,
    dump_json_output,
    fail,
    install_with_fallbacks,
    load_json_input,
    load_profile,
    merge_install_command,
    parse_args,
    resolve_repository_profile,
    repo_slug,
    run_command,
)


def resolve_workspace(
    payload: dict[str, Any],
    root_profile: dict[str, Any],
    repository_profile: dict[str, Any],
) -> tuple[str, str, str]:
    workspace_profile = root_profile.get("workspace", {})
    app_key = (
        repository_profile.get("appKey")
        or payload.get("appKey")
        or repo_slug(payload["repo"])
    )
    if payload.get("workingRoot"):
        working_root = absolute_path(payload["workingRoot"])
        workspace = working_root / app_key
    else:
        working_root = absolute_path(
            workspace_profile.get("root", "/Users/kaimailuo/projects/workspace/runs")
        )
        run_id = payload.get("runId") or "adhoc-run"
        workspace = working_root / workspace_profile.get(
            "pathTemplate", "{runId}/{appKey}"
        ).format(runId=run_id, appKey=app_key)
    mirror_root = working_root / "_mirrors"
    mirror_path = mirror_root / repo_slug(payload["repo"])
    return str(workspace), str(mirror_root), str(mirror_path)


def main() -> None:
    args = parse_args("Prepare a repository workspace for frontend development")
    try:
        payload = load_json_input(args)
        root_profile = load_profile("profiles/repo-runtime-profile.json")
        repository_profile = resolve_repository_profile(payload, root_profile)
        workspace_str, mirror_root_str, mirror_path_str = resolve_workspace(
            payload, root_profile, repository_profile
        )
        workspace = absolute_path(workspace_str)
        mirror_root = absolute_path(mirror_root_str)
        mirror_path = absolute_path(mirror_path_str)
        branch = payload.get("branch")
        if not branch:
            raise ScriptError("INVALID_INPUT", "branch is required")
        clone_repo = (
            repository_profile.get("cloneUrl")
            or payload.get("cloneRepo")
            or payload["repo"]
        )

        package_manager = (
            payload.get("packageManagerHint")
            or repository_profile.get("runtime", {}).get("packageManager")
            or "npm"
        )
        node_version = (
            repository_profile.get("runtime", {}).get("nodeVersion") or "unknown"
        )
        install_command = merge_install_command(
            package_manager, repository_profile, root_profile
        )
        needs_codegen = bool(repository_profile.get("codegen", {}).get("enabled"))
        node_switch_fallbacks = root_profile.get("defaults", {}).get(
            "nodeSwitchFallbacks", []
        )

        if args.dry_run:
            dump_json_output(
                {
                    "success": True,
                    "dryRun": True,
                    "workspace": str(workspace),
                    "mirrorPath": str(mirror_path),
                    "cloneRepo": clone_repo,
                    "packageManager": package_manager,
                    "nodeVersion": node_version,
                    "needsCodegen": needs_codegen,
                    "installCommand": install_command,
                    "prepareChecksPreview": {
                        "cleanWorktree": False,
                        "branchReady": False,
                        "depsReady": False,
                        "runtimeReady": node_version != "unknown",
                        "envReady": False,
                        "codegenReady": not needs_codegen
                        or bool(repository_profile.get("codegen", {}).get("command")),
                    },
                },
                pretty=args.pretty,
            )
            return

        mirror_root.mkdir(parents=True, exist_ok=True)
        workspace.parent.mkdir(parents=True, exist_ok=True)
        if not mirror_path.exists():
            run_command(["git", "clone", clone_repo, str(mirror_path)])
        else:
            run_command(["git", "fetch", "--all", "--prune"], cwd=mirror_path)

        if (
            run_command(
                ["git", "rev-parse", "--verify", f"origin/{branch}"],
                cwd=mirror_path,
                check=False,
            ).returncode
            != 0
        ):
            raise ScriptError(
                "BRANCH_NOT_FOUND",
                "Target branch does not exist on origin",
                {"branch": branch},
            )

        if not workspace.exists() or not any(workspace.iterdir()):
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

        package_manager, warnings = detect_package_manager(
            workspace,
            payload.get("packageManagerHint"),
            repository_profile.get("runtime", {}).get("packageManager"),
        )
        node_version, node_warnings = detect_node_version(
            workspace,
            repository_profile.get("runtime", {}).get("nodeVersion"),
        )
        warnings.extend(node_warnings)
        install_command = merge_install_command(
            package_manager, repository_profile, root_profile
        )
        install_attempt_count, install_attempts = install_with_fallbacks(
            install_command,
            workspace,
            node_switch_fallbacks,
        )
        git_status = run_command(
            ["git", "status", "--porcelain"], cwd=workspace
        ).stdout.strip()
        current_branch = run_command(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=workspace
        ).stdout.strip()
        required_env = repository_profile.get("env", {}).get("required", [])
        missing_env = [
            name for name in required_env if not __import__("os").getenv(name)
        ]
        codegen = repository_profile.get("codegen", {})

        dump_json_output(
            {
                "status": "success",
                "riskLevel": "low",
                "humanConfirmationRequired": False,
                "nextAction": "api_contract_checker",
                "data": {
                    "workspace": str(workspace),
                    "packageManager": package_manager,
                    "nodeVersion": node_version,
                    "needsCodegen": bool(codegen.get("enabled")),
                    "prepareChecks": {
                        "cleanWorktree": git_status == "",
                        "branchReady": current_branch == branch,
                        "depsReady": True,
                    },
                },
                "audit": {
                    "summary": "仓库准备完成，可以进入接口契约检查",
                    "artifacts": [str(workspace), str(mirror_path)],
                    "warnings": warnings,
                    "missingEnv": missing_env,
                    "cloneRepo": clone_repo,
                    "installAttempts": install_attempts,
                    "installAttemptCount": install_attempt_count,
                },
                "errors": [],
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
