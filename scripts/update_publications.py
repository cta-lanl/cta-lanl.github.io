#!/usr/bin/env python3
"""Update the current CTA publications feed only.

This committed script intentionally has no historical mode. It reads the
current staff roster plus the newest postdoc and student listings, searches
ADS for the rolling previous 12 months, and writes only:

    data/publications/recent.yml

Historical publication files are static website data and must be generated or
edited through a separate offline process that is not committed here.

This script never reads or writes individual profile paper files and never
changes roster entries or selected publications.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import yaml


ADS_API_URL = "https://api.adsabs.harvard.edu/v1/search/query"
ROOT = Path("data")
ROSTER_FILES = {
    "staff": ROOT / "staff" / "staff_roster.yml",
    "postdoc": ROOT / "postdocs" / "postdoc_roster.yml",
    "student": ROOT / "students" / "student_roster.yml",
}
OUTPUT_PATH = ROOT / "publications" / "recent.yml"
FIELDS = "bibcode,title,author,year,pub,pubdate,doi"
DEFAULT_ROWS = 200
AFFILIATION = (
    '(aff:"Los Alamos National Laboratory" OR '
    'aff:"Los Alamos National Lab" OR aff:"Los Alamos")'
)


def load_yaml(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    with path.open(encoding="utf-8") as f:
        return yaml.safe_load(f) or default


def extract_q(url: str | None) -> str | None:
    if not url:
        return None
    match = re.search(r"(?:^|[?&#/])q=([^&]+)", url)
    return urllib.parse.unquote_plus(match.group(1)) if match else None


def fallback_query(entry: dict[str, Any]) -> str:
    name = (entry.get("display_name") or entry.get("slug") or "").strip()
    parts = name.split()
    if len(parts) < 2:
        return f'author:"{name}"'
    return f'author:"{parts[-1]}, {" ".join(parts[:-1])}"'


def member_query(entry: dict[str, Any]) -> str:
    return extract_q(entry.get("ads")) or fallback_query(entry)


def fetch(query: str, token: str, rows: int) -> list[dict[str, Any]]:
    params = urllib.parse.urlencode({
        "q": query,
        "fl": FIELDS,
        "sort": "date desc",
        "rows": str(rows),
    })
    request = urllib.request.Request(
        f"{ADS_API_URL}?{params}",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        data = json.load(response)
    return data.get("response", {}).get("docs", [])


def normalize(doc: dict[str, Any]) -> dict[str, Any]:
    bibcode = doc.get("bibcode") or ""
    titles = doc.get("title") or []
    authors = doc.get("author") or []
    return {
        "bibcode": bibcode,
        "title": titles[0] if titles else "",
        "authors": authors[:6],
        "author_count": len(authors),
        "year": doc.get("year"),
        "pubdate": doc.get("pubdate"),
        "journal": doc.get("pub") or "",
        "url": f"https://ui.adsabs.harvard.edu/abs/{bibcode}/abstract" if bibcode else None,
    }


def listing_years(section: str) -> list[int]:
    directory = ROOT / ("postdocs" if section == "postdoc" else "students")
    filename = "postdoc_years.yml" if section == "postdoc" else "student_years.yml"
    data = load_yaml(directory / filename, {})
    return [int(year) for year in (data.get("years") or []) if str(year).isdigit()]


def newest_listing_members(section: str) -> dict[str, dict[str, Any]]:
    years = listing_years(section)
    if not years:
        return {}
    directory = ROOT / ("postdocs" if section == "postdoc" else "students")
    prefix = "postdocs" if section == "postdoc" else "students"
    listing = load_yaml(directory / f"{prefix}_{max(years)}.yml", [])
    roster = {
        entry.get("slug"): entry
        for entry in load_yaml(ROSTER_FILES[section], [])
        if isinstance(entry, dict) and entry.get("slug")
    }
    return {
        row["slug"]: roster[row["slug"]]
        for row in listing
        if isinstance(row, dict) and row.get("slug") in roster
    }


def current_active_roster() -> list[dict[str, Any]]:
    members: dict[str, dict[str, Any]] = {}
    for entry in load_yaml(ROSTER_FILES["staff"], []):
        if not isinstance(entry, dict) or not entry.get("slug"):
            continue
        status = str(entry.get("status") or "").lower()
        if status in {"retired", "inactive", "former"}:
            continue
        members[entry["slug"]] = entry
    for section in ("postdoc", "student"):
        members.update(newest_listing_members(section))
    return list(members.values())


def merge(index: dict[str, dict[str, Any]], doc: dict[str, Any],
          entry: dict[str, Any]) -> None:
    paper = normalize(doc)
    bibcode = paper.get("bibcode")
    if not bibcode:
        return
    current = index.setdefault(bibcode, paper)
    for key, value in paper.items():
        if value not in (None, "", []) and current.get(key) in (None, "", []):
            current[key] = value
    current.setdefault("member_names", [])
    name = entry.get("display_name") or entry.get("slug")
    if name not in current["member_names"]:
        current["member_names"].append(name)


def sort_papers(index: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    papers = list(index.values())
    for paper in papers:
        paper["member_names"] = sorted(set(paper.get("member_names") or []), key=str.casefold)
    return sorted(
        papers,
        key=lambda paper: (
            str(paper.get("pubdate") or ""),
            str(paper.get("title") or "").lower(),
        ),
        reverse=True,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rows", type=int, default=DEFAULT_ROWS)
    parser.add_argument("--token", default=os.environ.get("ADS_API_TOKEN"))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if args.rows < 1:
        parser.error("--rows must be positive")
    if not args.token and not args.dry_run:
        parser.error("ADS_API_TOKEN is required unless --dry-run is used")

    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=365)
    end_clause = f"pubdate:[{start.isoformat()} TO {today.isoformat()}]"
    entries = current_active_roster()
    print(f"Recent active roster: {len(entries)} members ({start} to {today})")

    index: dict[str, dict[str, Any]] = {}
    failures = 0
    for entry in entries:
        query = member_query(entry)
        queries = (
            f"({query}) AND {AFFILIATION} AND {end_clause}",
            f"({query}) AND {end_clause}",
        )
        if args.dry_run:
            for search in queries:
                print(f"{entry['slug']}: {search}")
            continue
        for search in queries:
            try:
                for doc in fetch(search, args.token, args.rows):
                    merge(index, doc, entry)
            except (urllib.error.HTTPError, urllib.error.URLError) as error:
                print(f"ERROR {entry['slug']}: {error}", file=sys.stderr)
                failures += 1

    papers = sort_papers(index)
    if not args.dry_run:
        OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
        with OUTPUT_PATH.open("w", encoding="utf-8") as f:
            yaml.safe_dump(papers, f, allow_unicode=True, sort_keys=False,
                           default_flow_style=False, width=120)
        print(f"Wrote {OUTPUT_PATH}: {len(papers)} publications")
    return 2 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
