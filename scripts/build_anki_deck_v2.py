#!/usr/bin/env python3
"""
Deterministic AnkiWeb .apkg v2.0 generator for Ultimate 195 Countries.

Preserves v1 backward compatibility (`dist/World-Geography-Ultimate-195-Countries.apkg`)
and builds `dist/World-Geography-Ultimate-195-Countries-v2.apkg` (<= 12 MB) with:
  - 195 sovereign country notes, 3 templates, 585 cards
  - 585 pure-vector SVGs (`media/wg-{flag,silhouette,locator}-<iso2>.svg`)
  - 390 mastered Neural2 pronunciation MP3s (`wg-country-<iso2>.mp3`, `wg-capital-<iso2>.mp3`)
  - Total 975 embedded media files with zero filename collisions and strict anti-spoiler templates.

Usage:
  python3 scripts/build_anki_deck_v2.py --audio-dir /path/to/audio
  (expects `<audio-dir>/countries/<iso2>.mp3` and `<audio-dir>/capitals/<iso2>.mp3`)
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

import genanki


PKG_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = PKG_DIR / "data" / "countries-195.json"
TEMPLATES_V2_PATH = PKG_DIR / "templates" / "anki_templates_v2.json"
SVG_MEDIA_DIR = PKG_DIR / "media"
DEFAULT_AUDIO_DIR = PKG_DIR / "audio"
DIST_DIR = PKG_DIR / "dist"
OUTPUT_APKG_V2 = DIST_DIR / "World-Geography-Ultimate-195-Countries-v2.apkg"

MAX_SIZE_BYTES = 12 * 1024 * 1024  # 12 MB hard cap


class SovereignCountryNoteV2(genanki.Note):
    """Note with deterministic v2 GUID keyed strictly on ISO-3166 alpha-2 code."""

    @property
    def guid(self) -> str:
        return genanki.guid_for("world-geography-playable-atlas-195-v2", self.fields[0])


def main() -> int:
    parser = argparse.ArgumentParser(description="Build World Geography 195-Country v2.0 (Audio) .apkg deck")
    parser.add_argument(
        "--audio-dir",
        type=Path,
        default=DEFAULT_AUDIO_DIR,
        help="Directory containing countries/<iso2>.mp3 and capitals/<iso2>.mp3",
    )
    args = parser.parse_args()
    audio_bank_dir: Path = args.audio_dir

    dataset = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    tpl_cfg = json.loads(TEMPLATES_V2_PATH.read_text(encoding="utf-8"))

    countries = dataset["countries"]
    if len(countries) != 195:
        raise ValueError(f"Expected 195 countries, got {len(countries)}")

    model = genanki.Model(
        model_id=tpl_cfg["model_id"],
        name=tpl_cfg["model_name"],
        fields=[{"name": name} for name in tpl_cfg["fields"]],
        templates=tpl_cfg["templates"],
        css=tpl_cfg["css"],
    )

    deck = genanki.Deck(
        deck_id=tpl_cfg["deck_id"],
        name=tpl_cfg["deck_name"],
    )

    with tempfile.TemporaryDirectory(prefix="wg-anki-v2-media-") as stage_dir_str:
        stage_dir = Path(stage_dir_str)
        media_files: list[str] = []
        seen_names: set[str] = set()

        for c in countries:
            iso2_lower = c["iso2"].lower()
            flag_path = SVG_MEDIA_DIR / c["flag_svg"]
            sil_path = SVG_MEDIA_DIR / c["silhouette_svg"]
            loc_path = SVG_MEDIA_DIR / c["locator_svg"]
            country_mp3_src = audio_bank_dir / "countries" / f"{iso2_lower}.mp3"
            capital_mp3_src = audio_bank_dir / "capitals" / f"{iso2_lower}.mp3"

            for p in (flag_path, sil_path, loc_path, country_mp3_src, capital_mp3_src):
                if not p.is_file():
                    raise FileNotFoundError(f"Missing required media file: {p}")

            country_audio_name = f"wg-country-{iso2_lower}.mp3"
            capital_audio_name = f"wg-capital-{iso2_lower}.mp3"

            country_mp3_staged = stage_dir / country_audio_name
            capital_mp3_staged = stage_dir / capital_audio_name
            shutil.copyfile(country_mp3_src, country_mp3_staged)
            shutil.copyfile(capital_mp3_src, capital_mp3_staged)

            for p in (flag_path, sil_path, loc_path, country_mp3_staged, capital_mp3_staged):
                if p.name in seen_names:
                    raise ValueError(f"Duplicate media filename collision: {p.name}")
                seen_names.add(p.name)
                media_files.append(str(p))

            # Generic alt text guarantees zero country/capital spoilers on Card 1 & Card 3 fronts
            flag_html = f'<img src="{c["flag_svg"]}" alt="National flag">'
            sil_html = f'<img src="{c["silhouette_svg"]}" alt="Country silhouette">'
            loc_html = f'<img src="{c["locator_svg"]}" alt="Regional locator map">'
            country_audio_field = f"[sound:{country_audio_name}]"
            capital_audio_field = f"[sound:{capital_audio_name}]"

            note = SovereignCountryNoteV2(
                model=model,
                fields=[
                    c["iso2"],
                    c["iso3"],
                    c["name_en"],
                    c["name_zh"],
                    c["capital_en"],
                    c["capital_zh"],
                    c["continent"],
                    c["subregion"],
                    c["practice_url"],
                    flag_html,
                    sil_html,
                    loc_html,
                    country_audio_field,
                    capital_audio_field,
                ],
                tags=list(c["tags"]),
            )
            deck.add_note(note)

        DIST_DIR.mkdir(parents=True, exist_ok=True)
        package = genanki.Package(deck)
        package.media_files = media_files

        with tempfile.NamedTemporaryFile(suffix=".apkg", delete=False) as tmp:
            raw_apkg = Path(tmp.name)

        try:
            package.write_to_file(str(raw_apkg))
            fixed_dt = (2026, 12, 8, 0, 0, 0)
            with zipfile.ZipFile(raw_apkg, "r") as zin, zipfile.ZipFile(
                OUTPUT_APKG_V2, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9
            ) as zout:
                media_map = json.loads(zin.read("media").decode("utf-8"))
                mp3_keys = {k for k, v in media_map.items() if v.endswith(".mp3")}
                for name in sorted(zin.namelist()):
                    data = zin.read(name)
                    zinfo = zipfile.ZipInfo(filename=name, date_time=fixed_dt)
                    # Store already-compressed MP3s cleanly, deflate SVGs & SQLite maximally
                    comp = zipfile.ZIP_STORED if name in mp3_keys else zipfile.ZIP_DEFLATED
                    zinfo.compress_type = comp
                    zinfo.external_attr = 0o644 << 16
                    if comp == zipfile.ZIP_DEFLATED:
                        zout.writestr(zinfo, data, compress_type=comp, compresslevel=9)
                    else:
                        zout.writestr(zinfo, data, compress_type=comp)
        finally:
            raw_apkg.unlink(missing_ok=True)

    size_bytes = OUTPUT_APKG_V2.stat().st_size
    print(f"Built {OUTPUT_APKG_V2}")
    print(f"  Notes:       {len(deck.notes)}")
    print(f"  Cards:       {len(deck.notes) * len(tpl_cfg['templates'])}")
    print(f"  Media files: {len(media_files)} (585 SVGs + 390 MP3s)")
    print(f"  File size:   {size_bytes:,} bytes ({size_bytes / 1024 / 1024:.2f} MB / 12.00 MB cap)")
    if size_bytes > MAX_SIZE_BYTES:
        print(f"ERROR: v2 .apkg exceeds 12 MB cap ({size_bytes:,} > {MAX_SIZE_BYTES:,})", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
