#!/usr/bin/env python3
"""
End-to-end automated verifier for dist/World-Geography-Ultimate-195-Countries.apkg.

Unzips the .apkg archive, inspects the embedded SQLite collection database
(`collection.anki2` / `collection.anki21`), checks:
  1. Exact 195 notes & 585 cards (195 notes x 3 templates)
  2. Exact 585 media files declared in `media` JSON manifest and present in ZIP
  3. Zero broken <img> links; every referenced SVG exists and is valid non-empty SVG
  4. Zero ?utm_* tracking parameters anywhere in notes, templates, CSS, or URLs
  5. Zero spoiler fields/text on Card 1 & Card 3 fronts (and zero capital on Card 2 front)
  6. Hierarchical Anki tags (`wg::continent::*`, `wg::subregion::*`) on every note
  7. Live HTTP 200 verification for all unique world-geography.com URLs (unless --skip-network)
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path


PKG_DIR = Path(__file__).resolve().parent.parent
APKG_PATH = PKG_DIR / "dist" / "World-Geography-Ultimate-195-Countries.apkg"

IMG_SRC_RE = re.compile(r'<img\b[^>]*\bsrc="([^"]+)"', re.IGNORECASE)
URL_RE = re.compile(r"https?://[^\s\"'<>]+", re.IGNORECASE)
FIELD_TOKEN_RE = re.compile(r"\{\{([^}]+)\}\}")


def check_live_url(url: str, timeout: float = 15.0) -> int:
    req = urllib.request.Request(
        url,
        method="HEAD",
        headers={"User-Agent": "WorldGeographyAnkiVerifier/1.0 (+https://world-geography.com)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return int(resp.status)
    except Exception:
        # Fallback to GET in case a CDN rejects HEAD
        req_get = urllib.request.Request(
            url,
            method="GET",
            headers={"User-Agent": "WorldGeographyAnkiVerifier/1.0 (+https://world-geography.com)"},
        )
        with urllib.request.urlopen(req_get, timeout=timeout) as resp:
            return int(resp.status)


def verify_apkg(apkg_path: Path, skip_network: bool = False) -> dict:
    errors: list[str] = []
    if not apkg_path.is_file():
        raise FileNotFoundError(f"Missing .apkg file: {apkg_path}")

    size_bytes = apkg_path.stat().st_size
    if size_bytes >= 5 * 1024 * 1024:
        errors.append(f".apkg exceeds 5 MB cap: {size_bytes:,} bytes")

    with zipfile.ZipFile(apkg_path, "r") as zf:
        names = set(zf.namelist())
        if "media" not in names:
            raise ValueError("Missing 'media' manifest in .apkg")

        db_name = "collection.anki21" if "collection.anki21" in names else "collection.anki2"
        if db_name not in names:
            raise ValueError("Missing collection.anki2 / collection.anki21 in .apkg")

        media_map: dict[str, str] = json.loads(zf.read("media").decode("utf-8"))
        if len(media_map) != 585:
            errors.append(f"Expected 585 media entries, found {len(media_map)}")

        # Verify every media index exists in ZIP and is valid non-empty SVG
        media_filenames: set[str] = set()
        for idx_key, fname in media_map.items():
            media_filenames.add(fname)
            if idx_key not in names:
                errors.append(f"Media entry '{idx_key}' ({fname}) missing from ZIP archive")
                continue
            raw_svg = zf.read(idx_key).decode("utf-8", errors="replace")
            if "<svg" not in raw_svg or "</svg>" not in raw_svg:
                errors.append(f"Media entry {fname} is not valid SVG")
            if "NaN" in raw_svg or "undefined" in raw_svg:
                errors.append(f"Media entry {fname} contains NaN/undefined")
            if not fname.startswith("wg-flag-") and "<text" in raw_svg.lower():
                errors.append(f"Spoiler <text> found inside cartographic SVG {fname}")

        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / db_name
            db_path.write_bytes(zf.read(db_name))

            conn = sqlite3.connect(str(db_path))
            try:
                cur = conn.cursor()

                # Inspect model templates & CSS
                models_raw = cur.execute("SELECT models FROM col").fetchone()[0]
                models = json.loads(models_raw)
                if len(models) != 1:
                    errors.append(f"Expected 1 note model, found {len(models)}")
                model = next(iter(models.values()))
                field_names = [f["name"] for f in model["flds"]]
                templates = model["tmpls"]
                css = model.get("css", "")

                if len(templates) != 3:
                    errors.append(f"Expected 3 card templates, found {len(templates)}")

                # Check zero ?utm_ in CSS & templates
                if "utm_" in css.lower():
                    errors.append("Tracking parameter utm_ found in CSS")

                # Spoiler checks on Front templates
                card1_q_tokens = set(FIELD_TOKEN_RE.findall(templates[0]["qfmt"]))
                card2_q_tokens = set(FIELD_TOKEN_RE.findall(templates[1]["qfmt"]))
                card3_q_tokens = set(FIELD_TOKEN_RE.findall(templates[2]["qfmt"]))

                forbidden_c1_c3 = {"CountryEN", "CountryZH", "CapitalEN", "CapitalZH", "Continent", "Subregion", "ISO2", "ISO3"}
                if card1_q_tokens & forbidden_c1_c3:
                    errors.append(f"Card 1 Front leaks spoiler tokens: {sorted(card1_q_tokens & forbidden_c1_c3)}")
                if card3_q_tokens & forbidden_c1_c3:
                    errors.append(f"Card 3 Front leaks spoiler tokens: {sorted(card3_q_tokens & forbidden_c1_c3)}")
                if card2_q_tokens & {"CapitalEN", "CapitalZH", "Continent", "Subregion"}:
                    errors.append(f"Card 2 Front leaks spoiler tokens: {sorted(card2_q_tokens & {'CapitalEN', 'CapitalZH', 'Continent', 'Subregion'})}")

                for tpl in templates:
                    if "utm_" in tpl["qfmt"].lower() or "utm_" in tpl["afmt"].lower():
                        errors.append(f"Tracking parameter utm_ found in template {tpl['name']}")

                # Inspect notes & cards
                notes = cur.execute("SELECT id, guid, tags, flds FROM notes").fetchall()
                cards = cur.execute("SELECT id, nid, ord FROM cards").fetchall()

                if len(notes) != 195:
                    errors.append(f"Expected 195 notes, found {len(notes)}")
                if len(cards) != 585:
                    errors.append(f"Expected 585 cards, found {len(cards)}")

                # Verify every note has all 3 card ordinals (0, 1, 2)
                ords_by_nid: dict[int, set[int]] = {}
                for _, nid, card_ord in cards:
                    ords_by_nid.setdefault(nid, set()).add(card_ord)
                for nid, _, _, _ in notes:
                    if ords_by_nid.get(nid) != {0, 1, 2}:
                        errors.append(f"Note {nid} missing expected card ordinals {{0,1,2}}: {ords_by_nid.get(nid)}")

                seen_iso2: set[str] = set()
                seen_iso3: set[str] = set()
                seen_guids: set[str] = set()
                referenced_media: set[str] = set()
                unique_urls: set[str] = set()

                field_idx = {name: i for i, name in enumerate(field_names)}

                for nid, guid, tags_str, flds_str in notes:
                    if guid in seen_guids:
                        errors.append(f"Duplicate GUID: {guid}")
                    seen_guids.add(guid)

                    flds = flds_str.split("\x1f")
                    if len(flds) != len(field_names):
                        errors.append(f"Note {nid} field count mismatch: {len(flds)} != {len(field_names)}")
                        continue

                    row = {name: flds[idx] for name, idx in field_idx.items()}
                    iso2 = row["ISO2"]
                    iso3 = row["ISO3"]
                    seen_iso2.add(iso2)
                    seen_iso3.add(iso3)

                    for req in ("CountryEN", "CountryZH", "CapitalEN", "CapitalZH", "Continent", "Subregion", "PracticeURL"):
                        if not row[req].strip():
                            errors.append(f"Note {iso2} has empty field {req}")

                    # Verify zero ?utm_ in fields
                    if "utm_" in flds_str.lower():
                        errors.append(f"Note {iso2} contains utm_ parameter")

                    # Verify rendered Card 1 & Card 3 fronts contain zero country/capital text spoilers
                    for idx_tpl, label in ((0, "Card 1 Front"), (2, "Card 3 Front")):
                        rendered = templates[idx_tpl]["qfmt"]
                        for k, v in row.items():
                            rendered = rendered.replace(f"{{{{{k}}}}}", v)
                        # Strip tag attributes (like img src="wg-locator-jp.svg") before checking visible text
                        visible_text = re.sub(r"<[^>]+>", " ", rendered)
                        for spoiler in (row["CountryEN"], row["CountryZH"], row["CapitalEN"], row["CapitalZH"]):
                            if spoiler and spoiler.lower() in visible_text.lower():
                                errors.append(f"{label} for {iso2} contains visible spoiler '{spoiler}'")

                    # Verify all <img> references resolve to bundled media
                    for media_field in ("FlagSVG", "SilhouetteSVG", "LocatorSVG"):
                        srcs = IMG_SRC_RE.findall(row[media_field])
                        if len(srcs) != 1:
                            errors.append(f"Note {iso2} field {media_field} expected 1 img, got {len(srcs)}")
                            continue
                        src = srcs[0]
                        referenced_media.add(src)
                        if src not in media_filenames:
                            errors.append(f"Broken media link in note {iso2}: {src}")

                    # Verify hierarchical tags
                    tag_list = [t for t in tags_str.strip().split() if t]
                    has_cont = any(t.startswith("wg::continent::") for t in tag_list)
                    has_sub = any(t.startswith("wg::subregion::") for t in tag_list)
                    if not (has_cont and has_sub):
                        errors.append(f"Note {iso2} missing hierarchical tags: {tag_list}")

                    # Collect URLs
                    for u in URL_RE.findall(row["PracticeURL"]):
                        unique_urls.add(u)

                if len(seen_iso2) != 195:
                    errors.append(f"Expected 195 unique ISO2 codes, got {len(seen_iso2)}")
                if len(seen_iso3) != 195:
                    errors.append(f"Expected 195 unique ISO3 codes, got {len(seen_iso3)}")
                if len(referenced_media) != 585:
                    errors.append(f"Expected 585 unique referenced media files, got {len(referenced_media)}")

                unused_media = media_filenames - referenced_media
                if unused_media:
                    errors.append(f"{len(unused_media)} unreferenced media files in archive")
            finally:
                conn.close()

    # Live HTTP 200 verification for all unique canonical URLs
    url_results: dict[str, int] = {}
    if not skip_network:
        for url in sorted(unique_urls):
            if "utm_" in url.lower():
                errors.append(f"URL contains utm_: {url}")
            try:
                status = check_live_url(url)
                url_results[url] = status
                if status != 200:
                    errors.append(f"Live URL returned HTTP {status} (expected 200): {url}")
            except Exception as exc:
                url_results[url] = 0
                errors.append(f"Live URL check failed for {url}: {exc}")

    return {
        "apkg_path": str(apkg_path),
        "size_bytes": size_bytes,
        "notes": len(notes),
        "cards": len(cards),
        "media_files": len(media_map),
        "unique_urls": sorted(unique_urls),
        "live_url_statuses": url_results,
        "errors": errors,
        "ok": len(errors) == 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify World Geography 195-Country .apkg deck")
    parser.add_argument("--apkg", type=Path, default=APKG_PATH, help="Path to .apkg file")
    parser.add_argument("--skip-network", action="store_true", help="Skip live HTTP 200 URL checks")
    parser.add_argument("--json", action="store_true", help="Emit JSON summary")
    args = parser.parse_args()

    result = verify_apkg(args.apkg, skip_network=args.skip_network)

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        status_label = "PASS" if result["ok"] else "FAIL"
        print(f"[ANKI VERIFY {status_label}] {result['apkg_path']}")
        print(f"  Size:        {result['size_bytes']:,} bytes ({result['size_bytes'] / 1024 / 1024:.2f} MB)")
        print(f"  Notes:       {result['notes']} / 195")
        print(f"  Cards:       {result['cards']} / 585")
        print(f"  Media SVGs:  {result['media_files']} / 585")
        if result["live_url_statuses"]:
            print("  Live URLs:")
            for url, code in result["live_url_statuses"].items():
                print(f"    HTTP {code}  {url}")
        if result["errors"]:
            print("  Errors:")
            for err in result["errors"]:
                print(f"    - {err}")

    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
