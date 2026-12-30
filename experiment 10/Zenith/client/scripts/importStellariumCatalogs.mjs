import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../src/data');
const CACHE_DIR =
  process.env.STELLARIUM_CACHE_DIR ||
  'C:/Users/1973s/.gemini/antigravity/brain/8e6e79f3-fc1b-45d5-98c0-efc458eef569/scratch/stellarium';

const SOURCES = {
  stars0: 'https://raw.githubusercontent.com/Stellarium/stellarium/master/stars/hip_gaia3/stars_0_0v0_21.cat',
  stars1: 'https://raw.githubusercontent.com/Stellarium/stellarium/master/stars/hip_gaia3/stars_1_0v0_16.cat',
  starNamesFab: 'https://raw.githubusercontent.com/Stellarium/stellarium/master/stars/hip_gaia3/name.fab',
  modernSkyculture:
    'https://raw.githubusercontent.com/Stellarium/stellarium/master/skycultures/modern/index.json',
  dsoCatalog: 'https://raw.githubusercontent.com/Stellarium/stellarium/master/nebulae/default/catalog.txt',
  dsoNames: 'https://raw.githubusercontent.com/Stellarium/stellarium/master/nebulae/default/names.dat',
  minorIni: 'https://raw.githubusercontent.com/Stellarium/stellarium/master/data/ssystem_minor.ini',
};

fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

