"""Prints a test run's summary and gives exported screenshots readable names.

usage: python3 ci/summary.py SUMMARY.json TESTS.json SCREENSHOT_DIR
(the JSON files from `xcresulttool get test-results summary|tests`, the folder from `export attachments`)
"""
import json
import re
import sys
from pathlib import Path


def load(path):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return None


def walk(node, depth=0):
    if isinstance(node, dict):
        if node.get("nodeType") == "Test Case":
            print(f"  {node.get('result', '?'):8} {node.get('name')}  {node.get('duration', '')}")
            for child in node.get("children", []):
                if child.get("nodeType") in ("Failure Message", "Repetition"):
                    print(f"           {child.get('name')}")
            return
        for child in node.get("children", []) + node.get("testNodes", []):
            walk(child, depth + 1)
    elif isinstance(node, list):
        for child in node:
            walk(child, depth)


def main(summary_path, tests_path, shots):
    summary = load(summary_path) or {}
    keys = ("result", "totalTestCount", "passedTests", "failedTests", "skippedTests", "expectedFailures")
    print("  ".join(f"{k}={summary.get(k)}" for k in keys))
    for failure in summary.get("testFailures", []):
        print(f"FAILED {failure.get('targetName')} {failure.get('testName')}: {failure.get('failureText')}")
    walk(load(tests_path) or {})

    folder = Path(shots)
    manifest = load(folder / "manifest.json")
    if not manifest:
        print("no attachments")
        return
    renamed = 0
    for test in manifest:
        for item in test.get("attachments", []):
            exported = folder / item.get("exportedFileName", "")
            human = item.get("suggestedHumanReadableName") or exported.name
            if not exported.is_file():
                continue
            stem = re.sub(r"[^\w .-]+", "_", Path(human).stem).strip() or exported.stem
            target = folder / f"{stem}{exported.suffix}"
            n = 2
            while target.exists():
                target = folder / f"{stem}-{n}{exported.suffix}"
                n += 1
            exported.rename(target)
            renamed += 1
    print(f"{renamed} attachments in {folder}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
