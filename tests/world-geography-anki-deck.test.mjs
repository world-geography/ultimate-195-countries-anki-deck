import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.resolve(__dirname, '..');
const DATA_PATH = path.join(PKG_DIR, 'data/countries-195.json');
const SCHEMA_PATH = path.join(PKG_DIR, 'schema.json');
const MANIFEST_PATH = path.join(PKG_DIR, 'manifest.json');
const TEMPLATES_PATH = path.join(PKG_DIR, 'templates/anki_templates.json');
const MEDIA_DIR = path.join(PKG_DIR, 'media');
const PREVIEWS_DIR = path.join(PKG_DIR, 'previews');
const APKG_PATH = path.join(PKG_DIR, 'dist/World-Geography-Ultimate-195-Countries.apkg');
const VERIFY_PY = path.join(PKG_DIR, 'scripts/verify_anki_deck.py');

const dataset = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const templates = JSON.parse(fs.readFileSync(TEMPLATES_PATH, 'utf8'));

test('data/countries-195.json conforms strictly to schema.json and covers all 195 sovereign states', () => {
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(dataset.dataset_id, 'world-geography-anki-deck');
  assert.equal(dataset.version, '1.0.0');
  assert.equal(dataset.count, 195);
  assert.equal(dataset.countries.length, 195);

  const allowedContinents = new Set(schema.$defs.countryRecord.properties.continent.enum);
  const allowedSubregions = new Set(schema.$defs.countryRecord.properties.subregion.enum);
  const requiredKeys = schema.$defs.countryRecord.required;

  const iso2Set = new Set();
  const iso3Set = new Set();
  const contCounts = { Africa: 0, Americas: 0, Asia: 0, Europe: 0, Oceania: 0 };

  for (const c of dataset.countries) {
    for (const k of requiredKeys) {
      assert.ok(Object.prototype.hasOwnProperty.call(c, k), `Missing required field ${k} on ${c.iso2}`);
    }
    assert.match(c.iso2, /^[A-Z]{2}$/);
    assert.match(c.iso3, /^[A-Z]{3}$/);
    assert.ok(!iso2Set.has(c.iso2), `Duplicate iso2: ${c.iso2}`);
    assert.ok(!iso3Set.has(c.iso3), `Duplicate iso3: ${c.iso3}`);
    iso2Set.add(c.iso2);
    iso3Set.add(c.iso3);

    assert.ok(c.name_en.trim().length >= 2, `Empty name_en for ${c.iso2}`);
    assert.ok(c.capital_en.trim().length >= 2, `Empty capital_en for ${c.iso2}`);
    assert.ok(c.name_zh.trim().length >= 1, `Empty name_zh for ${c.iso2}`);
    assert.ok(c.capital_zh.trim().length >= 1, `Empty capital_zh for ${c.iso2}`);

    assert.ok(allowedContinents.has(c.continent), `Invalid continent ${c.continent} for ${c.iso2}`);
    assert.ok(allowedSubregions.has(c.subregion), `Invalid subregion ${c.subregion} for ${c.iso2}`);
    contCounts[c.continent]++;

    assert.match(c.practice_url, /^https:\/\/world-geography\.com\/(africa|americas|asia|europe|oceania)\/$/);
    assert.ok(!c.practice_url.includes('utm_'), `UTM parameter leaked in ${c.practice_url}`);
    assert.equal(c.tags.length, 2);
    assert.match(c.tags[0], /^wg::continent::[A-Za-z0-9_]+$/);
    assert.match(c.tags[1], /^wg::subregion::[A-Za-z0-9_]+$/);
  }

  assert.equal(iso2Set.size, 195);
  assert.equal(iso3Set.size, 195);
  // 193 UN Member States + Vatican City (VA) + Palestine (PS)
  assert.ok(iso2Set.has('VA'), 'Vatican City (VA) must be present');
  assert.ok(iso2Set.has('PS'), 'Palestine (PS) must be present');
  assert.ok(iso2Set.has('NR'), 'Nauru (NR) must be present');
  assert.deepEqual(dataset.continent_counts, contCounts);
  assert.equal(
    dataset.countries.filter((c) => c.un_status === 'UN Member State').length,
    193
  );
  assert.equal(
    dataset.countries.filter((c) => c.un_status === 'UN Permanent Observer State').length,
    2
  );
});