async function fetchCached(localName, url) {
  const fullPath = path.join(CACHE_DIR, localName);
  if (fs.existsSync(fullPath)) {
    return fs.readFileSync(fullPath);
  }
  console.log(`Downloading ${localName}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(fullPath, buf);
  return buf;
}

function round(val, dec) {
  const f = 10 ** dec;
  return Math.round(val * f) / f;
}

// ---------------------------------------------------------------------------
// 1. Decode Stellarium Hipparcos/Gaia DR3 binary Star1 catalogs (stars_0 + stars_1)
//    Format verified against Stellarium src/core/modules/Star.hpp & ZoneArray.cpp
//    Magic: 0x835f040a (LE), epochJD: 2457389.0, 20*4^level + 1 zones, 48 bytes/star
// ---------------------------------------------------------------------------
function parseStarCat(buf, label) {
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x835f040a && magic !== 0x835f040b) {
    throw new Error(`${label}: unexpected magic 0x${magic.toString(16)}`);
  }
  const type = buf.readUInt32LE(4);
  const level = buf.readUInt32LE(16);
  const epochJD = buf.readFloatLE(24);
  if (type !== 0) throw new Error(`${label}: expected Star1 type=0, got ${type}`);
  if (epochJD !== 2457389.0) throw new Error(`${label}: unexpected epochJD ${epochJD}`);

  const nrZones = 20 * 4 ** level + 1; // +1 global zone
  let totalStars = 0;
  for (let z = 0; z < nrZones; z += 1) {
    totalStars += buf.readUInt32LE(28 + z * 4);
  }
  const dataOffset = 28 + nrZones * 4;
  const expectedSize = dataOffset + totalStars * 48;
  if (buf.length !== expectedSize) {
    throw new Error(`${label}: size mismatch ${buf.length} != ${expectedSize}`);
  }

  const stars = [];
  for (let i = 0; i < totalStars; i += 1) {
    const o = dataOffset + i * 48;
    const x0 = buf.readInt32LE(o + 8) / 2e9;
    const x1 = buf.readInt32LE(o + 12) / 2e9;
    const x2 = buf.readInt32LE(o + 16) / 2e9;
    const r = Math.hypot(x0, x1, x2);
    if (!Number.isFinite(r) || r === 0) continue;

    const bv = buf.readInt16LE(o + 32) / 1000;
    const vmag = buf.readInt16LE(o + 34) / 1000;
    const h0 = buf[o + 45];
    const h1 = buf[o + 46];
    const h2 = buf[o + 47];
    const packed = h0 | (h1 << 8) | (h2 << 16);
    const hip = packed >>> 5;
    const comp = packed & 0x1f;

    const dec = (Math.asin(Math.max(-1, Math.min(1, x2 / r))) * 180) / Math.PI;
    const ra = ((Math.atan2(x1, x0) * 12) / Math.PI + 24) % 24;

    stars.push({ hip, comp, ra, dec, mag: vmag, bv });
  }
  return stars;
}

async function importStars() {
  // Preserve existing curated names/bayer/con from current stars.json before overwriting
  const existingPath = path.join(DATA_DIR, 'stars.json');
  const existingMap = new Map();
  if (fs.existsSync(existingPath)) {
    const oldData = JSON.parse(fs.readFileSync(existingPath, 'utf8'));
    for (const s of oldData) {
      if (Array.isArray(s)) {
        existingMap.set(s[0], { name: s[5] || '', bayer: s[6] || '', con: s[7] || '' });
      } else if (s && typeof s.id === 'number') {
        existingMap.set(s.id, { name: s.name || '', bayer: s.bayer || '', con: s.con || '' });
      }
    }
  }

  const [buf0, buf1, fabBuf, scBuf] = await Promise.all([
    fetchCached('stars_0_0v0_21.cat', SOURCES.stars0),
    fetchCached('stars_1_0v0_16.cat', SOURCES.stars1),
    fetchCached('name.fab', SOURCES.starNamesFab),
    fetchCached('modern_index.json', SOURCES.modernSkyculture),
  ]);

  const rawStars = [...parseStarCat(buf0, 'stars0'), ...parseStarCat(buf1, 'stars1')];

  // Parse Stellarium common_names (772 HIP-keyed proper names)
  const scJson = JSON.parse(scBuf.toString('utf8'));
  const commonNames = new Map();
  if (scJson.common_names) {
    for (const [key, list] of Object.entries(scJson.common_names)) {
      if (!key.startsWith('HIP ') || !Array.isArray(list) || list.length === 0) continue;
      const hip = Number.parseInt(key.slice(4), 10);
      const first = list[0];
      const name = (first?.english || first?.native || '').trim();
      if (Number.isFinite(hip) && name) {
        commonNames.set(hip, name);
      }
    }
  }

  // Parse name.fab (5,060 Bayer/Flamsteed designations: "   677|α_And")
  const bayerMap = new Map();
  for (const line of fabBuf.toString('utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const pipe = trimmed.indexOf('|');
    if (pipe < 0) continue;
    const idStr = trimmed.slice(0, pipe).trim();
    const hip = Number.parseInt(idStr, 10);
    // Ignore huge Gaia IDs (> 200,000) so we only match HIP numbers
    if (!Number.isFinite(hip) || hip <= 0 || hip > 200000) continue;
    if (bayerMap.has(hip)) continue;
    const desig = trimmed.slice(pipe + 1).trim().replace(/_/g, ' ');
    const parts = desig.split(/\s+/);
    if (parts.length >= 2) {
      bayerMap.set(hip, { bayer: parts[0], con: parts[parts.length - 1] });
    }
  }

  // Deduplicate by HIP ID, preferring primary component (lowest comp) or brightest
  const byHip = new Map();
  let syntheticId = 900000;
  for (const s of rawStars) {
    if (!Number.isFinite(s.mag) || s.mag > 7.6) continue;
    const key = s.hip > 0 ? s.hip : ++syntheticId;
    const prev = byHip.get(key);
    if (!prev || s.comp < prev.comp || (s.comp === prev.comp && s.mag < prev.mag)) {
      byHip.set(key, { ...s, id: key });
    }
  }

  const merged = Array.from(byHip.values());
  merged.sort((a, b) => a.mag - b.mag);

  // Tuple format: [id, raHours, decDeg, mag, bv] + optional [name, bayer, con]
  const tuples = merged.map((s) => {
    const old = existingMap.get(s.id);
    const fab = bayerMap.get(s.id);
    const name = commonNames.get(s.id) || old?.name || '';
    const bayer = old?.bayer || fab?.bayer || '';
    const con = old?.con || fab?.con || '';
    const base = [
      s.id,
      round(s.ra, 5),
      round(s.dec, 4),
      round(s.mag, 2),
      round(Math.max(-0.5, Math.min(2.5, s.bv)), 2),
    ];
    if (name || bayer || con) {
      base.push(name, bayer, con);
    }
    return base;
  });

  const outPath = path.join(DATA_DIR, 'stars.json');
  const json = JSON.stringify(tuples);
  fs.writeFileSync(outPath, json);
  const gz = zlib.gzipSync(json).length;
  console.log(
    `stars.json: ${tuples.length} stars (${tuples.filter((t) => t[5]).length} proper-named, ${tuples.filter((t) => t[6]).length} bayer) | ${(json.length / 1024).toFixed(1)} KB raw / ${(gz / 1024).toFixed(1)} KB gz`
  );
  return tuples;
}

// ---------------------------------------------------------------------------
// 2. Parse Stellarium DSO Catalog v3.23 (`catalog.txt` + `names.dat`)
//    Includes ALL Messier (110), ALL Caldwell (110), ALL named DSOs, and
//    ALL bright NGC/IC/Cr/Mel/B/Sh2/VdB/RCW objects down to mag <= 10.5
// ---------------------------------------------------------------------------
function normalizeDsoType(rawType) {
  const t = (rawType || '').trim();
  switch (t) {
    case 'Gx':
    case 'G':
    case 'AGx':
    case 'rG':
    case 'PoG':
    case 'IG':
    case 'IG2':
    case 'IG3':
    case 'RG':
    case 'GiG':
    case 'SCG':
    case 'CGG':
    case 'GxCL':
      return 'Gx';
    case 'GC':
      return 'GC';
    case 'OC':
    case 'OpC':
    case 'Cl':
    case 'SA':
    case 'CL':
      return 'OC';
    case 'C+N':
      return 'C+N';
    case 'PN':
    case 'PPN':
    case 'PN?':
    case 'PNB':
      return 'PN';
    case 'HII':
    case 'EN':
    case 'BN':
    case 'GNe':
    case 'NB':
    case 'EmO':
    case 'SFR':
      return 'EN';
    case 'RN':
    case 'RNe':
      return 'RN';
    case 'DN':
    case 'DNe':
    case 'CGb':
    case 'MoC':
      return 'DN';
    case 'SNR':
    case 'SNRG':
    case 'SR?':
      return 'SNR';
    case 'QSO':
    case 'Q?':
    case 'BLL':
    case 'Bla':
      return 'QSO';
    default:
      return 'DSO';
  }
}

async function importDsos() {
  const [catBuf, namesBuf] = await Promise.all([
    fetchCached('dso_catalog.txt', SOURCES.dsoCatalog),
    fetchCached('dso_names.dat', SOURCES.dsoNames),
  ]);

  // Parse names.dat: fixed-width columns 1-5 prefix, 6-20 id, 21+ _("Name")
  const nameMap = new Map();
  for (const line of namesBuf.toString('utf8').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const prefix = line.slice(0, 5).trim().toUpperCase();
    const idRaw = line.slice(5, 20).trim().replace(/\s+/g, '');
    const match = line.match(/_\("([^"]+)"\)/);
    if (!prefix || !idRaw || !match) continue;
    const key = `${prefix}:${idRaw}`;
    if (!nameMap.has(key)) {
      nameMap.set(key, match[1].trim());
    }
  }

  const tuples = [];
  const lines = catBuf.toString('utf8').split(/\r?\n/);

  for (const line of lines) {
    if (!line || line.startsWith('#')) continue;
    const cols = line.split('\t');
    if (cols.length < 30) continue;

    const id = Number.parseInt(cols[0], 10);
    const raDeg = Number.parseFloat(cols[1]);
    const decDeg = Number.parseFloat(cols[2]);
    if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg)) continue;

    const bmag = Number.parseFloat(cols[3]);
    const vmagRaw = Number.parseFloat(cols[4]);
    const mag = vmagRaw < 50 ? vmagRaw : bmag < 50 ? bmag : null;

    const rawType = (cols[5] || '').trim();
    const majAx = Number.parseFloat(cols[7]) || 0;
    const distKpcRaw = Number.parseFloat(cols[14]) || 0;
    const distKpc = distKpcRaw > 0 && distKpcRaw < 1e7 ? round(distKpcRaw, 2) : null;

    const ngc = Number.parseInt(cols[16], 10) || 0;
    const ic = Number.parseInt(cols[17], 10) || 0;
    const m = Number.parseInt(cols[18], 10) || 0;
    const c = Number.parseInt(cols[19], 10) || 0;
    const b = Number.parseInt(cols[20], 10) || 0;
    const sh2 = Number.parseInt(cols[21], 10) || 0;
    const vdb = Number.parseInt(cols[22], 10) || 0;
    const rcw = Number.parseInt(cols[23], 10) || 0;
    const ldn = Number.parseInt(cols[24], 10) || 0;
    const lbn = Number.parseInt(cols[25], 10) || 0;
    const cr = Number.parseInt(cols[26], 10) || 0;
    const mel = Number.parseInt(cols[27], 10) || 0;
    const pgc = Number.parseInt(cols[28], 10) || 0;
    const ugc = Number.parseInt(cols[29], 10) || 0;

    // Collect cross-index keys for name lookup & search aliases
    const lookupKeys = [];
    const aliases = [];
    if (m > 0) {
      lookupKeys.push(`M:${m}`);
      aliases.push(`M ${m}`);
    }
    if (c > 0) {
      lookupKeys.push(`C:${c}`);
      aliases.push(`C ${c}`);
    }
    if (ngc > 0) {
      lookupKeys.push(`NGC:${ngc}`);
      aliases.push(`NGC ${ngc}`);
    }
    if (ic > 0) {
      lookupKeys.push(`IC:${ic}`);
      aliases.push(`IC ${ic}`);
    }
    if (b > 0) {
      lookupKeys.push(`B:${b}`);
      aliases.push(`B ${b}`);
    }
    if (sh2 > 0) {
      lookupKeys.push(`SH2:${sh2}`);
      aliases.push(`Sh2-${sh2}`);
    }
    if (vdb > 0) {
      lookupKeys.push(`VDB:${vdb}`);
      aliases.push(`VdB ${vdb}`);
    }
    if (rcw > 0) {
      lookupKeys.push(`RCW:${rcw}`);
      aliases.push(`RCW ${rcw}`);
    }
    if (cr > 0) {
      lookupKeys.push(`CR:${cr}`);
      aliases.push(`Cr ${cr}`);
    }
    if (mel > 0) {
      lookupKeys.push(`MEL:${mel}`);
      aliases.push(`Mel ${mel}`);
    }
    if (lbn > 0) {
      lookupKeys.push(`LBN:${lbn}`);
      aliases.push(`LBN ${lbn}`);
    }
    if (ldn > 0) {
      lookupKeys.push(`LDN:${ldn}`);
      aliases.push(`LDN ${ldn}`);
    }
    if (pgc > 0) {
      lookupKeys.push(`PGC:${pgc}`);
    }
    if (ugc > 0) {
      lookupKeys.push(`UGC:${ugc}`);
    }

    let properName = '';
    for (const k of lookupKeys) {
      if (nameMap.has(k)) {
        properName = nameMap.get(k);
        break;
      }
    }

    // Keep ALL Messier, ALL Caldwell, ALL named DSOs, and bright catalog DSOs (mag <= 10.5)
    const isMessier = m > 0;
    const isCaldwell = c > 0;
    const isNamed = Boolean(properName);
    const hasMajorDesig = ngc > 0 || ic > 0 || cr > 0 || mel > 0 || b > 0 || sh2 > 0;
    const isBright = mag !== null && mag <= 10.5;

    if (!(isMessier || isCaldwell || isNamed || (hasMajorDesig && isBright))) {
      continue;
    }

    // Skip bare unclassified single stars unless Messier/Caldwell
    if (rawType === '*' && !isMessier && !isCaldwell) continue;

    const primaryDesig = aliases[0] || `DSO ${id}`;
    const typeCode = normalizeDsoType(rawType);
    const secondaryAliases = aliases.slice(1, 4).join(', ');
    const raHours = round((raDeg / 15 + 24) % 24, 5);
    const dec = round(decDeg, 4);
    const rank = isMessier ? 0 : isCaldwell ? 1 : isNamed ? 2 : 3;

    tuples.push({
      rank,
      magSort: mag ?? 20,
      tuple: [
        id,
        primaryDesig,
        properName,
        typeCode,
        raHours,
        dec,
        mag !== null ? round(mag, 2) : null,
        round(majAx, 1),
        distKpc,
        secondaryAliases,
      ],
    });
  }

  tuples.sort((a, b) => a.rank - b.rank || a.magSort - b.magSort);
  const out = tuples.map((x) => x.tuple);

  const outPath = path.join(DATA_DIR, 'dsos.json');
  const json = JSON.stringify(out);
  fs.writeFileSync(outPath, json);
  const gz = zlib.gzipSync(json).length;

  const messierCount = out.filter((d) => d[1].startsWith('M ')).length;
  const caldwellCount = out.filter((d) => d[1].startsWith('C ') || d[9].includes('C ')).length;
  const namedCount = out.filter((d) => d[2]).length;
  console.log(
    `dsos.json: ${out.length} DSOs (${messierCount} Messier, ${caldwellCount} Caldwell, ${namedCount} named) | ${(json.length / 1024).toFixed(1)} KB raw / ${(gz / 1024).toFixed(1)} KB gz`
  );
  return out;
}

// ---------------------------------------------------------------------------
// 3. Parse Stellarium `data/ssystem_minor.ini` (dwarf planets, TNOs, asteroids, comets)
//    Tuple format: [id, name, typeCode, absMag, slope, epochJD, iDeg, nodeDeg, argDeg, e, aAU, M0Deg, nDegDay]
// ---------------------------------------------------------------------------
const TYPE_CODE_MAP = {
  'dwarf planet': 'DP',
  plutino: 'DP',
  cubewano: 'TNO',
  'scattered disc object': 'TNO',
  sednoid: 'TNO',
  asteroid: 'AST',
  comet: 'COM',
};

function parseMinorBodies(iniText) {
  const blocks = iniText.split(/\r?\n(?=\[)/);
  const items = [];

  for (const block of blocks) {
    const headerMatch = block.match(/^\[([^\]]+)\]/);
    if (!headerMatch) continue;
    const id = headerMatch[1].trim();
    const fields = {};
    for (const line of block.split(/\r?\n/).slice(1)) {
      const m = line.match(/^\s*([a-zA-Z0-9_]+)\s*=\s*(.+?)\s*$/);
      if (m) fields[m[1]] = m[2];
    }

    const rawType = (fields.type || '').toLowerCase();
    const typeCode = TYPE_CODE_MAP[rawType];
    if (!typeCode) continue; // skip artificial / interstellar / unknown

    const e = Number.parseFloat(fields.orbit_Eccentricity);
    const iDeg = Number.parseFloat(fields.orbit_Inclination);
    const nodeDeg = Number.parseFloat(fields.orbit_AscendingNode);
    const argDeg = Number.parseFloat(fields.orbit_ArgOfPericenter);
    if (!Number.isFinite(e) || e < 0 || e >= 0.999) continue; // elliptical only
    if (![iDeg, nodeDeg, argDeg].every(Number.isFinite)) continue;

    let aAU = Number.parseFloat(fields.orbit_SemiMajorAxis);
    let epochJD = Number.parseFloat(fields.orbit_Epoch);
    let M0Deg = Number.parseFloat(fields.orbit_MeanAnomaly);
    let nDegDay = Number.parseFloat(fields.orbit_MeanMotion);

    // Handle comet parameterization via (PericenterDistance q, TimeAtPericenter T0)
    if (!Number.isFinite(aAU) || !Number.isFinite(M0Deg)) {
      const q = Number.parseFloat(fields.orbit_PericenterDistance);
      const t0 = Number.parseFloat(fields.orbit_TimeAtPericenter);
      if (Number.isFinite(q) && q > 0 && Number.isFinite(t0)) {
        aAU = q / (1 - e);
        epochJD = t0;
        M0Deg = 0;
        nDegDay = 0.9856076686 / Math.pow(aAU, 1.5);
      } else {
        continue;
      }
    }

    if (!Number.isFinite(nDegDay) || nDegDay <= 0) {
      nDegDay = 0.9856076686 / Math.pow(aAU, 1.5);
    }
    if (!Number.isFinite(epochJD)) continue;

    const absMag = Number.parseFloat(fields.absolute_magnitude);
    const slope = Number.parseFloat(fields.slope_parameter);
    const name = fields.name || id;
    const rank = typeCode === 'DP' ? 0 : typeCode === 'TNO' ? 1 : typeCode === 'AST' ? 2 : 3;

    items.push({
      rank,
      magSort: Number.isFinite(absMag) ? absMag : 20,
      tuple: [
        id,
        name,
        typeCode,
        Number.isFinite(absMag) ? round(absMag, 2) : 12,
        Number.isFinite(slope) ? round(slope, 2) : 0.15,
        round(epochJD, 5),
        round(iDeg, 5),
        round(nodeDeg, 5),
        round(argDeg, 5),
        round(e, 6),
        round(aAU, 6),
        round(M0Deg, 5),
        round(nDegDay, 8),
      ],
    });
  }

  items.sort((a, b) => a.rank - b.rank || a.magSort - b.magSort);
  return items.map((x) => x.tuple);
}

async function importMinorBodies() {
  const buf = await fetchCached('ssystem_minor.ini', SOURCES.minorIni);
  const tuples = parseMinorBodies(buf.toString('utf8'));
  const outPath = path.join(DATA_DIR, 'minorBodies.json');
  const json = JSON.stringify(tuples);
  fs.writeFileSync(outPath, json);
  const gz = zlib.gzipSync(json).length;

  const counts = {};
  for (const t of tuples) counts[t[2]] = (counts[t[2]] || 0) + 1;
  console.log(
    `minorBodies.json: ${tuples.length} bodies`,
    counts,
    `| ${(json.length / 1024).toFixed(1)} KB raw / ${(gz / 1024).toFixed(1)} KB gz`
  );
  return tuples;
}

await importStars();
await importDsos();
await importMinorBodies();
console.log('Done importing Stellarium catalogs!');
