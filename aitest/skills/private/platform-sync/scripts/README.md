# platform-sync scripts

These scripts encapsulate stable Picasso platform operations that have already been calibrated in this repository.

Execution conventions:

- Input is JSON from stdin by default.
- `--input <file>` may be used instead of stdin.
- Output is JSON on stdout.
- Script failures return exit code `1` and a JSON error envelope on stdout.

Suggested execution order:

1. `resolve_planner_user.py`
2. `resolve_app_binding.py`
3. `build_requirement_payload.py`
4. `create_requirement.py`
5. `build_iteration_payload.py`
6. `create_iteration.py`

One-shot entrypoint:

7. `sync_platform.py`
   - Runs the full sequence for `requirementDraft + iterationPlans`
   - Supports `dryRun=true` in input for safe preview
   - In `dryRun` mode, iteration payloads use `<requirementId-from-create_requirement>` as a placeholder instead of a fake numeric ID

Examples:

```bash
python3 skills/private/platform-sync/scripts/resolve_planner_user.py <<'EOF'
{"plannerName":"谢伟宇","token":"Bearer <token>"}
EOF
```

```bash
python3 skills/private/platform-sync/scripts/build_iteration_payload.py <<'EOF'
{"requirementId":4211,"requirementName":"【保定】机构端新增确认函&情况说明","appId":12,"appName":"好多学校平台端"}
EOF
```

```bash
python3 skills/private/platform-sync/scripts/sync_platform.py <<'EOF'
{
  "dryRun": true,
  "requirementDraft": {
    "title": "【保定】机构端新增确认函&情况说明",
    "docUrl": "https://alidocs.dingtalk.com/i/nodes/EpGBa2Lm8aXrdO3BUDY6erewJgN7R35y?utm_scene=team_space",
    "summary": "前端自动化编排：平台端新增对账管理，机构端新增对账单与确认函/情况说明查看。",
    "owner": "谢伟宇"
  },
  "iterationPlans": [
    {"appKey": "hd-school-manage"},
    {"appKey": "hd-mechanism"}
  ],
  "operator": "罗伟俊",
  "token": "Bearer <token>"
}
EOF
```
