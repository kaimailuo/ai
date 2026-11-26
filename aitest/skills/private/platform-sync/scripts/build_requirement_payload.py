#!/usr/bin/env python3

from __future__ import annotations

import time

from _common import (
    ScriptError,
    dump_json_output,
    fail,
    load_json_input,
    load_profile,
    parse_args,
)


def main() -> None:
    args = parse_args("Build Picasso requirement payload")
    try:
        input_payload = load_json_input(args)
        profile = load_profile("profiles/picasso-adapter-profile.json")
        create_profile = profile["requirement"]["create"]
        defaults = create_profile.get("defaults", {})
        now_unix = input_payload.get("nowUnix") or int(time.time())

        source_values = {
            "title": input_payload.get("title") or input_payload.get("requirementName"),
            "plannerUserId": input_payload.get("plannerUserId"),
            "status": input_payload.get("status", defaults.get("status")),
            "docUrl": input_payload.get("docUrl"),
            "priority": input_payload.get("priority", defaults.get("priority")),
            "summary": input_payload.get("summary"),
            "remark": input_payload.get("remark"),
            "createdAtUnix": input_payload.get("createTime", now_unix),
            "updatedAtUnix": input_payload.get("updateTime", now_unix),
            "qaTime": input_payload.get("qaTime"),
            "onlineTime": input_payload.get("onlineTime"),
            "uiDocUrl": input_payload.get("uiDocUrl"),
            "apiDocUrl": input_payload.get("apiDocUrl"),
        }

        missing_fields = [
            field
            for field in create_profile.get("requiredFields", [])
            if source_values.get(field) is None
        ]
        if missing_fields:
            raise ScriptError(
                "INVALID_INPUT",
                "Missing required fields for requirement payload",
                {"missingFields": missing_fields},
            )

        payload = {}
        for source_key, target_key in create_profile.get("requestMap", {}).items():
            value = source_values.get(source_key)
            if value is not None:
                payload[target_key] = value

        dump_json_output({"success": True, "payload": payload}, pretty=args.pretty)
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
