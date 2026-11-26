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
    args = parse_args("Build Picasso iteration payload")
    try:
        input_payload = load_json_input(args)
        profile = load_profile("profiles/picasso-adapter-profile.json")
        iteration_profile = profile["iteration"]
        create_profile = iteration_profile["create"]

        requirement_id = input_payload.get("requirementId")
        requirement_name = input_payload.get("requirementName")
        application_name = input_payload.get("appName") or input_payload.get(
            "applicationName"
        )
        app_id = input_payload.get("appId")
        status = input_payload.get(
            "status", create_profile.get("defaults", {}).get("status", 0)
        )

        if (
            not requirement_id
            or not requirement_name
            or not application_name
            or app_id is None
        ):
            raise ScriptError(
                "INVALID_INPUT",
                "requirementId, requirementName, applicationName/appName, and appId are required",
                {
                    "requirementId": requirement_id,
                    "requirementName": requirement_name,
                    "applicationName": application_name,
                    "appId": app_id,
                },
            )

        title = f"{requirement_name}-{application_name}"
        payload = {
            create_profile["requestMap"]["title"]: title,
            create_profile["requestMap"]["requirementIds"]: [requirement_id],
            create_profile["requestMap"]["appId"]: app_id,
            create_profile["requestMap"]["status"]: status,
        }

        dump_json_output(
            {
                "success": True,
                "title": title,
                "payload": payload,
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
