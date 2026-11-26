#!/usr/bin/env python3

from __future__ import annotations

from _common import (
    ScriptError,
    dump_json_output,
    fail,
    load_json_input,
    load_profile,
    make_headers,
    parse_args,
    read_json_path,
    request_json,
)


def main() -> None:
    args = parse_args("Resolve Picasso planner user ID")
    try:
        payload = load_json_input(args)
        profile = load_profile("profiles/picasso-adapter-profile.json")
        planner_lookup = profile["requirement"]["plannerLookup"]
        planner_name = payload.get("plannerName")
        if not planner_name:
            planner_names = payload.get("plannerNames") or []
            planner_name = planner_names[0] if planner_names else None
        if not planner_name:
            raise ScriptError("INVALID_INPUT", "plannerName is required")

        base_url = payload.get("baseUrl") or profile["baseUrl"]
        headers = make_headers(payload, profile)
        users_api = planner_lookup["usersApi"]
        query_template = dict(users_api.get("queryTemplate", {}))

        for manager_user_id in users_api.get("managerUserIds", []):
            params = dict(query_template)
            params["managerUserId"] = manager_user_id
            response, body = request_json(
                method=users_api["method"],
                base_url=base_url,
                path=users_api["path"],
                headers=headers,
                params=params,
                timeout=payload.get("timeout", 30),
            )
            if response.status_code in (401, 403):
                raise ScriptError(
                    "PLATFORM_AUTH_FAILED",
                    "Picasso auth failed",
                    {"statusCode": response.status_code},
                )
            if not response.ok:
                raise ScriptError(
                    "PLATFORM_USER_LOOKUP_FAILED",
                    "Failed to query Picasso users",
                    {
                        "statusCode": response.status_code,
                        "body": body,
                        "managerUserId": manager_user_id,
                    },
                )

            user_list = (
                read_json_path(body, users_api["responseListPath"], default=[]) or []
            )
            match_field = users_api["matchField"]
            user_id_field = users_api["responseUserIdField"]
            for item in user_list:
                if item.get(match_field) == planner_name:
                    dump_json_output(
                        {
                            "success": True,
                            "plannerName": planner_name,
                            "plannerUserId": item.get(user_id_field),
                            "matchedFromManagerUserId": manager_user_id,
                            "matchedUser": item,
                        },
                        pretty=args.pretty,
                    )
                    return

        raise ScriptError(
            "PLANNER_NOT_FOUND",
            "Planner user was not found in configured Picasso user lists",
            {
                "plannerName": planner_name,
                "managerUserIds": users_api.get("managerUserIds", []),
            },
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
