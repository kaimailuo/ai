#!/usr/bin/env python3

from __future__ import annotations

import argparse
import json
import time
from typing import Any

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


def resolve_planner_name(payload: dict[str, Any]) -> str:
    planner_name = payload.get("plannerName")
    if planner_name:
        return planner_name

    planner_names = payload.get("plannerNames") or []
    if planner_names:
        return planner_names[0]

    requirement_draft = payload.get("requirementDraft") or {}
    owner = requirement_draft.get("owner")
    if owner:
        return owner

    raise ScriptError(
        "INVALID_INPUT",
        "plannerName is required; fallback requirementDraft.owner is empty",
    )


def resolve_planner_user_id(
    planner_name: str,
    payload: dict[str, Any],
    picasso_profile: dict[str, Any],
) -> tuple[int, int]:
    lookup = picasso_profile["requirement"]["plannerLookup"]
    users_api = lookup["usersApi"]
    base_url = payload.get("baseUrl") or picasso_profile["baseUrl"]
    headers = make_headers(payload, picasso_profile)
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
                "Picasso auth failed during planner lookup",
                {"statusCode": response.status_code},
            )
        if not response.ok:
            raise ScriptError(
                "PLATFORM_USER_LOOKUP_FAILED",
                "Failed to query planner user from Picasso",
                {"statusCode": response.status_code, "body": body},
            )

        user_list = (
            read_json_path(body, users_api["responseListPath"], default=[]) or []
        )
        for item in user_list:
            if item.get(users_api["matchField"]) == planner_name:
                user_id = item.get(users_api["responseUserIdField"])
                if not isinstance(user_id, int):
                    raise ScriptError(
                        "PLATFORM_INVALID_RESPONSE",
                        "Planner user lookup returned invalid userId",
                        {"plannerName": planner_name, "matchedUser": item},
                    )
                return user_id, manager_user_id

    raise ScriptError(
        "PLANNER_NOT_FOUND",
        "Planner user was not found in configured Picasso user lists",
        {"plannerName": planner_name},
    )


def resolve_repository_record(
    iteration_plan: dict[str, Any], repo_profile: dict[str, Any]
) -> dict[str, Any]:
    app_key = iteration_plan.get("appKey")
    terminal_name = iteration_plan.get("terminalName")

    if not app_key and terminal_name:
        for binding in repo_profile.get("applicationBindings", []):
            if terminal_name in binding.get("aliases", []):
                app_key = binding.get("appKey")
                break

    if not app_key:
        raise ScriptError(
            "APP_BINDING_NOT_FOUND",
            "Could not resolve appKey from iteration plan",
            {"iterationPlan": iteration_plan},
        )

    for repository in repo_profile.get("repositories", []):
        if repository.get("appKey") == app_key:
            result = dict(repository)
            result["appKey"] = app_key
            return result

    raise ScriptError(
        "APP_REPOSITORY_NOT_FOUND",
        "No repository registration exists for resolved appKey",
        {"appKey": app_key},
    )


