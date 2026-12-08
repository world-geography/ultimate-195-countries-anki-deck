#!/usr/bin/env node
/**
 * Render 6 exact 2x Retina (deviceScaleFactor: 2) Anki card previews into `previews/`
 * directly from `templates/anki_templates.json`, `data/countries-195.json`, and `media/*.svg`.
 *
 * Uses local Google Chrome headless + native Node.js v24 WebSocket CDP (zero npm deps).
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.resolve(__dirname, '..');
const DATA_PATH = path.join(PKG_DIR, 'data/countries-195.json');
const TPL_PATH = path.join(PKG_DIR, 'templates/anki_templates.json');
const MEDIA_DIR = path.join(PKG_DIR, 'media');
const PREVIEWS_DIR = path.join(PKG_DIR, 'previews');

const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const dataset = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
const tplCfg = JSON.parse(fs.readFileSync(TPL_PATH, 'utf8'));
const byIso2 = new Map(dataset.countries.map((c) => [c.iso2, c]));

fs.mkdirSync(PREVIEWS_DIR, { recursive: true });

function renderTemplate(rawHtml, country) {
  const fields = {
    ISO2: country.iso2,
    ISO3: country.iso3,
    CountryEN: country.name_en,
    CountryZH: country.name_zh,
    CapitalEN: country.capital_en,
    CapitalZH: country.capital_zh,
    Continent: country.continent,
    Subregion: country.subregion,
    PracticeURL: country.practice_url,
    FlagSVG: `<img src="/media/${country.flag_svg}" alt="National flag">`,
    SilhouetteSVG: `<img src="/media/${country.silhouette_svg}" alt="Country silhouette">`,
    LocatorSVG: `<img src="/media/${country.locator_svg}" alt="Regional locator map">`,
  };
  let html = rawHtml;
  for (const [k, v] of Object.entries(fields)) {
    html = html.replaceAll(`{{${k}}}`, v);
  }
  return html;
}

function buildPageHtml(cardHtml, { dark }) {
  const rootClass = dark ? 'nightMode night_mode' : 'lightMode light_mode';
  const bodyClass = dark ? 'card nightMode night_mode' : 'card lightMode light_mode';
  return `<!doctype html>
<html lang="en" class="${rootClass}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>${tplCfg.css}</style>
</head>
<body class="${bodyClass}">
${cardHtml}
</body>
</html>`;
}

const PREVIEW_SPECS = [
  {
    file: 'card1-map-front-light-desktop.png',
    iso2: 'JP',
    templateIdx: 0,
    side: 'qfmt',
    dark: false,
    width: 900,
    height: 760,
    mobile: false,
  },
  {
    file: 'card1-map-back-light-desktop.png',
    iso2: 'JP',
    templateIdx: 0,
    side: 'afmt',
    dark: false,
    width: 900,
    height: 860,
    mobile: false,
  },
  {
    file: 'card1-map-back-dark-desktop.png',
    iso2: 'VA',
    templateIdx: 0,
    side: 'afmt',
    dark: true,
    width: 900,
    height: 860,
    mobile: false,
  },
  {
    file: 'card2-capital-back-dark-mobile.png',
    iso2: 'BR',
    templateIdx: 1,
    side: 'afmt',
    dark: true,
    width: 390,
    height: 844,
    mobile: true,
  },
  {
    file: 'card3-flag-silhouette-front-light-mobile.png',
    iso2: 'IT',
    templateIdx: 2,
    side: 'qfmt',
    dark: false,
    width: 390,
    height: 844,
    mobile: true,
  },
  {
    file: 'card3-flag-silhouette-back-dark-mobile.png',
    iso2: 'IT',
    templateIdx: 2,
    side: 'afmt',
    dark: true,
    width: 390,
    height: 844,
    mobile: true,
  },
];

// Serve HTML previews and local SVGs on an ephemeral loopback HTTP server
const pages = new Map();
for (const spec of PREVIEW_SPECS) {
  const country = byIso2.get(spec.iso2);
  if (!country) throw new Error(`Country not found: ${spec.iso2}`);
  const tpl = tplCfg.templates[spec.templateIdx];
  const cardHtml = renderTemplate(tpl[spec.side], country);
  pages.set(`/${spec.file}.html`, buildPageHtml(cardHtml, { dark: spec.dark }));
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (pages.has(urlPath)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(pages.get(urlPath));
    return;
  }
  if (urlPath.startsWith('/media/')) {
    const baseName = path.basename(urlPath);
    const fp = path.join(MEDIA_DIR, baseName);
    if (fs.existsSync(fp)) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      res.end(fs.readFileSync(fp));
      return;
    }
  }
  res.writeHead(404);
  res.end('Not found');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

// Launch headless Chrome with ephemeral debugging port
const userDataDir = `/tmp/wg-anki-chrome-${process.pid}`;
fs.mkdirSync(userDataDir, { recursive: true });

const chrome = spawn(
  CHROME_BIN,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] }
);

let wsUrl = '';
await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools WS')), 15000);
  const onData = (chunk) => {
    const text = chunk.toString('utf8');
    const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) {
      wsUrl = m[1];
      clearTimeout(timeout);
      resolve();
    }
  };
  chrome.stderr.on('data', onData);
  chrome.stdout.on('data', onData);
  chrome.on('exit', (code) => {
    clearTimeout(timeout);
    reject(new Error(`Chrome exited early with code ${code}`));
  });
});

// Find page target WebSocket URL
const debugHost = new URL(wsUrl).host;
const targetsResp = await fetch(`http://${debugHost}/json/list`);
const targets = await targetsResp.json();
const pageTarget = targets.find((t) => t.type === 'page') || targets[0];

const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});

let msgId = 0;
const pending = new Map();
const eventListeners = new Map();

ws.addEventListener('message', (ev) => {
  const data = JSON.parse(ev.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(JSON.stringify(data.error)));
    else resolve(data.result);
  } else if (data.method && eventListeners.has(data.method)) {
    for (const fn of eventListeners.get(data.method)) fn(data.params);
  }
});

function cdp(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

function waitForEvent(method) {
  return new Promise((resolve) => {
    if (!eventListeners.has(method)) eventListeners.set(method, []);
    const list = eventListeners.get(method);
    const handler = (params) => {
      const idx = list.indexOf(handler);
      if (idx !== -1) list.splice(idx, 1);
      resolve(params);
    };
    list.push(handler);
  });
}

try {
  await cdp('Page.enable');
  await cdp('Runtime.enable');

  for (const spec of PREVIEW_SPECS) {
    await cdp('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: spec.dark ? 'dark' : 'light' }],
    });
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: spec.width,
      height: spec.height,
      deviceScaleFactor: 2,
      mobile: spec.mobile,
    });

    const loaded = waitForEvent('Page.loadEventFired');
    await cdp('Page.navigate', { url: `${baseUrl}/${spec.file}.html` });
    await loaded;

    // Wait for all SVG images to finish loading & measure layout integrity
    const metricsRes = await cdp('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        const imgs = Array.from(document.querySelectorAll('img'));
        await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; })));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src);
        const scrollW = document.documentElement.scrollWidth;
        const clientW = document.documentElement.clientWidth;
        const scrollH = document.documentElement.scrollHeight;
        return { imgCount: imgs.length, broken, scrollW, clientW, scrollH };
      })()`,
    });
    const m = metricsRes.result.value;
    if (m.broken.length > 0) {
      throw new Error(`Broken images in ${spec.file}: ${m.broken.join(', ')}`);
    }

    // If card content is taller than initial viewport height on mobile/desktop back cards,
    // capture the full card height cleanly so zero bottom CTA is ever cropped.
    const captureHeight = Math.max(spec.height, m.scrollH);
    if (captureHeight > spec.height) {
      await cdp('Emulation.setDeviceMetricsOverride', {
        width: spec.width,
        height: captureHeight,
        deviceScaleFactor: 2,
        mobile: spec.mobile,
      });
    }

    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(PREVIEWS_DIR, spec.file);
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));

    const overflow = m.scrollW > m.clientW;
    console.log(
      `Rendered ${spec.file} (${spec.width}x${captureHeight} @2x => ${spec.width * 2}x${captureHeight * 2}px, imgs=${m.imgCount}, overflow=${overflow})`
    );
    if (overflow) {
      throw new Error(`Horizontal overflow detected in ${spec.file}: scrollW=${m.scrollW} > clientW=${m.clientW}`);
    }
  }
} finally {
  ws.close();
  chrome.kill('SIGKILL');
  server.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}
