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
    raise_for_http_error,
    request_json,
)


def main() -> None:
    args = parse_args("Create Picasso requirement")
    try:
        input_payload = load_json_input(args)
        profile = load_profile("profiles/picasso-adapter-profile.json")
        create_profile = profile["requirement"]["create"]
        payload = input_payload.get("payload") or input_payload
        base_url = input_payload.get("baseUrl") or profile["baseUrl"]
        headers = make_headers(input_payload, profile)

        response, body = request_json(
            method=create_profile["method"],
            base_url=base_url,
            path=create_profile["path"],
            headers=headers,
            json_body=payload,
            timeout=input_payload.get("timeout", 30),
        )
        if response.status_code in (401, 403):
            raise ScriptError(
                "PLATFORM_AUTH_FAILED",
                "Picasso auth failed",
                {"statusCode": response.status_code},
            )
        raise_for_http_error(response, body, "PLATFORM_REQUIREMENT_CREATE_FAILED")

        requirement_id = (
            body.get("data", {}).get("id") if isinstance(body, dict) else None
        )
        if not requirement_id:
            raise ScriptError(
                "PLATFORM_INVALID_RESPONSE",
                "Picasso requirement create response is missing requirementId",
                {"body": body},
            )

        dump_json_output(
            {
                "success": True,
                "requirementId": requirement_id,
                "requestSucceeded": True,
                "raw": body,
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
