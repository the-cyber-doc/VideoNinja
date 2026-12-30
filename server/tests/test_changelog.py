"""tools/changelog.py: a tag is released only with its change log entry; the release notes come from it."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "tools" / "changelog.py"


def change(kind: str, en: str) -> dict:
    return {"kind": kind, "en": en, "fr": f"{en} (fr)"}


RELEASED = [
    {"version": "unreleased", "changes": []},
    {
        "version": "0.2.0",
        "date": "2026-02-01",
        "changes": [change("fixed", "F"), change("added", "A1"), change("security", "S"), change("added", "A2")],
    },
    {"version": "0.1.0", "date": "2026-01-01", "changes": [change("added", "First")]},
]


def run(tmp_path: Path, releases: list, *args: str) -> subprocess.CompletedProcess:
    log = tmp_path / "changelog.json"
    log.write_text(json.dumps(releases), encoding="utf-8")
    return subprocess.run(
        [sys.executable, str(SCRIPT), *args, "--changelog", str(log), "--repo", "owner/app"],
        capture_output=True,
        text=True,
    )


def test_a_tag_with_its_entry_passes(tmp_path):
    result = run(tmp_path, RELEASED, "check", "v0.2.0")
    assert (result.returncode, result.stdout, result.stderr) == (0, "", "")
    assert run(tmp_path, RELEASED[1:], "check", "v0.1.0").returncode == 0  # no "unreleased" entry at all


@pytest.mark.parametrize(
    ("releases", "tag", "problems"),
    [
        (RELEASED, "v0.3.0", ['0.3.0: no entry (rename "unreleased" to "0.3.0" and date it)']),
        (
            [{"version": "unreleased", "changes": [change("added", "New")]}, *RELEASED[1:]],
            "v0.2.0",
            ['"unreleased" still has changes: move them into 0.2.0'],
        ),
        ([{"version": "0.3.0", "changes": []}, *RELEASED[1:]], "v0.3.0", ["0.3.0: no date", "0.3.0: no change"]),
    ],
)
def test_a_tag_without_a_finished_entry_fails(tmp_path, releases, tag, problems):
    for command in ("check", "notes"):
        result = run(tmp_path, releases, command, tag)
        assert result.returncode == 1
        assert result.stdout == ""
        assert result.stderr.splitlines() == [f"changelog: {p}" for p in problems]


def test_the_notes_in_english_by_kind_then_the_comparison(tmp_path):
    result = run(tmp_path, RELEASED, "notes", "v0.2.0")
    assert result.returncode == 0, result.stderr
    assert result.stdout == (
        "## What's new in 0.2.0\n\n"
        "### Added\n\n- A1\n- A2\n\n"
        "### Fixed\n\n- F\n\n"
        "### Security\n\n- S\n\n"
        "Every commit since 0.1.0: https://github.com/owner/app/compare/v0.1.0...v0.2.0\n"
    )


def test_the_first_release_has_nothing_to_compare_with(tmp_path):
    result = run(tmp_path, RELEASED, "notes", "v0.1.0")
    assert result.stdout == "## What's new in 0.1.0\n\n### Added\n\n- First\n"


def test_the_headings_are_the_apps_own():
    """The kinds the tool knows are the frontend's (changelog.ts), each with its message."""
    messages = json.loads((ROOT / "frontend" / "src" / "lib" / "messages.json").read_text(encoding="utf-8"))
    source = (ROOT / "frontend" / "src" / "lib" / "changelog.ts").read_text(encoding="utf-8")
    kinds = ("added", "changed", "fixed", "security")
    assert f"export const KINDS = [{', '.join(repr(k) for k in kinds)}] as const;" in source
    for kind in kinds:
        assert messages[f"changelog.kind.{kind}"]["en"]


def test_every_release_tagged_so_far_is_in_the_file():
    """The real file: every past release has a dated entry (the full check: changelog.test.ts)."""
    releases = json.loads((ROOT / "frontend" / "src" / "lib" / "changelog.json").read_text(encoding="utf-8"))
    dated = {r["version"] for r in releases if r.get("date") and r["changes"]}
    assert {f"0.0.{n}" for n in range(1, 15)} <= dated
