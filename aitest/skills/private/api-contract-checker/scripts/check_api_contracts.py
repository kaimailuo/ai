#!/usr/bin/env python3

from __future__ import annotations

from pathlib import Path
from typing import Any

from _common import (
    ScriptError,
    absolute_path,
    dump_json_output,
    fail,
    iter_text_files,
    load_json_input,
    normalize_api_dependency,
    parse_args,
    safe_read,
)


def detect_dependency_hits(
    workspace: Path, dependency: str, files: list[Path]
) -> list[str]:
    method, path = dependency.split(" ", 1)
    hits: list[str] = []
    for file_path in files:
        text = safe_read(file_path)
        if path not in text:
            continue
        if (
            method in text
            or f'"{path}"' in text
            or f"'{path}'" in text
            or f"`{path}`" in text
        ):
            try:
                hits.append(str(file_path.relative_to(workspace)))
            except ValueError:
                hits.append(str(file_path))
        if len(hits) >= 5:
            break
    return hits


def detect_mock_hits(
    workspace: Path, mock_sources: list[str], files: list[Path]
) -> list[str]:
    hits: list[str] = []
    lowered_sources = [item.lower() for item in mock_sources]
    for file_path in files:
        relative_text = str(file_path.relative_to(workspace)).lower()
        text = safe_read(file_path).lower()
        path_has_mock_hint = "mock" in relative_text
        source_hit = any(source in text for source in lowered_sources)
        content_has_mock_hint = any(
            token in text for token in ["mockjson", "usemock", "enablemock", "mock/"]
        )
        if not path_has_mock_hint and not source_hit and not content_has_mock_hint:
            continue
        try:
            hits.append(str(file_path.relative_to(workspace)))
        except ValueError:
            hits.append(str(file_path))
        if len(hits) >= 8:
            break
    return hits


def main() -> None:
    args = parse_args("Check API contract readiness from workspace clues")
    try:
        payload = load_json_input(args)
        workspace = absolute_path(payload["workspace"])
        if not workspace.exists():
            raise ScriptError(
                "WORKSPACE_NOT_FOUND",
                "workspace does not exist",
                {"workspace": str(workspace)},
            )

        dependencies = [
            normalize_api_dependency(item)
            for item in payload.get("apiDependencies") or []
        ]
        mock_sources = payload.get("mockSources") or []
        files = iter_text_files(workspace)

        dependency_hits: dict[str, list[str]] = {
            dependency: detect_dependency_hits(workspace, dependency, files)
            for dependency in dependencies
        }
        mock_hits = detect_mock_hits(workspace, mock_sources, files)

        confirmed = [
            dependency for dependency in dependencies if dependency_hits.get(dependency)
        ]
        missing = [
            dependency
            for dependency in dependencies
            if not dependency_hits.get(dependency)
        ]

        if not dependencies:
            contract_status = "ready"
        elif confirmed and missing:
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

        audit_artifacts = []
        for hit_list in dependency_hits.values():
            audit_artifacts.extend(hit_list)
        audit_artifacts.extend(mock_hits)
        dedup_artifacts = list(dict.fromkeys(audit_artifacts))

        dump_json_output(
            {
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
                    "artifacts": dedup_artifacts,
                },
                "errors": [],
                "inspection": {
                    "appKey": payload.get("appKey"),
                    "workspace": str(workspace),
                    "searchedFileCount": len(files),
                    "dependencyHits": dependency_hits,
                    "mockHits": mock_hits,
                },
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
