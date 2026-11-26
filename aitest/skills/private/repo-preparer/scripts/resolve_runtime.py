#!/usr/bin/env python3

from __future__ import annotations

from pathlib import Path

from _common import (
    ScriptError,
    absolute_path,
    detect_node_version,
    detect_package_manager,
    dump_json_output,
    fail,
    load_json_input,
    load_profile,
    merge_install_command,
    parse_args,
    resolve_repository_profile,
)


def main() -> None:
    args = parse_args("Resolve Node, package manager, and codegen requirements")
    try:
        payload = load_json_input(args)
        root_profile = load_profile("profiles/repo-runtime-profile.json")
        repository_profile = resolve_repository_profile(payload, root_profile)
        workspace = absolute_path(payload["workspace"])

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
        codegen = repository_profile.get("codegen", {})
        dump_json_output(
            {
                "success": True,
                "workspace": str(workspace),
                "packageManager": package_manager,
                "nodeVersion": node_version,
                "installCommand": install_command,
                "needsCodegen": bool(codegen.get("enabled")),
                "codegen": codegen,
                "env": repository_profile.get("env", {}),
                "warnings": warnings,
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
