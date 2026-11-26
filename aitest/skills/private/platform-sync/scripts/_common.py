#!/usr/bin/env python3

from __future__ import annotations

import argparse
import json
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import requests


ROOT_DIR = Path(__file__).resolve().parents[4]


@dataclass
class ScriptError(Exception):
    code: str
    message: str
    details: dict[str, Any] | None = None


def parse_args(description: str) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--input", help="JSON input file path")
    parser.add_argument(
        "--pretty", action="store_true", help="Pretty-print JSON output"
    )
    return parser.parse_args()


def load_json_input(args: argparse.Namespace) -> dict[str, Any]:
    if args.input:
        return json.loads(Path(args.input).read_text(encoding="utf-8"))

    raw = sys.stdin.read().strip()
    if not raw:
        return {}
    return json.loads(raw)


def dump_json_output(payload: dict[str, Any], pretty: bool = False) -> None:
    kwargs = {"ensure_ascii": False, "sort_keys": False}
    if pretty:
        kwargs["indent"] = 2
    sys.stdout.write(json.dumps(payload, **kwargs))
    sys.stdout.write("\n")


def fail(error: ScriptError, pretty: bool = False) -> None:
    payload = {
        "success": False,
        "error": {
            "code": error.code,
            "message": error.message,
            "details": error.details or {},
        },
    }
    dump_json_output(payload, pretty=pretty)
    raise SystemExit(1)


def load_profile(relative_path: str) -> dict[str, Any]:
    profile_path = ROOT_DIR / relative_path
    return json.loads(profile_path.read_text(encoding="utf-8"))


def read_json_path(payload: dict[str, Any], path: str, default: Any = None) -> Any:
    current: Any = payload
    for key in path.split("."):
        if not isinstance(current, dict) or key not in current:
            return default
        current = current[key]
    return current


def normalize_token(token: str | None, prefix: str = "Bearer") -> str:
    if not token:
        raise ScriptError("MISSING_TOKEN", "Picasso token is required")

    token = token.strip()
    if token.startswith(f"{prefix} "):
        return token
    return f"{prefix} {token}"


def resolve_token(input_payload: dict[str, Any], profile: dict[str, Any]) -> str:
    auth_profile = profile.get("auth", {})
    prefix = auth_profile.get("prefix", "Bearer")
    direct_token = input_payload.get("token") or input_payload.get("authorization")
    if direct_token:
        return normalize_token(str(direct_token), prefix=prefix)

    token_env = auth_profile.get("tokenEnv")
    if token_env and os.getenv(token_env):
        return normalize_token(os.getenv(token_env), prefix=prefix)

    raise ScriptError(
        "MISSING_TOKEN",
        "Picasso token is required",
        {"tokenEnv": token_env},
    )


def request_json(
    *,
    method: str,
    base_url: str,
    path: str,
    headers: dict[str, str],
    params: dict[str, Any] | None = None,
    json_body: dict[str, Any] | None = None,
    timeout: int = 30,
) -> tuple[requests.Response, Any]:
    url = f"{base_url.rstrip('/')}{path}"
    response = requests.request(
        method=method,
        url=url,
        headers=headers,
        params=params,
        json=json_body,
        timeout=timeout,
    )
    try:
        body: Any = response.json()
    except ValueError:
        body = response.text
    return response, body


def make_headers(
    input_payload: dict[str, Any], profile: dict[str, Any]
) -> dict[str, str]:
    auth_profile = profile.get("auth", {})
    header_name = auth_profile.get("headerName", "Authorization")
    token = resolve_token(input_payload, profile)
    return {
        header_name: token,
        "Content-Type": "application/json",
    }


def extract_message(body: Any) -> str:
    if isinstance(body, dict):
        if isinstance(body.get("message"), str):
            return body["message"]
        if isinstance(body.get("error"), dict) and isinstance(
            body["error"].get("message"), str
        ):
            return body["error"]["message"]
    if isinstance(body, str):
        return body.strip()
    return "Unknown platform error"


def raise_for_http_error(response: requests.Response, body: Any, code: str) -> None:
    if response.ok:
        return
    raise ScriptError(
        code,
        extract_message(body),
        {
            "statusCode": response.status_code,
            "body": body,
        },
    )
