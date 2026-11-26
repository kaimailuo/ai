# repo-preparer scripts

These scripts encapsulate the stable workspace preparation stages for frontend repositories.

Important:

- `repo` in the runtime profile is the human-facing repository access URL.
- `cloneUrl` is the actual git clone address used by `git clone` and `git fetch`.
- Repo preparation scripts prefer `cloneUrl`; if it is absent, they fall back to `repo`.

Execution conventions:

- Input is JSON from stdin by default.
- `--input <file>` may be used instead of stdin.
- Output is JSON on stdout.
- `--dry-run` previews filesystem and git actions without mutating local state.

Suggested stage order:

1. `resolve_profile.py`
2. `prepare_workspace.py`
3. `prepare_git_state.py`
4. `resolve_runtime.py`
5. `install_dependencies.py`
6. `run_preflight_checks.py`

One-shot entrypoint:

7. `prepare_repo.py`
   - Runs the full preparation flow
   - Supports `--dry-run` for a safe preview

Example:

```bash
python3 skills/private/repo-preparer/scripts/prepare_repo.py --dry-run --pretty <<'EOF'
{
  "repo": "http://192.168.101.206/fe/hd-mechanism",
  "appKey": "hd-mechanism",
  "branch": "p-hd-mechanism-2026-03-21",
  "baseBranch": "master",
  "workingRoot": "/tmp/frontend-runs",
  "packageManagerHint": "pnpm",
  "runId": "run_demo_001"
}
EOF
```
