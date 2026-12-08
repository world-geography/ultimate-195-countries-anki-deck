#!/usr/bin/env node
/**
 * Generate authoritative 195-country dataset (`data/countries-195.json`)
 * and 585 crisp pure-vector SVG assets (`media/wg-{flag,silhouette,locator}-<iso2>.svg`)
 * for datasets/world-geography-anki-deck@1.0.0.
 *
 * Strictly READ-ONLY against /Users/masonzhang/Documents/GitHub/map-quiz-game.com/.
 * Zero external npm dependencies (pure Node.js ESM).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(PKG_DIR, '..', '..');
const SOURCE_SITE_DIR = '/Users/masonzhang/Documents/GitHub/map-quiz-game.com';
const ATLAS193_PATH = path.join(REPO_ROOT, 'datasets/world-geo-atlas-pack/data/country-mnemonic-facts-193.json');

const DATA_DIR = path.join(PKG_DIR, 'data');
const MEDIA_DIR = path.join(PKG_DIR, 'media');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// 1. Authoritative continent / subregion / observer metadata
// ---------------------------------------------------------------------------
const CONTINENT_META = {
  africa: {
    en: 'Africa',
    zh: '非洲',
    practice_url: 'https://world-geography.com/africa/',
    map_quiz_url: 'https://world-geography.com/africa-map-quiz/',
    capitals_quiz_url: 'https://world-geography.com/africa-capitals-quiz/',
    flags_quiz_url: 'https://world-geography.com/africa-flags-quiz/',
  },
  americas: {
    en: 'Americas',
    zh: '美洲',
    practice_url: 'https://world-geography.com/americas/',
    map_quiz_url: 'https://world-geography.com/americas-map-quiz/',
    capitals_quiz_url: 'https://world-geography.com/americas-capitals-quiz/',
    flags_quiz_url: 'https://world-geography.com/americas-flags-quiz/',
  },
  asia: {
    en: 'Asia',
    zh: '亚洲',
    practice_url: 'https://world-geography.com/asia/',
    map_quiz_url: 'https://world-geography.com/asia-map-quiz/',
    capitals_quiz_url: 'https://world-geography.com/asia-capitals-quiz/',
    flags_quiz_url: 'https://world-geography.com/asia-flags-quiz/',
  },
  europe: {
    en: 'Europe',
    zh: '欧洲',
    practice_url: 'https://world-geography.com/europe/',
    map_quiz_url: 'https://world-geography.com/europe-map-quiz/',
    capitals_quiz_url: 'https://world-geography.com/europe-capitals-quiz/',
    flags_quiz_url: 'https://world-geography.com/europe-flags-quiz/',
  },
  oceania: {
    en: 'Oceania',
    zh: '大洋洲',
    practice_url: 'https://world-geography.com/oceania/',
    map_quiz_url: 'https://world-geography.com/oceania-map-quiz/',
    capitals_quiz_url: 'https://world-geography.com/oceania-capitals-quiz/',
    flags_quiz_url: 'https://world-geography.com/oceania-flags-quiz/',
  },
};

const SUBREGION_ZH = {
  'Australia and New Zealand': '澳大利亚与新西兰',
  'Caribbean': '加勒比地区',
  'Central America': '中美洲',
  'Central Asia': '中亚',
  'Eastern Africa': '东非',
  'Eastern Asia': '东亚',
  'Eastern Europe': '东欧',
  'Melanesia': '美拉尼西亚',
  'Micronesia': '密克罗尼西亚',
  'Middle Africa': '中非',
  'Northern Africa': '北非',
  'Northern America': '北美洲',
  'Northern Europe': '北欧',
  'Polynesia': '波利尼西亚',
  'South America': '南美洲',
  'Southeast Asia': '东南亚',
  'Southern Africa': '南部非洲',
  'Southern Asia': '南亚',
  'Southern Europe': '南欧',
  'Western Africa': '西非',
  'Western Asia': '西亚',
  'Western Europe': '西欧',
};

// UN M49 subregion normalization for European & North American countries
const UN_M49_SUBREGION_OVERRIDE = {
  AUT: 'Western Europe',
  CZE: 'Eastern Europe',
  HUN: 'Eastern Europe',
  POL: 'Eastern Europe',
  SVK: 'Eastern Europe',
  SVN: 'Southern Europe',
  ALB: 'Southern Europe',
  BIH: 'Southern Europe',
  HRV: 'Southern Europe',
  MNE: 'Southern Europe',
  MKD: 'Southern Europe',
  SRB: 'Southern Europe',
  BGR: 'Eastern Europe',
  ROU: 'Eastern Europe',
  CAN: 'Northern America',
  USA: 'Northern America',
  MEX: 'Central America',
  VAT: 'Southern Europe',
  PSE: 'Western Asia',
};

// Clean display name overrides (match internationally accepted short sovereign names)
const NAME_EN_OVERRIDE = {
  SRB: 'Serbia',
};

const NAME_ZH_OVERRIDE = {
  COD: '刚果（金）',
  COG: '刚果（布）',
};

// Two UN Permanent Observer States added to the 193 UN Member States => 195 sovereign states
const OBSERVER_STATES = [
  {
    iso2: 'VA',
    iso3: 'VAT',
    name_en: 'Vatican City',
    name_zh: '梵蒂冈',
    capital_en: 'Vatican City',
    capital_zh: '梵蒂冈城',
    continentSlug: 'europe',
    subregion: 'Southern Europe',
    un_status: 'UN Permanent Observer State',
  },
  {
    iso2: 'PS',
    iso3: 'PSE',
    name_en: 'Palestine',
    name_zh: '巴勒斯坦',
    capital_en: 'East Jerusalem (proclaimed), Ramallah (administrative)',
    capital_zh: '东耶路撒冷（宣称）、拉姆安拉（行政中心）',
    continentSlug: 'asia',
    subregion: 'Western Asia',
    un_status: 'UN Permanent Observer State',
  },
];

// ---------------------------------------------------------------------------
// 2. Load read-only authoritative sources
// ---------------------------------------------------------------------------
const list193 = JSON.parse(
  fs.readFileSync(path.join(SOURCE_SITE_DIR, 'src/app/features/list-of-countries/countries.json'), 'utf8')
);
const atlas193 = JSON.parse(fs.readFileSync(ATLAS193_PATH, 'utf8'));
const capsRaw = JSON.parse(fs.readFileSync(path.join(SOURCE_SITE_DIR, 'public/data/capitals.json'), 'utf8')).capitals;

const worldGameGeo = JSON.parse(
  fs.readFileSync(path.join(SOURCE_SITE_DIR, 'public/data/regions/world-game.geojson'), 'utf8')
);
const countriesHighGeo = JSON.parse(
  fs.readFileSync(path.join(SOURCE_SITE_DIR, 'public/data/countries.geojson'), 'utf8')
);

const atlasByIso3 = new Map(atlas193.countries.map((c) => [c.iso3, c]));

// Build ISO3 -> GeoJSON feature maps (fixing Natural Earth's -99 quirk for FRA and NOR)
function extractIso3(props) {
  const raw = props?.['ISO3166-1-Alpha-3'] || props?.ISO_A3 || props?.ADM0_A3 || '';
  if (raw && raw !== '-99') return String(raw).toUpperCase();
  const nm = String(props?.name || props?.ADMIN || '').trim();
  if (nm === 'France') return 'FRA';
  if (nm === 'Norway') return 'NOR';
  if (nm === 'Kosovo') return 'XKX';
  if (nm === 'Somaliland') return 'XS1';
  return '';
}

function countGeoPoints(geom) {
  if (!geom || !geom.coordinates) return 0;
  let n = 0;
  const walk = (arr) => {
    if (typeof arr[0] === 'number') n++;
    else for (const child of arr) walk(child);
  };
  walk(geom.coordinates);
  return n;
}

const wgFeaturesByIso3 = new Map();
const allContextFeatures = [];
for (const f of worldGameGeo.features) {
  if (!f.geometry) continue;
  const iso3 = extractIso3(f.properties);
  allContextFeatures.push({ iso3, name: f.properties?.name || '', geometry: f.geometry });
  if (iso3) wgFeaturesByIso3.set(iso3, f);
}

const highFeaturesByIso3 = new Map();
for (const f of countriesHighGeo.features) {
  if (!f.geometry) continue;
  const iso3 = extractIso3(f.properties);
  if (iso3) highFeaturesByIso3.set(iso3, f);
}

// ---------------------------------------------------------------------------
// 3. Geometry & Cartographic Projection Utilities (Pure Math, Zero Deps)
// ---------------------------------------------------------------------------
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function normalizeLonDelta(lon, centerLon) {
  let d = lon - centerLon;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

function unwrapRingAround(ring, centerLon) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const lon = centerLon + normalizeLonDelta(ring[i][0], centerLon);
    out.push([lon, ring[i][1]]);
  }
  return out;
}

function getPolygons(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  return [];
}

function ringCentroidAndArea(ring) {
  // Spherical/planar weighted centroid on [lon, lat]
  let area = 0;
  let cx = 0;
  let cy = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-10) {
    let sx = 0, sy = 0;
    for (const [x, y] of ring) { sx += x; sy += y; }
    return { area: 1e-8, cx: sx / Math.max(1, n), cy: sy / Math.max(1, n) };
  }
  return { area: Math.abs(area), cx: cx / (6 * area), cy: cy / (6 * area) };
}

function ringBbox(ring) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

// Metropolitan / homeland polygon filters for clean, iconic silhouettes
// (Prevents far-flung overseas territories like French Guiana or Bouvet Island from shrinking the homeland to a speck)
const SILHOUETTE_HOMELAND_FILTER = {
  FRA: (cx, cy) => cx >= -6 && cx <= 10.5 && cy >= 41 && cy <= 51.6,
  NOR: (cx, cy) => cx >= 3.5 && cx <= 32 && cy >= 57.5 && cy <= 71.5,
  NLD: (cx, cy) => cx >= 3 && cx <= 7.5 && cy >= 50.5 && cy <= 53.8,
  ZAF: (cx, cy) => cy >= -35.5,
  AUS: (cx, cy) => cx >= 112 && cx <= 155 && cy >= -44.5 && cy <= -9,
  NZL: (cx, cy) => cx >= 165.5 && cx <= 179.5 && cy >= -47.8 && cy <= -33.8,
  CHL: (cx, cy) => cx >= -77,
  ECU: (cx, cy) => cx >= -82,
  PRT: (cx, cy) => cx >= -10.5 && cy >= 36.5,
  ESP: (cx, cy) => cx >= -10 && cy >= 35.5,
  JPN: (cx, cy) => cx <= 147,
  USA: (cx, cy) => {
    // Contiguous 48 + Alaska (mainland + main Aleutians east of -170°) + Hawaii
    const isLower48 = cx >= -126 && cx <= -66 && cy >= 24 && cy <= 50;
    const isAlaska = cx >= -170 && cx <= -129 && cy >= 51 && cy <= 72;
    const isHawaii = cx >= -161 && cx <= -154 && cy >= 18.5 && cy <= 22.5;
    return isLower48 || isAlaska || isHawaii;
  },
  GBR: (cx, cy) => cx >= -9 && cx <= 2.5 && cy >= 49.5 && cy <= 61.2,
  DNK: (cx, cy) => cx >= 7.5 && cx <= 15.6 && cy >= 54.4 && cy <= 58,
  YEM: (cx, cy) => cx >= 41 && cx <= 55 && cy >= 12 && cy <= 19.5,
  OMN: (cx, cy) => cx >= 51 && cx <= 60.5 && cy >= 16 && cy <= 26.8,
  BRA: (cx, cy) => cx >= -75 && cx <= -34 && cy >= -34.5 && cy <= 6,
  COL: (cx, cy) => cx >= -79.5 && cx <= -66.5 && cy >= -4.5 && cy <= 13,
  CRI: (cx, cy) => cx >= -86.5 && cx <= -82 && cy >= 7.8 && cy <= 11.5,
  IND: (cx, cy) => cx >= 67.5 && cx <= 98 && cy >= 6 && cy <= 36,
};

// Same homeland centroid filter for locator map target centroid / halo placement
const LOCATOR_HOMELAND_FILTER = {
  FRA: SILHOUETTE_HOMELAND_FILTER.FRA,
  NOR: SILHOUETTE_HOMELAND_FILTER.NOR,
  NLD: SILHOUETTE_HOMELAND_FILTER.NLD,
  ZAF: SILHOUETTE_HOMELAND_FILTER.ZAF,
  AUS: SILHOUETTE_HOMELAND_FILTER.AUS,
  NZL: SILHOUETTE_HOMELAND_FILTER.NZL,
  CHL: SILHOUETTE_HOMELAND_FILTER.CHL,
  ECU: SILHOUETTE_HOMELAND_FILTER.ECU,
  PRT: SILHOUETTE_HOMELAND_FILTER.PRT,
  ESP: SILHOUETTE_HOMELAND_FILTER.ESP,
  JPN: SILHOUETTE_HOMELAND_FILTER.JPN,
  GBR: SILHOUETTE_HOMELAND_FILTER.GBR,
};

function filterPolygons(polys, filterFn) {
  if (!filterFn) return polys;
  const kept = polys.filter((poly) => {
    const { cx, cy } = ringCentroidAndArea(poly[0]);
    return filterFn(cx, cy);
  });
  return kept.length > 0 ? kept : polys;
}

// Compute circular area-weighted mean center (antimeridian-safe!)
function computeSphericalCenter(polys) {
  let sumSinLon = 0, sumCosLon = 0, sumLat = 0, sumW = 0;
  for (const poly of polys) {
    const outer = poly[0];
    // Handle rings that might cross 180 by using sin/cos per vertex weighted by ring area
    const { area } = ringCentroidAndArea(outer);
    const w = Math.max(area, 1e-6);
    let rSin = 0, rCos = 0, rLat = 0;
    for (const [lon, lat] of outer) {
      const r = lon * DEG2RAD;
      rSin += Math.sin(r);
      rCos += Math.cos(r);
      rLat += lat;
    }
    const n = outer.length || 1;
    const mLon = Math.atan2(rSin / n, rCos / n);
    sumSinLon += Math.sin(mLon) * w;
    sumCosLon += Math.cos(mLon) * w;
    sumLat += (rLat / n) * w;
    sumW += w;
  }
  const lon0 = Math.atan2(sumSinLon, sumCosLon) * RAD2DEG;
  const lat0 = sumLat / Math.max(sumW, 1e-9);
  return [lon0, lat0];
}

// Lambert Azimuthal Equal-Area (LAEA) projection centered at (lon0, lat0)
// Equal-area, conformal at center, smoothly handles high latitudes and ±180° antimeridian!
function projectLAEA(lon, lat, lon0, lat0) {
  const phi = lat * DEG2RAD;
  const phi0 = lat0 * DEG2RAD;
  const dLambda = normalizeLonDelta(lon, lon0) * DEG2RAD;

  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinPhi0 = Math.sin(phi0);
  const cosPhi0 = Math.cos(phi0);
  const cosDL = Math.cos(dLambda);
  const sinDL = Math.sin(dLambda);

  const denom = 1 + sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosDL;
  const k = denom > 1e-9 ? Math.sqrt(2 / denom) : 1;
  const x = k * cosPhi * sinDL;
  const y = -k * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosDL); // SVG Y increases downward
  return [x, y];
}

// Douglas-Peucker line simplification in 2D screen coordinates
function simplifyDP(pts, tolerance) {
  if (pts.length <= 3 || tolerance <= 0) return pts;
  const sqTol = tolerance * tolerance;

  function sqSegDist(p, a, b) {
    let x = a[0], y = a[1];
    let dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; }
      else if (t > 0) { x += dx * t; y += dy * t; }
    }
    dx = p[0] - x;
    dy = p[1] - y;
    return dx * dx + dy * dy;
  }

  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop();
    let maxSq = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(pts[i], pts[first], pts[last]);
      if (d > maxSq) {
        maxSq = d;
        index = i;
      }
    }
    if (maxSq > sqTol && index !== -1) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  const res = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) res.push(pts[i]);
  }
  return res.length >= 3 ? res : pts.slice(0, 3);
}

function fmt1(n) {
  const v = Math.round(n * 10) / 10;
  return Object.is(v, -0) ? '0' : String(v);
}

function ringToPathD(pts, intRound = false) {
  if (!pts || pts.length < 3) return '';
  const f = intRound ? (n) => String(Math.round(n)) : fmt1;
  const eps = intRound ? 0.5 : 0.05;
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    if (Math.abs(cur[0] - prev[0]) < eps && Math.abs(cur[1] - prev[1]) < eps) continue;
    d += `L${f(cur[0])},${f(cur[1])}`;
  }
  return d + 'Z';
}

// ---------------------------------------------------------------------------
// 4. Flag SVG Normalizer (explicit viewBox, clean XML, zero external refs)
// ---------------------------------------------------------------------------
function normalizeFlagSvg(iso2Lower) {
  const srcPath = path.join(SOURCE_SITE_DIR, 'public/flags', `${iso2Lower}.svg`);
  let svg = fs.readFileSync(srcPath, 'utf8').trim();

  // Strip XML declaration & comments
  svg = svg.replace(/<\?xml[\s\S]*?\?>/gi, '').replace(/<!--[\s\S]*?-->/g, '').trim();

  // Inspect opening <svg ...> tag
  const openMatch = svg.match(/^<svg\b([^>]*)>/i);
  if (!openMatch) {
    throw new Error(`Invalid SVG header in ${srcPath}`);
  }
  let attrs = openMatch[1];

  if (!/\bxmlns\s*=/i.test(attrs)) {
    attrs = ` xmlns="http://www.w3.org/2000/svg"${attrs}`;
  }

  if (!/\bviewBox\s*=/i.test(attrs)) {
    const wMatch = attrs.match(/\bwidth\s*=\s*["']\s*([0-9.]+(?:[eE][+-]?[0-9]+)?)(?:px)?\s*["']/i);
    const hMatch = attrs.match(/\bheight\s*=\s*["']\s*([0-9.]+(?:[eE][+-]?[0-9]+)?)(?:px)?\s*["']/i);
    if (!wMatch || !hMatch) {
      throw new Error(`Cannot infer viewBox for ${srcPath}: ${attrs}`);
    }
    const w = parseFloat(wMatch[1]);
    const h = parseFloat(hMatch[1]);
    attrs += ` viewBox="0 0 ${w} ${h}"`;
  }

  // Ensure clean aspect scaling
  if (!/\bpreserveAspectRatio\s*=/i.test(attrs)) {
    attrs += ' preserveAspectRatio="xMidYMid meet"';
  }

  svg = `<svg${attrs}>` + svg.slice(openMatch[0].length);

  // Strip external non-standard namespaces/metadata blocks if any
  svg = svg.replace(/<metadata[\s\S]*?<\/metadata>/gi, '');

  return svg;
}

// ---------------------------------------------------------------------------
// 5. Silhouette SVG Generator (360 x 280, LAEA centered, antimeridian-safe)
// ---------------------------------------------------------------------------
function generateSilhouetteSvg(iso3) {
  const wgFeat = wgFeaturesByIso3.get(iso3);
  const hiFeat = highFeaturesByIso3.get(iso3);
  if (!wgFeat && !hiFeat) {
    throw new Error(`No geometry found for silhouette: ${iso3}`);
  }
  // Prefer higher-resolution polygon for small island states where world-game is coarser
  const wgPts = countGeoPoints(wgFeat?.geometry);
  const hiPts = countGeoPoints(hiFeat?.geometry);
  const useFeat = (wgPts < 110 && hiPts > wgPts) ? hiFeat : (wgFeat || hiFeat);

  let polys = getPolygons(useFeat.geometry);
  polys = filterPolygons(polys, SILHOUETTE_HOMELAND_FILTER[iso3]);

  // Compute spherical center
  const [lon0, lat0] = computeSphericalCenter(polys);

  // Project every ring using LAEA centered at (lon0, lat0)
  const projectedPolys = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

  for (const poly of polys) {
    const rings = [];
    for (const ring of poly) {
      const proj = ring.map(([lon, lat]) => projectLAEA(lon, lat, lon0, lat0));
      for (const [x, y] of proj) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      rings.push(proj);
    }
    projectedPolys.push(rings);
  }

  const W = 360;
  const H = 280;
  const PAD = 26;
  const spanX = Math.max(maxX - minX, 1e-7);
  const spanY = Math.max(maxY - minY, 1e-7);
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  const offsetX = (W - spanX * scale) / 2 - minX * scale;
  const offsetY = (H - spanY * scale) / 2 - minY * scale;

  // Build SVG path segments; track total screen area so tiny scattered atolls get slightly bolder stroke
  let totalScreenArea = 0;
  const pathParts = [];

  for (const poly of projectedPolys) {
    const outerScreen = poly[0].map(([x, y]) => [x * scale + offsetX, y * scale + offsetY]);
    const outerSimp = simplifyDP(outerScreen, 0.55);
    const { area } = ringCentroidAndArea(outerSimp);
    // Drop microscopic invisible sub-pixel artifacts on large multi-island states only when total polygons > 15
    if (projectedPolys.length > 18 && area < 0.35) continue;
    totalScreenArea += area;
    const dOuter = ringToPathD(outerSimp);
    if (!dOuter) continue;
    let dPoly = dOuter;
    for (let h = 1; h < poly.length; h++) {
      const holeScreen = poly[h].map(([x, y]) => [x * scale + offsetX, y * scale + offsetY]);
      const holeSimp = simplifyDP(holeScreen, 0.55);
      const dHole = ringToPathD(holeSimp);
      if (dHole) dPoly += ' ' + dHole;
    }
    pathParts.push(dPoly);
  }

  // Fallback if every polygon was filtered out (never happens, defensive guard)
  if (pathParts.length === 0) {
    for (const poly of projectedPolys) {
      const outerScreen = poly[0].map(([x, y]) => [x * scale + offsetX, y * scale + offsetY]);
      const dOuter = ringToPathD(outerScreen);
      if (dOuter) pathParts.push(dOuter);
    }
  }

  // Scattered archipelago (like Kiribati, Maldives, Marshall Islands, Seychelles) has small total fill area vs canvas
  const isArchipelago = totalScreenArea < 1600;
  const strokeWidth = isArchipelago ? '2.1' : '1.45';

  // Subtle museum atlas grid lines + crisp teal-emerald silhouette that looks luminous on both Light & Dark cards
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">`,
    `<g stroke="#0F766E" stroke-opacity="0.11" stroke-width="0.75" fill="none">`,
    `<line x1="0" y1="70" x2="${W}" y2="70"/>`,
    `<line x1="0" y1="140" x2="${W}" y2="140"/>`,
    `<line x1="0" y1="210" x2="${W}" y2="210"/>`,
    `<line x1="90" y1="0" x2="90" y2="${H}"/>`,
    `<line x1="180" y1="0" x2="180" y2="${H}"/>`,
    `<line x1="270" y1="0" x2="270" y2="${H}"/>`,
    `</g>`,
    `<path fill="#0F766E" fill-opacity="0.92" stroke="#14B8A6" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd" d="${pathParts.join(' ')}"/>`,
    `</svg>`,
  ].join('');

  return svg;
}

// ---------------------------------------------------------------------------
// 6. Locator Minimap SVG Generator (520 x 340, continent context + microstate halo)
// ---------------------------------------------------------------------------
// Equirectangular with cos(midLat) aspect correction, antimeridian-safe around centerLon
const CONTINENT_FRAMES = {
  europe: {
    centerLon: 12,
    centerLat: 53.5,
    lonMin: -25.5,
    lonMax: 46.5,
    latMin: 33.8,
    latMax: 71.8,
    gratLonStep: 15,
    gratLatStep: 10,
  },
  // Transcontinental wide Eurasia-North frame specifically for Russia so all of Russia (Kaliningrad -> Chukotka) fits cleanly
  eurasia_north: {
    centerLon: 94,
    centerLat: 56,
    lonMin: 4,
    lonMax: 186,
    latMin: 26,
    latMax: 81.5,
    gratLonStep: 30,
    gratLatStep: 15,
  },
  asia: {
    centerLon: 88,
    centerLat: 26,
    lonMin: 24.5,
    lonMax: 151.5,
    latMin: -12.5,
    latMax: 58.5,
    gratLonStep: 20,
    gratLatStep: 15,
  },
  africa: {
    centerLon: 17,
    centerLat: 1.5,
    lonMin: -26.5,
    lonMax: 61.5,
    latMin: -37.5,
    latMax: 38.5,
    gratLonStep: 15,
    gratLatStep: 15,
  },
  americas: {
    centerLon: -88,
    centerLat: 10,
    lonMin: -165,
    lonMax: -33,
    latMin: -57.5,
    latMax: 73.5,
    gratLonStep: 20,
    gratLatStep: 20,
  },
  oceania: {
    centerLon: 171,
    centerLat: -15,
    lonMin: 109,
    lonMax: 233, // 109°E to 127°W seamless across ±180°
    latMin: -49.5,
    latMax: 22.5,
    gratLonStep: 20,
    gratLatStep: 15,
  },
};

function makeFrameProjector(frame, W = 520, H = 340, pad = 10) {
  const cosLat = Math.cos(frame.centerLat * DEG2RAD);
  const rawW = (frame.lonMax - frame.lonMin) * cosLat;
  const rawH = frame.latMax - frame.latMin;
  const scale = Math.min((W - pad * 2) / rawW, (H - pad * 2) / rawH);
  const usedW = rawW * scale;
  const usedH = rawH * scale;
  const x0 = (W - usedW) / 2;
  const y0 = (H - usedH) / 2;

  return {
    W,
    H,
    project(lon, lat) {
      const unwrappedLon = frame.centerLon + normalizeLonDelta(lon, frame.centerLon);
      const x = x0 + (unwrappedLon - frame.lonMin) * cosLat * scale;
      const y = y0 + (frame.latMax - lat) * scale;
      return [x, y];
    },
    inLonSpan(unwrappedLon) {
      return unwrappedLon >= frame.lonMin - 18 && unwrappedLon <= frame.lonMax + 18;
    },
    inLatSpan(lat) {
      return lat >= frame.latMin - 12 && lat <= frame.latMax + 12;
    },
  };
}

// Pre-project background rings per continent frame for fast, ultra-clean SVG generation
function buildFrameBackground(frameKey, inContinentIso3Set) {
  const frame = CONTINENT_FRAMES[frameKey];
  const proj = makeFrameProjector(frame, 520, 340, 8);
  const { W, H } = proj;

  // Graticule lines
  const gratLines = [];
  for (let lon = Math.ceil(frame.lonMin / frame.gratLonStep) * frame.gratLonStep; lon <= frame.lonMax; lon += frame.gratLonStep) {
    const [x1] = proj.project(lon, frame.latMax);
    if (x1 >= 0 && x1 <= W) {
      gratLines.push(`<line x1="${fmt1(x1)}" y1="0" x2="${fmt1(x1)}" y2="${H}"/>`);
    }
  }
  for (let lat = Math.ceil(frame.latMin / frame.gratLatStep) * frame.gratLatStep; lat <= frame.latMax; lat += frame.gratLatStep) {
    const [, y1] = proj.project(frame.centerLon, lat);
    if (y1 >= 0 && y1 <= H) {
      gratLines.push(`<line x1="0" y1="${fmt1(y1)}" x2="${W}" y2="${fmt1(y1)}"/>`);
    }
  }

  // Simplify & project all world polygons that fall inside this frame
  const inContinentPaths = [];
  const outContextPaths = [];
  const targetByIso3 = new Map();

  for (const feat of allContextFeatures) {
    const polys = getPolygons(feat.geometry);
    const featIsInCont = inContinentIso3Set.has(feat.iso3);
    const bgPaths = [];

    for (const poly of polys) {
      const outer = poly[0];
      // Unwrap outer ring around frame.centerLon and check if any point is within expanded viewport
      // Also guard against rings that jump >180 deg across the opposite meridian
      let hasJump = false;
      const screenOuter = [];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < outer.length; i++) {
        const [lon, lat] = outer[i];
        const unwrappedLon = frame.centerLon + normalizeLonDelta(lon, frame.centerLon);
        if (i > 0) {
          const prevUnwrapped = frame.centerLon + normalizeLonDelta(outer[i - 1][0], frame.centerLon);
          if (Math.abs(unwrappedLon - prevUnwrapped) > 150) {
            hasJump = true;
            break;
          }
        }
        const [sx, sy] = proj.project(lon, lat);
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
        screenOuter.push([sx, sy]);
      }
      if (hasJump) continue;
      if (maxX < -12 || minX > W + 12 || maxY < -12 || minY > H + 12) continue;

      const simpBg = simplifyDP(screenOuter, 1.35);
      const { area } = ringCentroidAndArea(simpBg);
      // Skip invisible sub-pixel specks in background context layer
      if (area < 1.2 && (maxX - minX) < 1.6 && (maxY - minY) < 1.6) continue;
      const d = ringToPathD(simpBg, true);
      if (d) bgPaths.push(d);
    }

    if (bgPaths.length > 0) {
      const joined = bgPaths.join(' ');
      if (featIsInCont) inContinentPaths.push(joined);
      else outContextPaths.push(joined);
    }
    if (feat.iso3) {
      targetByIso3.set(feat.iso3, feat);
    }
  }

  return {
    frame,
    proj,
    gratSvg: gratLines.join(''),
    outContextD: outContextPaths.join(' '),
    inContinentD: inContinentPaths.join(' '),
  };
}

function generateLocatorSvg(iso3, frameCache) {
  const { frame, proj, gratSvg, outContextD, inContinentD } = frameCache;
  const { W, H } = proj;

  const wgFeat = wgFeaturesByIso3.get(iso3);
  const hiFeat = highFeaturesByIso3.get(iso3);
  const useFeat = wgFeat || hiFeat;
  if (!useFeat) throw new Error(`No geometry for locator: ${iso3}`);

  const allPolys = getPolygons(useFeat.geometry);
  const homelandPolys = filterPolygons(allPolys, LOCATOR_HOMELAND_FILTER[iso3]);

  // Project target country polygons at crisp fidelity
  const targetParts = [];
  let tMinX = Infinity, tMaxX = -Infinity, tMinY = Infinity, tMaxY = -Infinity;
  let weightedCx = 0, weightedCy = 0, totalArea = 0;

  // Render homeland polygons (or all polygons within viewport)
  for (const poly of homelandPolys) {
    const outer = poly[0];
    let hasJump = false;
    const screenOuter = [];
    for (let i = 0; i < outer.length; i++) {
      const [lon, lat] = outer[i];
      const u = frame.centerLon + normalizeLonDelta(lon, frame.centerLon);
      if (i > 0) {
        const pu = frame.centerLon + normalizeLonDelta(outer[i - 1][0], frame.centerLon);
        if (Math.abs(u - pu) > 150) { hasJump = true; break; }
      }
      const [sx, sy] = proj.project(lon, lat);
      screenOuter.push([sx, sy]);
    }
    if (hasJump || screenOuter.length < 3) continue;

    const simp = simplifyDP(screenOuter, 0.45);
    const [bMinX, bMinY, bMaxX, bMaxY] = ringBbox(simp);
    if (bMaxX < -20 || bMinX > W + 20 || bMaxY < -20 || bMinY > H + 20) continue;

    if (bMinX < tMinX) tMinX = bMinX;
    if (bMaxX > tMaxX) tMaxX = bMaxX;
    if (bMinY < tMinY) tMinY = bMinY;
    if (bMaxY > tMaxY) tMaxY = bMaxY;

    const { area, cx, cy } = ringCentroidAndArea(simp);
    const w = Math.max(area, 1e-4);
    weightedCx += cx * w;
    weightedCy += cy * w;
    totalArea += w;

    let dPoly = ringToPathD(simp);
    if (!dPoly) continue;
    for (let h = 1; h < poly.length; h++) {
      const holeScreen = poly[h].map(([lon, lat]) => proj.project(lon, lat));
      const holeSimp = simplifyDP(holeScreen, 0.45);
      const dHole = ringToPathD(holeSimp);
      if (dHole) dPoly += ' ' + dHole;
    }
    targetParts.push(dPoly);
  }

  // Fallback centroid if polygon was ultra-tiny
  let haloCx = totalArea > 0 ? weightedCx / totalArea : W / 2;
  let haloCy = totalArea > 0 ? weightedCy / totalArea : H / 2;
  // Clamp halo inside safe SVG margins so circle never clips at border
  haloCx = Math.max(20, Math.min(W - 20, haloCx));
  haloCy = Math.max(20, Math.min(H - 20, haloCy));

  const bboxW = Number.isFinite(tMaxX - tMinX) ? (tMaxX - tMinX) : 0;
  const bboxH = Number.isFinite(tMaxY - tMinY) ? (tMaxY - tMinY) : 0;
  const bboxArea = bboxW * bboxH;

  // Automatic concentric locator halo for microstates, small nations, and dispersed small island nations
  // Catches Vatican, Monaco, San Marino, Andorra, Liechtenstein, Malta, Luxembourg, Singapore,
  // Bahrain, Maldives, Brunei, Caribbean islands, Pacific islands, Mauritius, Seychelles, Comoros, etc.
  const needsHalo = (
    Math.max(bboxW, bboxH) < 15.5 ||
    totalArea < 36
  );
  const needsPinDot = Math.max(bboxW, bboxH) < 6.0 || totalArea < 10;

  const haloSvg = needsHalo
    ? [
        `<g class="locator-halo">`,
        `<circle cx="${fmt1(haloCx)}" cy="${fmt1(haloCy)}" r="16.5" fill="#F59E0B" fill-opacity="0.20" stroke="#D97706" stroke-width="1.25" stroke-dasharray="3.2 2.2"/>`,
        `<circle cx="${fmt1(haloCx)}" cy="${fmt1(haloCy)}" r="9" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-opacity="0.92"/>`,
        `<circle cx="${fmt1(haloCx)}" cy="${fmt1(haloCy)}" r="9" fill="none" stroke="#D97706" stroke-width="1.6"/>`,
        needsPinDot
          ? `<circle cx="${fmt1(haloCx)}" cy="${fmt1(haloCy)}" r="3.4" fill="#0D8268" stroke="#FFFFFF" stroke-width="1.35"/>`
          : '',
        `</g>`,
      ].join('')
    : '';

  // Self-contained museum Playable Atlas cartographic SVG (ZERO text / ZERO spoilers!)
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">`,
    `<defs><clipPath id="map-clip"><rect x="0" y="0" width="${W}" height="${H}" rx="12" ry="12"/></clipPath></defs>`,
    `<g clip-path="url(#map-clip)">`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#DCEEF2"/>`,
    `<g stroke="#BDD9E2" stroke-width="0.65" stroke-opacity="0.72" fill="none">${gratSvg}</g>`,
    outContextD
      ? `<path fill="#E5E1D5" stroke="#C5BFAF" stroke-width="0.55" stroke-linejoin="round" d="${outContextD}"/>`
      : '',
    inContinentD
      ? `<path fill="#D8E3DA" stroke="#89A094" stroke-width="0.68" stroke-linejoin="round" d="${inContinentD}"/>`
      : '',
    targetParts.length > 0
      ? `<path fill="#0D8268" stroke="#D97706" stroke-width="1.15" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd" d="${targetParts.join(' ')}"/>`
      : '',
    haloSvg,
    `</g>`,
    `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" ry="12" fill="none" stroke="#B6CDD4" stroke-width="1"/>`,
    `</svg>`,
  ].join('');

  return { svg, usesHalo: needsHalo };
}

// ---------------------------------------------------------------------------
// 7. Assemble All 195 Sovereign Countries & Generate 585 SVGs
// ---------------------------------------------------------------------------
function makeTag(prefix, label) {
  return `wg::${prefix}::${label.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
}

const rawEntries = [];

// 193 UN Member States
for (const c of list193.countries) {
  const iso3 = c.code;
  const atlas = atlasByIso3.get(iso3);
  if (!atlas) throw new Error(`Missing ${iso3} in atlas193`);

  const contSlug = c.continent;
  const contMeta = CONTINENT_META[contSlug];
  if (!contMeta) throw new Error(`Unknown continent slug ${contSlug} for ${iso3}`);

  let subregion = UN_M49_SUBREGION_OVERRIDE[iso3] || atlas.subregion_en;
  if (subregion === 'South-Eastern Asia') subregion = 'Southeast Asia';
  if (!SUBREGION_ZH[subregion]) {
    throw new Error(`Unmapped subregion "${subregion}" for ${iso3}`);
  }

  const nameEn = NAME_EN_OVERRIDE[iso3] || atlas.name_en || c.en;
  const nameZh = NAME_ZH_OVERRIDE[iso3] || atlas.name_zh || c.zh;
  const capitalEn = atlas.capital_en || capsRaw[iso3]?.name || '';
  const capitalZh = atlas.capital_zh || '';
  if (!capitalEn || !capitalZh) {
    throw new Error(`Missing capital for ${iso3}: en="${capitalEn}", zh="${capitalZh}"`);
  }

  rawEntries.push({
    iso2: atlas.iso2.toUpperCase(),
    iso3,
    name_en: nameEn,
    capital_en: capitalEn,
    name_zh: nameZh,
    capital_zh: capitalZh,
    continentSlug: contSlug,
    continent: contMeta.en,
    continent_zh: contMeta.zh,
    subregion,
    subregion_zh: SUBREGION_ZH[subregion],
    un_status: 'UN Member State',
    practice_url: contMeta.practice_url,
    map_quiz_url: contMeta.map_quiz_url,
    capitals_quiz_url: contMeta.capitals_quiz_url,
    flags_quiz_url: contMeta.flags_quiz_url,
  });
}

// + 2 UN Permanent Observer States (Vatican City & Palestine)
for (const obs of OBSERVER_STATES) {
  const contMeta = CONTINENT_META[obs.continentSlug];
  rawEntries.push({
    iso2: obs.iso2,
    iso3: obs.iso3,
    name_en: obs.name_en,
    capital_en: obs.capital_en,
    name_zh: obs.name_zh,
    capital_zh: obs.capital_zh,
    continentSlug: obs.continentSlug,
    continent: contMeta.en,
    continent_zh: contMeta.zh,
    subregion: obs.subregion,
    subregion_zh: SUBREGION_ZH[obs.subregion],
    un_status: obs.un_status,
    practice_url: contMeta.practice_url,
    map_quiz_url: contMeta.map_quiz_url,
    capitals_quiz_url: contMeta.capitals_quiz_url,
    flags_quiz_url: contMeta.flags_quiz_url,
  });
}

// Sort deterministically by English name
rawEntries.sort((a, b) => a.name_en.localeCompare(b.name_en, 'en'));

// Build in-continent ISO3 sets for background styling
const contIso3Sets = {
  africa: new Set(),
  americas: new Set(),
  asia: new Set(),
  europe: new Set(),
  oceania: new Set(),
};
for (const e of rawEntries) {
  contIso3Sets[e.continentSlug].add(e.iso3);
}

// Precompute 6 locator frames (5 continents + Eurasia-North for Russia)
console.log('Precomputing cartographic continent locator frames...');
const frameCaches = {
  africa: buildFrameBackground('africa', contIso3Sets.africa),
  americas: buildFrameBackground('americas', contIso3Sets.americas),
  asia: buildFrameBackground('asia', contIso3Sets.asia),
  europe: buildFrameBackground('europe', contIso3Sets.europe),
  oceania: buildFrameBackground('oceania', contIso3Sets.oceania),
  eurasia_north: buildFrameBackground('eurasia_north', new Set([...contIso3Sets.europe, ...contIso3Sets.asia])),
};

const finalCountries = [];
let totalFlagBytes = 0;
let totalSilBytes = 0;
let totalLocBytes = 0;
let haloCount = 0;

for (const e of rawEntries) {
  const iso2Lower = e.iso2.toLowerCase();
  const flagFile = `wg-flag-${iso2Lower}.svg`;
  const silFile = `wg-silhouette-${iso2Lower}.svg`;
  const locFile = `wg-locator-${iso2Lower}.svg`;

  // 1. Flag SVG
  const flagSvg = normalizeFlagSvg(iso2Lower);
  fs.writeFileSync(path.join(MEDIA_DIR, flagFile), flagSvg, 'utf8');
  totalFlagBytes += Buffer.byteLength(flagSvg, 'utf8');

  // 2. Silhouette SVG
  const silSvg = generateSilhouetteSvg(e.iso3);
  fs.writeFileSync(path.join(MEDIA_DIR, silFile), silSvg, 'utf8');
  totalSilBytes += Buffer.byteLength(silSvg, 'utf8');

  // 3. Locator Minimap SVG
  const frameKey = e.iso3 === 'RUS' ? 'eurasia_north' : e.continentSlug;
  const { svg: locSvg, usesHalo } = generateLocatorSvg(e.iso3, frameCaches[frameKey]);
  fs.writeFileSync(path.join(MEDIA_DIR, locFile), locSvg, 'utf8');
  totalLocBytes += Buffer.byteLength(locSvg, 'utf8');
  if (usesHalo) haloCount++;

  finalCountries.push({
    iso2: e.iso2,
    iso3: e.iso3,
    name_en: e.name_en,
    capital_en: e.capital_en,
    name_zh: e.name_zh,
    capital_zh: e.capital_zh,
    continent: e.continent,
    continent_zh: e.continent_zh,
    subregion: e.subregion,
    subregion_zh: e.subregion_zh,
    un_status: e.un_status,
    practice_url: e.practice_url,
    map_quiz_url: e.map_quiz_url,
    capitals_quiz_url: e.capitals_quiz_url,
    flags_quiz_url: e.flags_quiz_url,
    flag_svg: flagFile,
    silhouette_svg: silFile,
    locator_svg: locFile,
    uses_microstate_halo: usesHalo,
    tags: [
      makeTag('continent', e.continent),
      makeTag('subregion', e.subregion),
    ],
  });
}

const continentCounts = {
  Africa: finalCountries.filter((c) => c.continent === 'Africa').length,
  Americas: finalCountries.filter((c) => c.continent === 'Americas').length,
  Asia: finalCountries.filter((c) => c.continent === 'Asia').length,
  Europe: finalCountries.filter((c) => c.continent === 'Europe').length,
  Oceania: finalCountries.filter((c) => c.continent === 'Oceania').length,
};

const dataset = {
  dataset_id: 'world-geography-anki-deck',
  version: '1.0.0',
  generated_at: '2026-12-08',
  license: {
    code_and_templates: 'MIT',
    data_and_media: 'CC BY 4.0 / Natural Earth Public Domain / Wikimedia Commons Public Domain',
    attribution: 'Curated by World Geography (https://world-geography.com) using UN M49, Natural Earth Public Domain boundaries, GeoNames (CC BY 4.0), and Wikimedia Commons vector flags.',
  },
  sources: [
    'United Nations Member States (193) + UN Permanent Observer States (Vatican City, Palestine) = 195 Sovereign States',
    'UN M49 Standard Country or Area Codes for Statistical Use',
    'Natural Earth 1:10m/1:50m Cultural Vectors (Public Domain)',
    'GeoNames Capitals Reference (CC BY 4.0) with reviewed 2026 updates (including Ciudad de la Paz, Equatorial Guinea)',
    'Wikimedia Commons / Flagcdn Vector Flag SVGs (Public Domain)',
  ],
  count: finalCountries.length,
  continent_counts: continentCounts,
  countries: finalCountries,
};

fs.writeFileSync(path.join(DATA_DIR, 'countries-195.json'), JSON.stringify(dataset, null, 2) + '\n', 'utf8');

console.log(`Generated ${finalCountries.length} sovereign countries -> data/countries-195.json`);
console.log('Continent counts:', continentCounts);
console.log(`Generated ${finalCountries.length * 3} SVG media files in media/`);
console.log(`  Flags (195):       ${(totalFlagBytes / 1024 / 1024).toFixed(2)} MB`);
console.log(`  Silhouettes (195): ${(totalSilBytes / 1024 / 1024).toFixed(2)} MB`);
console.log(`  Locators (195):    ${(totalLocBytes / 1024 / 1024).toFixed(2)} MB (microstate halo active on ${haloCount} countries)`);
console.log(`  Total raw media:   ${((totalFlagBytes + totalSilBytes + totalLocBytes) / 1024 / 1024).toFixed(2)} MB`);
