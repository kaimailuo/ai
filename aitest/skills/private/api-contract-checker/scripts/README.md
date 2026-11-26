# api-contract-checker scripts

These scripts turn workspace clues, explicit API dependencies, and mock hints into a structured contract-readiness result.

Execution conventions:

- Input is JSON from stdin by default.
- `--input <file>` may be used instead of stdin.
- Output is JSON on stdout.

Suggested execution order:

1. `normalize_dependencies.py`
2. `inspect_workspace_contracts.py`
3. `evaluate_contract_status.py`

One-shot entrypoint:

4. `check_api_contracts.py`
   - Runs the full sequence and returns the final skill envelope.

Example:

```bash
python3 skills/private/api-contract-checker/scripts/check_api_contracts.py --pretty <<'EOF'
{
  "appKey": "hd-mechanism",
  "workspace": "/Users/kaimailuo/projects/workspace/runs/run_4211/hd-mechanism",
  "apiDependencies": [
    "GET /activity/detail",
    "GET /activity/user-status"
  ],
  "mockSources": [
    "https://mock.example.com/projects/activity"
  ]
}
EOF
```
