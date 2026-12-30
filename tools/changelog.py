#!/usr/bin/env python3
"""The change log (frontend/src/lib/changelog.json) for a release tag (standard library only).

    changelog.py check vX.Y.Z    the tag's entry is there, dated, with its changes, and nothing
                                 is left under "unreleased" (CI, before building anything)
    changelog.py notes vX.Y.Z    the GitHub release's notes: that entry in English, by kind
                                 (the headings are the app's own, messages.json), then the
                                 link comparing with the previous release

The frontend's unit tests check the whole file (every language, order, dates: changelog.ts).
"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHANGELOG = ROOT / "frontend" / "src" / "lib" / "changelog.json"
MESSAGES = ROOT / "frontend" / "src" / "lib" / "messages.json"
KINDS = ("added", "changed", "fixed", "security")
UNRELEASED = "unreleased"


def load(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))


def version_of(tag: str) -> str:
    return tag.removeprefix("v")


def check(releases: list[dict], tag: str) -> list[str]:
    """What stops this tag's release; [] when ready."""
    version = version_of(tag)
    problems = []
    entry = next((r for r in releases if r["version"] == version), None)
    if entry is None:
        problems.append(f'{version}: no entry (rename "{UNRELEASED}" to "{version}" and date it)')
    else:
        if not entry.get("date"):
            problems.append(f"{version}: no date")
        if not entry.get("changes"):
            problems.append(f"{version}: no change")
    if any(r["version"] == UNRELEASED and r.get("changes") for r in releases):
        problems.append(f'"{UNRELEASED}" still has changes: move them into {version}')
    return problems


def notes(releases: list[dict], messages: dict, tag: str, repo: str) -> str:
    """Markdown: the release's changes, then the comparison with the previous release."""
    version = version_of(tag)
    index = next(i for i, r in enumerate(releases) if r["version"] == version)
    lines = [f"## What's new in {version}", ""]
    for kind in KINDS:
        texts = [c["en"] for c in releases[index]["changes"] if c["kind"] == kind]
        if texts:
            lines += [f"### {messages[f'changelog.kind.{kind}']['en']}", "", *(f"- {t}" for t in texts), ""]
    previous = next((r["version"] for r in releases[index + 1 :] if r["version"] != UNRELEASED), None)
    if previous:
        lines += [f"Every commit since {previous}: https://github.com/{repo}/compare/v{previous}...{tag}", ""]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["check", "notes"])
    parser.add_argument("tag", help="the release tag, vX.Y.Z")
    parser.add_argument("--repo", default="the-cyber-doc/VideoNinja", help="owner/name, for the comparison link")
    parser.add_argument("--changelog", type=Path, default=CHANGELOG)
    parser.add_argument("--messages", type=Path, default=MESSAGES)
    args = parser.parse_args(argv)
    releases = load(args.changelog)
    problems = check(releases, args.tag)
    if problems:
        for problem in problems:
            print(f"changelog: {problem}", file=sys.stderr)
        return 1
    if args.command == "notes":
        print(notes(releases, load(args.messages), args.tag, args.repo), end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())
