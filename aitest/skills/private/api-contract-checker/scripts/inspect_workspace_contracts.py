#!/usr/bin/env python3

from __future__ import annotations

from pathlib import Path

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
                relative = file_path.relative_to(workspace)
                hits.append(str(relative))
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
            relative = file_path.relative_to(workspace)
            hits.append(str(relative))
        except ValueError:
            hits.append(str(file_path))
        if len(hits) >= 8:
            break
    return hits


def main() -> None:
    args = parse_args("Inspect workspace for API contract clues")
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
        dependency_hits: dict[str, list[str]] = {}
        for dependency in dependencies:
            dependency_hits[dependency] = detect_dependency_hits(
                workspace, dependency, files
            )

        mock_hits = detect_mock_hits(workspace, mock_sources, files)
        dump_json_output(
            {
                "success": True,
                "workspace": str(workspace),
                "dependencyHits": dependency_hits,
                "mockHits": mock_hits,
                "searchedFileCount": len(files),
            },
            pretty=args.pretty,
        )
    except ScriptError as error:
        fail(error, pretty=args.pretty)


if __name__ == "__main__":
    main()
