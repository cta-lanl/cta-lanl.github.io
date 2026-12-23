#!/usr/bin/env python3
"""Update the current CTA publications feed only.

This committed script intentionally has no historical mode. It searches ADS
for papers from the rolling previous 12 months that explicitly carry the CTA
affiliation:

    Center for Theoretical Astrophysics, Los Alamos National Laboratory

and writes only:

    data/publications/recent.yml

Each paper lists every author whose own ADS affiliation names the CTA. Those
authors are mapped to roster display names where possible (staff, postdoc,
student and emeritus rosters); unmatched CTA authors are listed by their ADS
name.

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
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import yaml


ADS_API_URL = "https://api.adsabs.harvard.edu/v1/search/query"
ROOT = Path("data")
ROSTER_FILES = (
    ROOT / "staff" / "staff_roster.yml",
    ROOT / "postdocs" / "postdoc_roster.yml",
    ROOT / "students" / "student_roster.yml",
    ROOT / "emeritus" / "emeritus_roster.yml",
)
OUTPUT_PATH = ROOT / "publications" / "recent.yml"
FIELDS = "bibcode,title,author,aff,year,pub,pubdate,doi"
PAGE_ROWS = 200
MAX_PAGES = 20
CTA_QUERY = (
    '(aff:"Center for Theoretical Astrophysics" OR aff:"Centre for Theoretical Astrophysics") '
    'AND aff:"Los Alamos"'
)
CTA_PATTERN = re.compile(r"cent(?:er|re) for theoretical astrophysics", re.IGNORECASE)
LANL_PATTERN = re.compile(r"los alamos", re.IGNORECASE)


def load_yaml(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    with path.open(encoding="utf-8") as f:
        return yaml.safe_load(f) or default


def fold(value: str) -> str:
    """Lowercase, strip accents and punctuation for name comparison."""
    text = unicodedata.normalize("NFKD", value)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"[^a-z ]+", " ", text.lower()).strip()


def ads_name_parts(author: str) -> tuple[str, str]:
    """'Last, First M.' -> (folded last, folded first names)."""
    last, _, first = author.partition(",")
    return fold(last), fold(first)


def display_from_ads(author: str) -> str:
    last, _, first = author.partition(",")
    return f"{first.strip()} {last.strip()}".strip()


def roster_index() -> list[tuple[str, str, str]]:
    """(folded last name, folded first name, display name) for every roster entry."""
    people: list[tuple[str, str, str]] = []
    seen: set[str] = set()
    for path in ROSTER_FILES:
        for entry in load_yaml(path, []):
            if not isinstance(entry, dict):
                continue
            name = str(entry.get("display_name") or "").strip()
            if not name or name in seen:
                continue
            seen.add(name)
            parts = name.split()
            if len(parts) < 2:
                continue
            people.append((fold(parts[-1]), fold(" ".join(parts[:-1])), name))
    return people


def match_roster(author: str, people: list[tuple[str, str, str]]) -> str | None:
    last, first = ads_name_parts(author)
    if not last:
        return None
    candidates = [p for p in people if p[0] == last or p[0].endswith(" " + last) or last.endswith(" " + p[0])]
    if not first:
        return candidates[0][2] if len(candidates) == 1 else None
    first_tokens = first.split()
    best = None
    for _, roster_first, name in candidates:
        roster_tokens = roster_first.split()
        if not roster_tokens:
            continue
        if roster_tokens[0] == first_tokens[0]:
            return name
        if roster_tokens[0][0] == first_tokens[0][0] and (len(first_tokens[0]) == 1 or best is None):
            best = name
    return best


def cta_authors(doc: dict[str, Any], people: list[tuple[str, str, str]]) -> list[str]:
    authors = doc.get("author") or []
    affs = doc.get("aff") or []
    names: list[str] = []
    for index, author in enumerate(authors):
        aff = affs[index] if index < len(affs) else ""
        if not aff or not CTA_PATTERN.search(aff):
            continue
        roster_name = match_roster(author, people)
        if not LANL_PATTERN.search(aff) and not roster_name:
            continue
        name = roster_name or display_from_ads(author)
        if name not in names:
            names.append(name)
    return names


def fetch_all(query: str, token: str) -> list[dict[str, Any]]:
    docs: list[dict[str, Any]] = []
    for page in range(MAX_PAGES):
        params = urllib.parse.urlencode({
            "q": query,
            "fl": FIELDS,
            "sort": "date desc, bibcode desc",
            "rows": str(PAGE_ROWS),
            "start": str(page * PAGE_ROWS),
        })
        request = urllib.request.Request(
            f"{ADS_API_URL}?{params}",
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            data = json.load(response).get("response", {})
        batch = data.get("docs", [])
        docs.extend(batch)
        if len(batch) < PAGE_ROWS or len(docs) >= int(data.get("numFound", 0)):
            break
    return docs


def normalize(doc: dict[str, Any], members: list[str]) -> dict[str, Any]:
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
        "member_names": members,
    }


def sort_papers(papers: list[dict[str, Any]]) -> list[dict[str, Any]]:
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
    parser.add_argument("--token", default=os.environ.get("ADS_API_TOKEN"))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if not args.token and not args.dry_run:
        parser.error("ADS_API_TOKEN is required unless --dry-run is used")

    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=365)
    query = f"{CTA_QUERY} AND pubdate:[{start.strftime('%Y-%m')} TO {today.strftime('%Y-%m')}]"
    print(f"CTA-affiliated publications ({start} to {today})")
    if args.dry_run:
        print(query)
        return 0

    people = roster_index()
    try:
        docs = fetch_all(query, args.token)
    except (urllib.error.HTTPError, urllib.error.URLError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 2

    papers: dict[str, dict[str, Any]] = {}
    skipped = 0
    for doc in docs:
        bibcode = doc.get("bibcode")
        if not bibcode or bibcode in papers:
            continue
        members = cta_authors(doc, people)
        if not members:
            # Query matched on separate authors (one CTA elsewhere, one at LANL).
            skipped += 1
            continue
        papers[bibcode] = normalize(doc, members)

    result = sort_papers(list(papers.values()))
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8") as f:
        yaml.safe_dump(result, f, allow_unicode=True, sort_keys=False,
                       default_flow_style=False, width=120)
    print(f"Wrote {OUTPUT_PATH}: {len(result)} publications ({skipped} skipped without a CTA author)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
