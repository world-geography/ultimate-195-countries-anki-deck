import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.resolve(__dirname, '..');

const MANIFEST_PATH = path.join(PKG_DIR, 'manifest.json');
const TEMPLATES_V2_PATH = path.join(PKG_DIR, 'templates/anki_templates_v2.json');
const APKG_V1_PATH = path.join(PKG_DIR, 'dist/World-Geography-Ultimate-195-Countries.apkg');
const APKG_V2_PATH = path.join(PKG_DIR, 'dist/World-Geography-Ultimate-195-Countries-v2.apkg');
const VERIFY_V2_PY = path.join(PKG_DIR, 'scripts/verify_anki_v2.py');
const AUDIO_MANIFEST_PATH = path.join(PKG_DIR, 'data/pronunciations-manifest.json');
const LEXICON_PATH = path.join(PKG_DIR, 'data/pronunciation-lexicon.json');

const pkgManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const templatesV2 = JSON.parse(fs.readFileSync(TEMPLATES_V2_PATH, 'utf8'));

test('v1 .apkg remains intact alongside v2 .apkg for backward compatibility and SHA-256 matches manifest', () => {
  assert.ok(fs.existsSync(APKG_V1_PATH), 'v1 .apkg must stay preserved');
  assert.ok(fs.existsSync(APKG_V2_PATH), 'v2 .apkg must exist');

  const shaV1 = crypto.createHash('sha256').update(fs.readFileSync(APKG_V1_PATH)).digest('hex');
  const shaV2 = crypto.createHash('sha256').update(fs.readFileSync(APKG_V2_PATH)).digest('hex');
  assert.equal(shaV1, pkgManifest.deck.sha256, 'v1 .apkg SHA-256 mismatch');
  assert.equal(shaV2, pkgManifest.v2.sha256, 'v2 .apkg SHA-256 mismatch');
});

test('Anki v2 templates enforce strict anti-spoiler audio & text rules on all 3 fronts', () => {
  assert.equal(templatesV2.templates.length, 3);
  assert.ok(templatesV2.fields.includes('CountryAudio'));
  assert.ok(templatesV2.fields.includes('CapitalAudio'));
  assert.ok(templatesV2.css.includes('.nightMode'));
  assert.ok(templatesV2.css.includes('.night_mode'));
  assert.ok(templatesV2.css.includes('prefers-color-scheme: dark'));
  assert.ok(templatesV2.css.includes('[hidden]'));
  assert.ok(!templatesV2.css.includes('fonts.googleapis.com'));
  assert.ok(!templatesV2.css.includes('utm_'));

  // Card 1 (Map -> Country) & Card 3 (Flag/Silhouette -> Country): ZERO audio or text spoilers on Front
  for (const idx of [0, 2]) {
    const qfmt = templatesV2.templates[idx].qfmt;
    for (const forbidden of [
      'CountryAudio',
      'CapitalAudio',
      '[sound:',
      '{{CountryEN}}',
      '{{CountryZH}}',
      '{{CapitalEN}}',
      '{{CapitalZH}}',
      '{{Continent}}',
      '{{Subregion}}',
    ]) {
      assert.ok(!qfmt.includes(forbidden), `Card ${idx + 1} Front must not contain ${forbidden}`);
    }
    const afmt = templatesV2.templates[idx].afmt;
    assert.ok(afmt.includes('{{CountryAudio}}'), `Card ${idx + 1} Back must include {{CountryAudio}}`);
    assert.ok(afmt.includes('{{CapitalAudio}}'), `Card ${idx + 1} Back must include {{CapitalAudio}}`);
  }

  // Card 2 (Country -> Capital): ONLY CountryAudio on Front, ZERO CapitalAudio / Capital text on Front
  const c2q = templatesV2.templates[1].qfmt;
  assert.ok(c2q.includes('{{CountryAudio}}'), 'Card 2 Front must include {{CountryAudio}}');
  for (const forbidden of ['CapitalAudio', '[sound:', '{{CapitalEN}}', '{{CapitalZH}}', '{{Continent}}', '{{Subregion}}']) {
    assert.ok(!c2q.includes(forbidden), `Card 2 Front must not contain ${forbidden}`);
  }
  assert.ok(templatesV2.templates[1].afmt.includes('{{CapitalAudio}}'), 'Card 2 Back must include {{CapitalAudio}}');
});

test('dist/World-Geography-Ultimate-195-Countries-v2.apkg passes full SQLite, 975-media, anti-spoiler & <= 12 MB verification', () => {
  const size = fs.statSync(APKG_V2_PATH).size;
  assert.ok(size > 1_000_000 && size <= 12 * 1024 * 1024, `Unexpected v2 .apkg size: ${size} bytes`);

  const header = Buffer.alloc(4);
  const fd = fs.openSync(APKG_V2_PATH, 'r');
  fs.readSync(fd, header, 0, 4, 0);
  fs.closeSync(fd);
  assert.equal(header.toString('binary'), 'PK\x03\x04', 'v2 .apkg must be a valid ZIP archive');

  const res = spawnSync('python3', [VERIFY_V2_PY, '--skip-network', '--json'], { encoding: 'utf8' });
  assert.equal(res.status, 0, `verify_anki_v2.py failed:\n${res.stdout}\n${res.stderr}`);
  const summary = JSON.parse(res.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.notes, 195);
  assert.equal(summary.cards, 585);
  assert.equal(summary.templates, 3);
  assert.equal(summary.media_files, 975);
  assert.equal(summary.media_svgs, 585);
  assert.equal(summary.media_mp3s, 390);
  assert.equal(summary.anti_spoiler_verified, true);
  assert.equal(summary.errors.length, 0);
  assert.equal(summary.unique_urls.length, 5);
});

test('v2 pronunciation manifest & IPA lexicon align with 390 clips and 123 curated overrides', () => {
  const audioManifest = JSON.parse(fs.readFileSync(AUDIO_MANIFEST_PATH, 'utf8'));
  const lexicon = JSON.parse(fs.readFileSync(LEXICON_PATH, 'utf8'));
  assert.equal(audioManifest.stats.totalClips, 390);
  assert.equal(audioManifest.stats.countryClips, 195);
  assert.equal(audioManifest.stats.capitalClips, 195);
  assert.equal(audioManifest.entries.length, 390);
  assert.equal(lexicon.entries.length, 123);
});
