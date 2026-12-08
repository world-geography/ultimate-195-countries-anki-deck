#!/usr/bin/env python3
"""
Deterministic AnkiWeb .apkg generator for datasets/world-geography-anki-deck@1.0.0.

Reads:
  - data/countries-195.json
  - templates/anki_templates.json
  - media/wg-{flag,silhouette,locator}-<iso2>.svg (585 pure vector SVGs)

Writes:
  - dist/World-Geography-Ultimate-195-Countries.apkg

Run with the isolated venv outside the repo:
  /tmp/wg-anki-venv/bin/python scripts/build_anki_deck.py
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import zipfile
from pathlib import Path

import genanki


PKG_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = PKG_DIR / "data" / "countries-195.json"
TEMPLATES_PATH = PKG_DIR / "templates" / "anki_templates.json"
MEDIA_DIR = PKG_DIR / "media"
DIST_DIR = PKG_DIR / "dist"
OUTPUT_APKG = DIST_DIR / "World-Geography-Ultimate-195-Countries.apkg"


class SovereignCountryNote(genanki.Note):
    """Note with deterministic GUID keyed strictly on ISO-3166 alpha-2 code."""

    @property
    def guid(self) -> str:
        return genanki.guid_for("world-geography-playable-atlas-195", self.fields[0])


def main() -> int:
    dataset = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    tpl_cfg = json.loads(TEMPLATES_PATH.read_text(encoding="utf-8"))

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

    media_files: list[str] = []

    for c in countries:
        flag_path = MEDIA_DIR / c["flag_svg"]
        sil_path = MEDIA_DIR / c["silhouette_svg"]
        loc_path = MEDIA_DIR / c["locator_svg"]
        for p in (flag_path, sil_path, loc_path):
            if not p.is_file():
                raise FileNotFoundError(f"Missing media SVG: {p}")
            media_files.append(str(p))

        # Generic alt text guarantees zero country/capital spoilers on Card 1 & Card 3 fronts
        flag_html = f'<img src="{c["flag_svg"]}" alt="National flag">'
        sil_html = f'<img src="{c["silhouette_svg"]}" alt="Country silhouette">'
        loc_html = f'<img src="{c["locator_svg"]}" alt="Regional locator map">'

        note = SovereignCountryNote(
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
            ],
            tags=list(c["tags"]),
        )
        deck.add_note(note)

    DIST_DIR.mkdir(parents=True, exist_ok=True)
    package = genanki.Package(deck)
    package.media_files = media_files

    # genanki writes ZIP_STORED (uncompressed); re-pack deterministically with standard ZIP_DEFLATED
    # (native Anki 2.1 / AnkiMobile / AnkiDroid .apkg format) for lean, reproducible output.
    with tempfile.NamedTemporaryFile(suffix=".apkg", delete=False) as tmp:
        raw_apkg = Path(tmp.name)

    try:
        package.write_to_file(str(raw_apkg))
        fixed_dt = (2026, 12, 8, 0, 0, 0)
        with zipfile.ZipFile(raw_apkg, "r") as zin, zipfile.ZipFile(
            OUTPUT_APKG, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9
        ) as zout:
            for name in sorted(zin.namelist()):
                data = zin.read(name)
                zinfo = zipfile.ZipInfo(filename=name, date_time=fixed_dt)
                zinfo.compress_type = zipfile.ZIP_DEFLATED
                zinfo.external_attr = 0o644 << 16
                zout.writestr(zinfo, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    finally:
        raw_apkg.unlink(missing_ok=True)

    size_bytes = OUTPUT_APKG.stat().st_size
    print(f"Built {OUTPUT_APKG}")
    print(f"  Notes:      {len(deck.notes)}")
    print(f"  Cards:      {len(deck.notes) * len(tpl_cfg['templates'])}")
    print(f"  Media SVGs: {len(media_files)}")
    print(f"  File size:  {size_bytes:,} bytes ({size_bytes / 1024 / 1024:.2f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
