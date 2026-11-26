#!/usr/bin/env python3

from __future__ import annotations

from _common import (
    ScriptError,
    dump_json_output,
    fail,
    load_json_input,
    load_profile,
    parse_args,
    resolve_repository_profile,
)


def main() -> None:
    args = parse_args("Resolve repo-preparer runtime profile")
    try:
        payload = load_json_input(args)
        profile = load_profile("profiles/repo-runtime-profile.json")
        repository_profile = resolve_repository_profile(payload, profile)
        dump_json_output(
            {
                "success": True,
                "workspace": profile.get("workspace", {}),
                "defaults": profile.get("defaults", {}),
                "repository": repository_profile,
                "cloneUrl": repository_profile.get("cloneUrl")
                or repository_profile.get("repo"),
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
