"""Follow the iOS workflows on GitHub's macOS runners from a machine that has no Xcode.

usage: python3 tools/ci.py wait [SHA] [--timeout SECONDS]   wait for the run of a commit (default: HEAD), then report
       python3 tools/ci.py log RUN_ID [--grep REGEX] [--tail N]   print a run's job logs (or the matching lines)
       python3 tools/ci.py artifacts RUN_ID OUT_DIR                download and unpack the run's artifacts
       python3 tools/ci.py runs                                    list the latest runs
       add --workflow NAME to any of them to follow another workflow (default yashogan-ios)

The workflows are .github/workflows/yashogan-ios.yml (the native app) and yashogan-safari.yml (the published site
in the simulator's Safari), at the root of the repository; NAME is the workflow's `name:`. Everything goes through
`gh api` (REST); nothing here changes the repository. `wait` exits 0 when the run succeeded, 1 when it failed or was
cancelled, 2 when it is still running after the timeout (call it again) and 3 when no run exists for the commit.
"""

from __future__ import annotations

import io
import json
import re
import subprocess
import sys
import time
import zipfile
from pathlib import Path

REPO = "janakkvyas/docling"
WORKFLOW = "yashogan-ios"
ANSI = re.compile(r"\x1b\[[0-9;]*m")
STAMP = re.compile(r"^﻿?\d{4}-\d\d-\d\dT[\d:.]+Z ")


def api(path: str, raw: bool = False) -> bytes | dict:
    result = subprocess.run(["gh", "api", path], capture_output=True, check=False)
    if result.returncode != 0:
        raise SystemExit(f"gh api {path} failed: {result.stderr.decode('utf-8', 'replace').strip()[:400]}")
    return result.stdout if raw else json.loads(result.stdout)


def runs(sha: str | None = None, workflow: str = WORKFLOW) -> list[dict]:
    query = f"repos/{REPO}/actions/runs?per_page=30" + (f"&head_sha={sha}" if sha else "")
    return [run for run in api(query)["workflow_runs"] if run["name"] == workflow]


def full_sha(name: str = "HEAD") -> str:
    """The full commit id of a name or short id (the API matches head_sha only on the full id)."""
    return subprocess.run(["git", "rev-parse", name], capture_output=True, text=True, check=True).stdout.strip()


def job_log(job_id: int) -> list[str]:
    text = api(f"repos/{REPO}/actions/jobs/{job_id}/logs", raw=True).decode("utf-8", "replace")
    return [ANSI.sub("", STAMP.sub("", line)) for line in text.splitlines()]


def report(run: dict) -> None:
    print(f"run {run['id']}  {run['head_sha'][:7]}  {run['status']}  {run['conclusion']}  {run['html_url']}")
    for job in api(f"repos/{REPO}/actions/runs/{run['id']}/jobs")["jobs"]:
        print(f"  job {job['name']}: {job['conclusion']}")
        for step in job["steps"]:
            print(f"    {step['conclusion'] or step['status']:10} {step['name']}")
        if job["conclusion"] not in ("success", "skipped", None):
            lines = job_log(job["id"])
            errors = [line for line in lines if re.search(r"error:|\*\* .* FAILED \*\*|##\[error\]|failed -|Assertion", line)]
            print(f"  --- {len(errors)} error lines of job {job['name']} (first 60) ---")
            print("\n".join(errors[:60]))
            print("  --- last 60 lines ---")
            print("\n".join(lines[-60:]))


def wait(sha: str, timeout: int, workflow: str = WORKFLOW) -> int:
    deadline = time.monotonic() + timeout
    seen = False
    while True:
        found = runs(sha, workflow)
        if found:
            seen = True
            run = found[0]
            if run["status"] == "completed":
                report(run)
                return 0 if run["conclusion"] == "success" else 1
        if time.monotonic() > deadline:
            if not seen:
                print(f"no {workflow} run for {sha[:7]}: was the commit pushed, and did it touch a path the workflow watches?")
                return 3
            print(f"run {found[0]['id']} still {found[0]['status']} after {timeout} s; call wait again")
            return 2
        time.sleep(15)


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 64
    command, args = argv[1], argv[2:]
    options: dict[str, str] = {}
    for name in ("--timeout", "--grep", "--tail", "--workflow"):
        if name in args:
            at = args.index(name)
            options[name] = args[at + 1]
            del args[at:at + 2]
    workflow = options.get("--workflow", WORKFLOW)
    if command == "runs":
        for run in runs(workflow=workflow):
            print(f"{run['id']}  {run['head_sha'][:7]}  {run['status']:11}  {run['conclusion']}  {run['created_at']}")
        return 0
    if command == "wait":
        return wait(full_sha(args[0] if args else "HEAD"), int(options.get("--timeout", "540")), workflow)
    if command == "log":
        for job in api(f"repos/{REPO}/actions/runs/{args[0]}/jobs")["jobs"]:
            lines = job_log(job["id"])
            if "--grep" in options:
                lines = [line for line in lines if re.search(options["--grep"], line)]
            if "--tail" in options:
                lines = lines[-int(options["--tail"]):]
            print(f"=== job {job['name']} ({job['conclusion']}) ===")
            print("\n".join(lines))
        return 0
    if command == "artifacts":
        out = Path(args[1])
        out.mkdir(parents=True, exist_ok=True)
        for artifact in api(f"repos/{REPO}/actions/runs/{args[0]}/artifacts")["artifacts"]:
            data = api(f"repos/{REPO}/actions/artifacts/{artifact['id']}/zip", raw=True)
            target = out / artifact["name"]
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                archive.extractall(target)
            print(f"{artifact['name']}: {len(archive.namelist())} files -> {target}")
        return 0
    print(__doc__)
    return 64


if __name__ == "__main__":
    sys.exit(main(sys.argv))