test('all 585 vector SVG media files exist, have explicit viewBox, zero NaN, zero empty paths, and zero spoilers', () => {
  const files = fs.readdirSync(MEDIA_DIR).filter((f) => f.endsWith('.svg'));
  assert.equal(files.length, 585, `Expected 585 SVG files in media/, got ${files.length}`);

  const microstatesRequiringHalo = ['VA', 'MC', 'SM', 'AD', 'LI', 'MT', 'LU', 'SG', 'BH', 'MV', 'NR', 'TV', 'PW', 'MH', 'FM', 'TO', 'WS', 'KI', 'BB', 'LC', 'VC', 'GD', 'DM', 'AG', 'KN', 'MU', 'SC', 'KM', 'CV', 'ST'];

  for (const c of dataset.countries) {
    const trio = [
      { kind: 'flag', name: c.flag_svg },
      { kind: 'silhouette', name: c.silhouette_svg },
      { kind: 'locator', name: c.locator_svg },
    ];
    for (const { kind, name } of trio) {
      const fp = path.join(MEDIA_DIR, name);
      assert.ok(fs.existsSync(fp), `Missing ${kind} SVG: ${name}`);
      const content = fs.readFileSync(fp, 'utf8');
      assert.ok(content.includes('<svg') && content.includes('</svg>'), `Invalid SVG markup in ${name}`);
      assert.match(content, /\bviewBox\s*=\s*"[^"]+"/, `Missing viewBox in ${name}`);
      assert.ok(!content.includes('NaN'), `NaN coordinate in ${name}`);
      assert.ok(!content.includes('undefined'), `undefined token in ${name}`);
      assert.ok(!/d\s*=\s*["']\s*["']/.test(content), `Empty path d="" in ${name}`);
      assert.ok(
        !/https?:\/\/(?!(?:www\.w3\.org|purl\.org|creativecommons\.org|ns\.adobe\.com|sodipodi|inkscape))/i.test(content),
        `External HTTP ref found in ${name}`
      );
      if (kind !== 'flag') {
        assert.ok(!/<text\b/i.test(content), `Spoiler <text> element found in ${name}`);
      }
      if (kind === 'locator' && microstatesRequiringHalo.includes(c.iso2)) {
        assert.ok(
          content.includes('class="locator-halo"'),
          `Microstate/island ${c.iso2} (${c.name_en}) missing locator-halo beacon`
        );
      }
    }
  }
});

test('Anki templates enforce Playable Atlas light/dark support and zero spoilers on Card 1 & Card 3 fronts', () => {
  assert.equal(templates.templates.length, 3);
  assert.ok(templates.css.includes('.nightMode'), 'CSS must support .nightMode');
  assert.ok(templates.css.includes('.night_mode'), 'CSS must support .night_mode');
  assert.ok(templates.css.includes('prefers-color-scheme: dark'), 'CSS must support prefers-color-scheme: dark');
  assert.ok(templates.css.includes('[hidden]'), 'CSS must include [hidden] display:none guard');
  assert.ok(!templates.css.includes('fonts.googleapis.com'), 'Zero remote Google Fonts');

  for (const idx of [0, 2]) {
    const qfmt = templates.templates[idx].qfmt;
    for (const spoiler of ['{{CountryEN}}', '{{CountryZH}}', '{{CapitalEN}}', '{{CapitalZH}}', '{{Continent}}', '{{Subregion}}']) {
      assert.ok(!qfmt.includes(spoiler), `Card ${idx + 1} Front must not contain ${spoiler}`);
    }
  }
  assert.ok(!templates.templates[1].qfmt.includes('{{CapitalEN}}'));
  assert.ok(!templates.templates[1].qfmt.includes('{{CapitalZH}}'));
});

test('dist/World-Geography-Ultimate-195-Countries.apkg passes SQLite/media/spoiler verification and stays under 5 MB', () => {
  assert.ok(fs.existsSync(APKG_PATH), 'Missing built .apkg file');
  const size = fs.statSync(APKG_PATH).size;
  assert.ok(size > 500_000 && size < 5 * 1024 * 1024, `Unexpected .apkg size: ${size} bytes`);

  // Verify PK ZIP magic bytes
  const header = Buffer.alloc(4);
  const fd = fs.openSync(APKG_PATH, 'r');
  fs.readSync(fd, header, 0, 4, 0);
  fs.closeSync(fd);
  assert.equal(header.toString('binary'), 'PK\x03\x04', '.apkg must be a valid ZIP archive');

  const res = spawnSync('python3', [VERIFY_PY, '--skip-network', '--json'], { encoding: 'utf8' });
  assert.equal(res.status, 0, `verify_anki_deck.py failed:\n${res.stdout}\n${res.stderr}`);
  const summary = JSON.parse(res.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.notes, 195);
  assert.equal(summary.cards, 585);
  assert.equal(summary.media_files, 585);
  assert.equal(summary.errors.length, 0);
  assert.equal(summary.unique_urls.length, 5);
});

test('all 6 required 2x Retina preview PNGs exist with valid PNG headers and 2x pixel dimensions', () => {
  const expected = [
    { file: 'card1-map-front-light-desktop.png', minW: 1800, minH: 1520 },
    { file: 'card1-map-back-light-desktop.png', minW: 1800, minH: 1720 },
    { file: 'card1-map-back-dark-desktop.png', minW: 1800, minH: 1720 },
    { file: 'card2-capital-back-dark-mobile.png', minW: 780, minH: 1688 },
    { file: 'card3-flag-silhouette-front-light-mobile.png', minW: 780, minH: 1688 },
    { file: 'card3-flag-silhouette-back-dark-mobile.png', minW: 780, minH: 1688 },
  ];
  for (const { file, minW, minH } of expected) {
    const fp = path.join(PREVIEWS_DIR, file);
    assert.ok(fs.existsSync(fp), `Missing preview PNG: ${file}`);
    const buf = fs.readFileSync(fp);
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `Invalid PNG signature: ${file}`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.ok(width >= minW, `${file} width ${width}px < expected 2x Retina ${minW}px`);
    assert.ok(height >= minH, `${file} height ${height}px < expected 2x Retina ${minH}px`);
  }
});

test('manifest.json and README.md are clean with zero ?utm_ tracking parameters', () => {
  assert.equal(manifest.id, 'world-geography-anki-deck');
  assert.equal(manifest.version, '1.0.0');
  assert.equal(manifest.counts.countries, 195);
  assert.equal(manifest.counts.cards, 585);
  assert.equal(manifest.counts.media_svgs, 585);
  assert.equal(manifest.counts.previews, 6);

  const readme = fs.readFileSync(path.join(PKG_DIR, 'README.md'), 'utf8');
  assert.ok(!readme.includes('utm_'), 'README.md must not contain utm_ parameters');
  assert.ok(!JSON.stringify(manifest).includes('utm_'), 'manifest.json must not contain utm_ parameters');
});
