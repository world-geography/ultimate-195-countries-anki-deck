#!/usr/bin/env python3
"""
End-to-end automated verifier for dist/World-Geography-Ultimate-195-Countries-v2.apkg.

Verifies:
  1. File size strictly <= 12 MB (12,582,912 bytes)
  2. SQLite integrity (`PRAGMA integrity_check`), 195 notes, 585 cards, 3 templates, 14 fields
  3. Exact 975 media files in `media` JSON and ZIP (585 valid non-empty SVGs + 390 valid MP3s)
  4. 100% of `<img src="...">` and `[sound:...]` references resolve with zero dangling or orphaned files
  5. STRICT ANTI-SPOILER RULES on every template's Front HTML (`qfmt`) AND rendered fronts:
       - Card 1 (Map -> Country): ZERO audio (`[sound:]`, `CountryAudio`, `CapitalAudio`), ZERO text spoilers
       - Card 2 (Country -> Capital): ONLY `CountryAudio` allowed on Front; ZERO `CapitalAudio`, ZERO capital text
       - Card 3 (Flag & Silhouette -> Country): ZERO audio (`[sound:]`, `CountryAudio`, `CapitalAudio`), ZERO text spoilers
  6. Zero `?utm_*` tracking parameters anywhere in CSS, templates, or note fields
  7. Hierarchical Anki tags (`wg::continent::*`, `wg::subregion::*`) on every note
  8. Optional live HTTP 200 verification for unique world-geography.com URLs (unless --skip-network)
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
APKG_V2_PATH = PKG_DIR / "dist" / "World-Geography-Ultimate-195-Countries-v2.apkg"
MAX_SIZE_BYTES = 12 * 1024 * 1024  # 12 MB

IMG_SRC_RE = re.compile(r'<img\b[^>]*\bsrc="([^"]+)"', re.IGNORECASE)
SOUND_RE = re.compile(r"\[sound:([^\]]+)\]", re.IGNORECASE)
URL_RE = re.compile(r"https?://[^\s\"'<>]+", re.IGNORECASE)
FIELD_TOKEN_RE = re.compile(r"\{\{[#^/]?([^}]+)\}\}")


def is_valid_mp3_bytes(data: bytes) -> bool:
    if len(data) < 512:
        return False
    # ID3v2 header or MPEG Layer III frame sync (0xFF 0xE0 mask)
    if data[:3] == b"ID3":
        return True
    if data[0] == 0xFF and (data[1] & 0xE0) == 0xE0:
        return True
    return False


def check_live_url(url: str, timeout: float = 15.0) -> int:
    req = urllib.request.Request(
        url,
        method="HEAD",
        headers={"User-Agent": "WorldGeographyAnkiV2Verifier/2.0 (+https://world-geography.com)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return int(resp.status)
    except Exception:
        req_get = urllib.request.Request(
            url,
            method="GET",
            headers={"User-Agent": "WorldGeographyAnkiV2Verifier/2.0 (+https://world-geography.com)"},
        )
        with urllib.request.urlopen(req_get, timeout=timeout) as resp:
            return int(resp.status)


def verify_apkg_v2(apkg_path: Path, skip_network: bool = False) -> dict:
    errors: list[str] = []
    if not apkg_path.is_file():
        raise FileNotFoundError(f"Missing v2 .apkg file: {apkg_path}")

    size_bytes = apkg_path.stat().st_size
    if size_bytes > MAX_SIZE_BYTES:
        errors.append(f"v2 .apkg exceeds 12 MB cap: {size_bytes:,} bytes > {MAX_SIZE_BYTES:,}")

    svg_count = 0
    mp3_count = 0

    with zipfile.ZipFile(apkg_path, "r") as zf:
        names = set(zf.namelist())
        if "media" not in names:
            raise ValueError("Missing 'media' manifest in .apkg")

        db_name = "collection.anki21" if "collection.anki21" in names else "collection.anki2"
        if db_name not in names:
            raise ValueError("Missing collection.anki2 / collection.anki21 in .apkg")

        media_map: dict[str, str] = json.loads(zf.read("media").decode("utf-8"))
        if len(media_map) != 975:
            errors.append(f"Expected 975 media entries (585 SVGs + 390 MP3s), found {len(media_map)}")

        media_filenames: set[str] = set()
        for idx_key, fname in media_map.items():
            if fname in media_filenames:
                errors.append(f"Duplicate media filename in media map: {fname}")
            media_filenames.add(fname)
            if idx_key not in names:
                errors.append(f"Media entry '{idx_key}' ({fname}) missing from ZIP archive")
                continue

            raw = zf.read(idx_key)
            if fname.endswith(".svg"):
                svg_count += 1
                raw_svg = raw.decode("utf-8", errors="replace")
                if "<svg" not in raw_svg or "</svg>" not in raw_svg:
                    errors.append(f"Media entry {fname} is not valid SVG")
                if "NaN" in raw_svg or "undefined" in raw_svg:
                    errors.append(f"Media entry {fname} contains NaN/undefined")
                if not fname.startswith("wg-flag-") and "<text" in raw_svg.lower():
                    errors.append(f"Spoiler <text> found inside cartographic SVG {fname}")
            elif fname.endswith(".mp3"):
                mp3_count += 1
                if not is_valid_mp3_bytes(raw):
                    errors.append(f"Media entry {fname} does not have valid MP3 signature/length ({len(raw)} bytes)")
            else:
                errors.append(f"Unexpected media file type: {fname}")

        if svg_count != 585:
            errors.append(f"Expected 585 SVGs, found {svg_count}")
        if mp3_count != 390:
            errors.append(f"Expected 390 MP3s, found {mp3_count}")

        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / db_name
            db_path.write_bytes(zf.read(db_name))

            conn = sqlite3.connect(str(db_path))
            try:
                cur = conn.cursor()
                integrity = cur.execute("PRAGMA integrity_check").fetchone()[0]
                if integrity != "ok":
                    errors.append(f"SQLite integrity_check failed: {integrity}")

                models_raw = cur.execute("SELECT models FROM col").fetchone()[0]
                models = json.loads(models_raw)
                if len(models) != 1:
                    errors.append(f"Expected 1 note model, found {len(models)}")
                model = next(iter(models.values()))
                field_names = [f["name"] for f in model["flds"]]
                templates = model["tmpls"]
                css = model.get("css", "")

                for req_field in ("CountryAudio", "CapitalAudio"):
                    if req_field not in field_names:
                        errors.append(f"Missing required audio field '{req_field}' in v2 model")

                if len(templates) != 3:
                    errors.append(f"Expected 3 card templates, found {len(templates)}")

                if "utm_" in css.lower():
                    errors.append("Tracking parameter utm_ found in CSS")

                # STRICT ANTI-SPOILER CHECKS on Front templates (qfmt)
                c1_q = templates[0]["qfmt"]
                c2_q = templates[1]["qfmt"]
                c3_q = templates[2]["qfmt"]

                c1_q_tokens = set(FIELD_TOKEN_RE.findall(c1_q))
                c2_q_tokens = set(FIELD_TOKEN_RE.findall(c2_q))
                c3_q_tokens = set(FIELD_TOKEN_RE.findall(c3_q))

                forbidden_c1_c3 = {
                    "CountryEN", "CountryZH", "CapitalEN", "CapitalZH",
                    "Continent", "Subregion", "ISO2", "ISO3",
                    "CountryAudio", "CapitalAudio",
                }
                if c1_q_tokens & forbidden_c1_c3:
                    errors.append(f"Card 1 Front leaks spoiler tokens: {sorted(c1_q_tokens & forbidden_c1_c3)}")
                if "[sound:" in c1_q.lower():
                    errors.append("Card 1 Front contains raw [sound:] tag")

                if c3_q_tokens & forbidden_c1_c3:
                    errors.append(f"Card 3 Front leaks spoiler tokens: {sorted(c3_q_tokens & forbidden_c1_c3)}")
                if "[sound:" in c3_q.lower():
                    errors.append("Card 3 Front contains raw [sound:] tag")

                forbidden_c2 = {"CapitalEN", "CapitalZH", "Continent", "Subregion", "CapitalAudio"}
                if c2_q_tokens & forbidden_c2:
                    errors.append(f"Card 2 Front leaks spoiler tokens: {sorted(c2_q_tokens & forbidden_c2)}")
                if "[sound:" in c2_q.lower():
                    errors.append("Card 2 Front contains raw [sound:] tag")
                if "CountryAudio" not in c2_q_tokens:
                    errors.append("Card 2 Front should expose {{CountryAudio}} (country prompt audio)")

                # Verify Back templates include audio
                c1_a_tokens = set(FIELD_TOKEN_RE.findall(templates[0]["afmt"]))
                c2_a_tokens = set(FIELD_TOKEN_RE.findall(templates[1]["afmt"]))
                c3_a_tokens = set(FIELD_TOKEN_RE.findall(templates[2]["afmt"]))
                if not {"CountryAudio", "CapitalAudio"}.issubset(c1_a_tokens):
                    errors.append("Card 1 Back missing CountryAudio and/or CapitalAudio")
                if "CapitalAudio" not in c2_a_tokens:
                    errors.append("Card 2 Back missing CapitalAudio")
                if not {"CountryAudio", "CapitalAudio"}.issubset(c3_a_tokens):
                    errors.append("Card 3 Back missing CountryAudio and/or CapitalAudio")

                for tpl in templates:
                    if "utm_" in tpl["qfmt"].lower() or "utm_" in tpl["afmt"].lower():
                        errors.append(f"Tracking parameter utm_ found in template {tpl['name']}")

                notes = cur.execute("SELECT id, guid, tags, flds FROM notes").fetchall()
                cards = cur.execute("SELECT id, nid, ord FROM cards").fetchall()

                if len(notes) != 195:
                    errors.append(f"Expected 195 notes, found {len(notes)}")
                if len(cards) != 585:
                    errors.append(f"Expected 585 cards, found {len(cards)}")

                ords_by_nid: dict[int, set[int]] = {}
                for _, nid, card_ord in cards:
                    ords_by_nid.setdefault(nid, set()).add(card_ord)
                for nid, _, _, _ in notes:
                    if ords_by_nid.get(nid) != {0, 1, 2}:
                        errors.append(f"Note {nid} missing expected card ordinals {{0,1,2}}")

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

                    for req in ("CountryEN", "CountryZH", "CapitalEN", "CapitalZH", "Continent", "Subregion", "PracticeURL", "CountryAudio", "CapitalAudio"):
                        if not row[req].strip():
                            errors.append(f"Note {iso2} has empty field {req}")

                    if "utm_" in flds_str.lower():
                        errors.append(f"Note {iso2} contains utm_ parameter")

                    # Rendered anti-spoiler check across all 195 notes
                    for idx_tpl, label in ((0, "Card 1 Front"), (2, "Card 3 Front")):
                        rendered = templates[idx_tpl]["qfmt"]
                        for k, v in row.items():
                            rendered = rendered.replace(f"{{{{{k}}}}}", v)
                        if SOUND_RE.search(rendered):
                            errors.append(f"{label} for {iso2} rendered a [sound:] spoiler!")
                        visible_text = re.sub(r"<[^>]+>", " ", rendered)
                        for spoiler in (row["CountryEN"], row["CountryZH"], row["CapitalEN"], row["CapitalZH"]):
                            if spoiler and spoiler.lower() in visible_text.lower():
                                errors.append(f"{label} for {iso2} contains visible spoiler '{spoiler}'")

                    # Rendered Card 2 Front must ONLY have country audio (never capital audio)
                    c2_rendered = templates[1]["qfmt"]
                    for k, v in row.items():
                        c2_rendered = c2_rendered.replace(f"{{{{{k}}}}}", v)
                    c2_sounds = SOUND_RE.findall(c2_rendered)
                    expected_country_sound = f"wg-country-{iso2.lower()}.mp3"
                    if c2_sounds != [expected_country_sound]:
                        errors.append(f"Card 2 Front for {iso2} unexpected audio tags: {c2_sounds}")

                    # Verify all <img> references resolve to bundled media
                    for media_field in ("FlagSVG", "SilhouetteSVG", "LocatorSVG"):
                        srcs = IMG_SRC_RE.findall(row[media_field])
                        if len(srcs) != 1:
                            errors.append(f"Note {iso2} field {media_field} expected 1 img, got {len(srcs)}")
                            continue
                        src = srcs[0]
                        referenced_media.add(src)
                        if src not in media_filenames:
                            errors.append(f"Broken SVG media link in note {iso2}: {src}")

                    # Verify all [sound:...] references resolve to bundled MP3 media
                    for audio_field, prefix in (("CountryAudio", "wg-country-"), ("CapitalAudio", "wg-capital-")):
                        sounds = SOUND_RE.findall(row[audio_field])
                        if len(sounds) != 1:
                            errors.append(f"Note {iso2} field {audio_field} expected 1 [sound:...], got {len(sounds)}")
                            continue
                        snd = sounds[0]
                        if not snd.startswith(prefix) or not snd.endswith(".mp3"):
                            errors.append(f"Note {iso2} unexpected sound filename {snd}")
                        referenced_media.add(snd)
                        if snd not in media_filenames:
                            errors.append(f"Broken audio media link in note {iso2}: {snd}")

                    tag_list = [t for t in tags_str.strip().split() if t]
                    if not (any(t.startswith("wg::continent::") for t in tag_list) and any(t.startswith("wg::subregion::") for t in tag_list)):
                        errors.append(f"Note {iso2} missing hierarchical tags: {tag_list}")

                    for u in URL_RE.findall(row["PracticeURL"]):
                        unique_urls.add(u)

                if len(seen_iso2) != 195:
                    errors.append(f"Expected 195 unique ISO2 codes, got {len(seen_iso2)}")
                if len(seen_iso3) != 195:
                    errors.append(f"Expected 195 unique ISO3 codes, got {len(seen_iso3)}")
                if len(referenced_media) != 975:
                    errors.append(f"Expected 975 unique referenced media files, got {len(referenced_media)}")

                unused_media = media_filenames - referenced_media
                if unused_media:
                    errors.append(f"{len(unused_media)} orphaned/unreferenced media files in v2 archive")
            finally:
                conn.close()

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
        "size_mb": round(size_bytes / 1024 / 1024, 3),
        "notes": len(notes),
        "cards": len(cards),
        "templates": len(templates),
        "media_files": len(media_map),
        "media_svgs": svg_count,
        "media_mp3s": mp3_count,
        "anti_spoiler_verified": len([e for e in errors if "spoiler" in e.lower() or "front" in e.lower()]) == 0,
        "unique_urls": sorted(unique_urls),
        "live_url_statuses": url_results,
        "errors": errors,
        "ok": len(errors) == 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify World Geography 195-Country v2.0 (Audio) .apkg deck")
    parser.add_argument("--apkg", type=Path, default=APKG_V2_PATH, help="Path to v2 .apkg file")
    parser.add_argument("--skip-network", action="store_true", help="Skip live HTTP 200 URL checks")
    parser.add_argument("--json", action="store_true", help="Emit JSON summary")
    args = parser.parse_args()

    result = verify_apkg_v2(args.apkg, skip_network=args.skip_network)

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        status_label = "PASS" if result["ok"] else "FAIL"
        print(f"[ANKI V2 VERIFY {status_label}] {result['apkg_path']}")
        print(f"  Size:         {result['size_bytes']:,} bytes ({result['size_mb']:.2f} MB / 12.00 MB cap)")
        print(f"  Notes:        {result['notes']} / 195")
        print(f"  Cards:        {result['cards']} / 585 ({result['templates']} templates)")
        print(f"  Media Total:  {result['media_files']} / 975 ({result['media_svgs']} SVGs + {result['media_mp3s']} MP3s)")
        print(f"  Anti-Spoiler: {'PASS (zero audio/text leaks on fronts)' if result['anti_spoiler_verified'] else 'FAIL'}")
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
