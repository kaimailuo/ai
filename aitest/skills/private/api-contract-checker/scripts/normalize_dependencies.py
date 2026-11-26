#!/usr/bin/env python3

from __future__ import annotations

from _common import (
    ScriptError,
    dump_json_output,
    fail,
    load_json_input,
    normalize_api_dependency,
    parse_args,
)


def main() -> None:
    args = parse_args("Normalize API dependency strings")
    try:
        payload = load_json_input(args)
        dependencies = payload.get("apiDependencies") or []
        normalized: list[str] = []
        seen: set[str] = set()
        for item in dependencies:
            if not isinstance(item, str) or not item.strip():
                raise ScriptError(
                    "INVALID_INPUT", "apiDependencies must be non-empty strings"
                )
            value = normalize_api_dependency(item)
            if value not in seen:
                normalized.append(value)
                seen.add(value)
        dump_json_output(
            {"success": True, "apiDependencies": normalized}, pretty=args.pretty
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
