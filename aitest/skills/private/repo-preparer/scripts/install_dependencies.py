#!/usr/bin/env python3

from __future__ import annotations

from _common import (
    ScriptError,
    absolute_path,
    dump_json_output,
    fail,
    install_with_fallbacks,
    load_json_input,
    parse_args,
)


def main() -> None:
    args = parse_args("Install repository dependencies")
    try:
        payload = load_json_input(args)
        workspace = absolute_path(payload["workspace"])
        install_command = payload.get("installCommand")
        if not install_command:
            raise ScriptError("INVALID_INPUT", "installCommand is required")

        if args.dry_run:
            dump_json_output(
                {
                    "success": True,
                    "workspace": str(workspace),
                    "installCommand": install_command,
                    "depsReady": False,
                    "notes": ["dryRun mode does not install dependencies"],
                },
                pretty=args.pretty,
            )
            return

        attempt_count, attempts = install_with_fallbacks(
            install_command,
            workspace,
            payload.get("nodeSwitchFallbacks") or [],
        )
        dump_json_output(
            {
                "success": True,
                "workspace": str(workspace),
                "installCommand": install_command,
                "depsReady": True,
                "attempts": attempt_count,
                "installAttempts": attempts,
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
