#!/usr/bin/env python3

from __future__ import annotations

from _common import (
    ScriptError,
    dump_json_output,
    fail,
    load_json_input,
    load_profile,
    parse_args,
)


def main() -> None:
    args = parse_args("Resolve app binding from repo runtime profile")
    try:
        payload = load_json_input(args)
        profile = load_profile("profiles/repo-runtime-profile.json")
        terminal_name = payload.get("terminalName")
        app_key = payload.get("appKey")

        if not terminal_name and not app_key:
            raise ScriptError("INVALID_INPUT", "terminalName or appKey is required")

        if not app_key:
            for binding in profile.get("applicationBindings", []):
                aliases = binding.get("aliases", [])
                if terminal_name in aliases:
                    app_key = binding.get("appKey")
                    break

        if not app_key:
            raise ScriptError(
                "APP_BINDING_NOT_FOUND",
                "No app binding matched the provided terminal name",
                {"terminalName": terminal_name},
            )

        for repository in profile.get("repositories", []):
            if repository.get("appKey") == app_key:
                dump_json_output(
                    {
                        "success": True,
                        "terminalName": terminal_name,
                        "appKey": repository.get("appKey"),
                        "appId": repository.get("appId"),
                        "appName": repository.get("appName"),
                        "repo": repository.get("repo"),
                        "baseBranch": repository.get(
                            "baseBranch", profile.get("defaults", {}).get("baseBranch")
                        ),
                    },
                    pretty=args.pretty,
                )
                return

        raise ScriptError(
            "APP_REPOSITORY_NOT_FOUND",
            "App binding matched an appKey but no repository registration exists",
            {"appKey": app_key},
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