def build_requirement_payload(
    requirement_draft: dict[str, Any],
    planner_user_id: int,
    operator: str | None,
    picasso_profile: dict[str, Any],
    now_unix: int,
) -> dict[str, Any]:
    create_profile = picasso_profile["requirement"]["create"]
    defaults = create_profile.get("defaults", {})
    source_values = {
        "title": requirement_draft.get("title"),
        "plannerUserId": planner_user_id,
        "status": requirement_draft.get("status", defaults.get("status")),
        "docUrl": requirement_draft.get("docUrl"),
        "priority": requirement_draft.get("priority", defaults.get("priority")),
        "summary": requirement_draft.get("summary"),
        "remark": requirement_draft.get("remark")
        or f"triggeredBy={operator or 'unknown'}; source=platform-sync",
        "createdAtUnix": requirement_draft.get("createTime", now_unix),
        "updatedAtUnix": requirement_draft.get("updateTime", now_unix),
        "qaTime": requirement_draft.get("qaTime"),
        "onlineTime": requirement_draft.get("onlineTime"),
        "uiDocUrl": requirement_draft.get("uiDocUrl"),
        "apiDocUrl": requirement_draft.get("apiDocUrl"),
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
    return payload


def create_requirement(
    requirement_payload: dict[str, Any],
    payload: dict[str, Any],
    picasso_profile: dict[str, Any],
) -> tuple[int, Any]:
    create_profile = picasso_profile["requirement"]["create"]
    base_url = payload.get("baseUrl") or picasso_profile["baseUrl"]
    headers = make_headers(payload, picasso_profile)
    response, body = request_json(
        method=create_profile["method"],
        base_url=base_url,
        path=create_profile["path"],
        headers=headers,
        json_body=requirement_payload,
        timeout=payload.get("timeout", 30),
    )
    if response.status_code in (401, 403):
        raise ScriptError(
            "PLATFORM_AUTH_FAILED",
            "Picasso auth failed during requirement create",
            {"statusCode": response.status_code},
        )
    if not response.ok:
        raise ScriptError(
            "PLATFORM_REQUIREMENT_CREATE_FAILED",
            "Failed to create requirement in Picasso",
            {"statusCode": response.status_code, "body": body},
        )
    requirement_id = read_json_path(body, "data.id")
    if not isinstance(requirement_id, int):
        raise ScriptError(
            "PLATFORM_INVALID_RESPONSE",
            "Requirement create response missing data.id",
            {"body": body},
        )
    return requirement_id, body


def build_iteration_payload(
    requirement_name: str,
    requirement_id: int,
    repository: dict[str, Any],
    picasso_profile: dict[str, Any],
) -> tuple[str, dict[str, Any]]:
    create_profile = picasso_profile["iteration"]["create"]
    title = f"{requirement_name}-{repository['appName']}"
    payload = {
        create_profile["requestMap"]["title"]: title,
        create_profile["requestMap"]["requirementIds"]: [requirement_id],
        create_profile["requestMap"]["appId"]: repository["appId"],
        create_profile["requestMap"]["status"]: create_profile.get("defaults", {}).get(
            "status", 0
        ),
    }
    return title, payload


def create_iteration(
    iteration_payload: dict[str, Any],
    payload: dict[str, Any],
    picasso_profile: dict[str, Any],
) -> tuple[int, str | None, Any]:
    create_profile = picasso_profile["iteration"]["create"]
    base_url = payload.get("baseUrl") or picasso_profile["baseUrl"]
    headers = make_headers(payload, picasso_profile)
    response, body = request_json(
        method=create_profile["method"],
        base_url=base_url,
        path=create_profile["path"],
        headers=headers,
        json_body=iteration_payload,
        timeout=payload.get("timeout", 30),
    )
    if response.status_code in (401, 403):
        raise ScriptError(
            "PLATFORM_AUTH_FAILED",
            "Picasso auth failed during iteration create",
            {"statusCode": response.status_code},
        )
    if not response.ok:
        raise ScriptError(
            "PLATFORM_ITERATION_CREATE_FAILED",
            "Failed to create iteration in Picasso",
            {"statusCode": response.status_code, "body": body},
        )
    iteration_id = read_json_path(body, "data.id")
    if not isinstance(iteration_id, int):
        raise ScriptError(
            "PLATFORM_INVALID_RESPONSE",
            "Iteration create response missing data.id",
            {"body": body},
        )
    branch = read_json_path(body, "data.branch")
    return iteration_id, branch, body


def run(payload: dict[str, Any]) -> dict[str, Any]:
    picasso_profile = load_profile("profiles/picasso-adapter-profile.json")
    repo_profile = load_profile("profiles/repo-runtime-profile.json")
    requirement_draft = payload.get("requirementDraft") or {}
    iteration_plans = payload.get("iterationPlans") or []
    if not requirement_draft:
        raise ScriptError("INVALID_INPUT", "requirementDraft is required")
    if not iteration_plans:
        raise ScriptError("INVALID_INPUT", "iterationPlans is required")

    planner_name = resolve_planner_name(payload)
    planner_user_id, matched_manager_user_id = resolve_planner_user_id(
        planner_name, payload, picasso_profile
    )

    resolved_repositories = [
        resolve_repository_record(iteration_plan, repo_profile)
        for iteration_plan in iteration_plans
    ]
    now_unix = int(time.time())
    requirement_payload = build_requirement_payload(
        requirement_draft,
        planner_user_id,
        payload.get("operator"),
        picasso_profile,
        now_unix,
    )

    if payload.get("dryRun"):
        preview_iterations = []
        requirement_id_placeholder = "<requirementId-from-create_requirement>"
        for repository in resolved_repositories:
            title, iteration_payload = build_iteration_payload(
                requirement_draft["title"], 0, repository, picasso_profile
            )
            iteration_payload["requirementIds"] = [requirement_id_placeholder]
            preview_iterations.append(
                {
                    "title": title,
                    "payload": iteration_payload,
                    "appKey": repository["appKey"],
                    "repo": repository["repo"],
                    "baseBranch": repository["baseBranch"],
                    "notes": [
                        "requirementIds will be replaced with the real requirementId after create_requirement succeeds"
                    ],
                }
            )
        return {
            "success": True,
            "dryRun": True,
            "plannerName": planner_name,
            "plannerUserId": planner_user_id,
            "matchedFromManagerUserId": matched_manager_user_id,
            "requirementPayload": requirement_payload,
            "requirementIdPlaceholder": requirement_id_placeholder,
            "iterationPayloads": preview_iterations,
        }

    requirement_id, requirement_raw = create_requirement(
        requirement_payload, payload, picasso_profile
    )
    iteration_results = []
    audit_artifacts = [f"requirement:{requirement_id}"]
    raw_iterations = []
    for repository in resolved_repositories:
        _, iteration_payload = build_iteration_payload(
            requirement_draft["title"], requirement_id, repository, picasso_profile
        )
        iteration_id, branch, raw_body = create_iteration(
            iteration_payload, payload, picasso_profile
        )
        iteration_results.append(
            {
                "iterationId": iteration_id,
                "appKey": repository["appKey"],
                "repo": repository["repo"],
                "branch": branch,
                "baseBranch": repository["baseBranch"],
            }
        )
        raw_iterations.append(raw_body)
        audit_artifacts.append(f"iteration:{iteration_id}")

    return {
        "success": True,
        "status": "success",
        "riskLevel": "low",
        "humanConfirmationRequired": False,
        "nextAction": "repo_preparer",
        "data": {
            "requirementId": requirement_id,
            "iterations": iteration_results,
        },
        "audit": {
            "summary": f"平台已创建 1 个需求和 {len(iteration_results)} 个前端迭代",
            "artifacts": audit_artifacts,
            "planner": {
                "name": planner_name,
                "userId": planner_user_id,
                "matchedFromManagerUserId": matched_manager_user_id,
            },
        },
        "errors": [],
        "raw": {
            "requirement": requirement_raw,
            "iterations": raw_iterations,
        },
    }


def main() -> None:
    args = parse_args("Run the full Picasso platform-sync flow")
    try:
        payload = load_json_input(args)
        result = run(payload)
        dump_json_output(result, pretty=args.pretty)
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
