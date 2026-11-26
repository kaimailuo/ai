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
    args = parse_args("Evaluate API contract readiness")
    try:
        payload = load_json_input(args)
        dependencies = [
            normalize_api_dependency(item)
            for item in payload.get("apiDependencies") or []
        ]
        dependency_hits = payload.get("dependencyHits") or {}
        mock_sources = payload.get("mockSources") or []
        mock_hits = payload.get("mockHits") or []

        confirmed: list[str] = []
        missing: list[str] = []
        for dependency in dependencies:
            if dependency_hits.get(dependency):
                confirmed.append(dependency)
            else:
                missing.append(dependency)

        if not dependencies:
            contract_status = "ready"
        elif missing and confirmed:
            contract_status = "partial"
        elif missing:
            contract_status = "missing"
        else:
            contract_status = "ready"

        if contract_status == "ready":
            status = "success"
            risk_level = "low"
            human_confirmation_required = False
            fallback_plan = None
            summary = "接口依赖已确认，可以继续前端实现"
        else:
            status = "needs_confirmation"
            risk_level = "medium" if confirmed else "high"
            human_confirmation_required = True
            if mock_sources or mock_hits:
                fallback_plan = "先用 mock 和空态兼容逻辑继续开发"
            else:
                fallback_plan = "等待后端补齐接口契约，或确认是否允许使用 fallback 方案"
            summary = f"发现 {len(missing)} 个接口依赖未完全确认"

        dump_json_output(
            {
                "success": True,
                "result": {
                    "status": status,
                    "riskLevel": risk_level,
                    "humanConfirmationRequired": human_confirmation_required,
                    "nextAction": "frontend_implementer",
                    "data": {
                        "contractStatus": contract_status,
                        "confirmedApis": confirmed,
                        "missingApis": missing,
                        "fallbackPlan": fallback_plan,
                    },
                    "audit": {
                        "summary": summary,
                        "artifacts": mock_sources + mock_hits,
                    },
                    "errors": [],
                },
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
