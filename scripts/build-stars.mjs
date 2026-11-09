#!/usr/bin/env node
/**
 * Build the built-in fixed star catalogue: src/data/stars-data.ts.
 *
 * Usage: node scripts/build-stars.mjs [cacheDir]
 *
 * Sources (all public; downloaded on demand, cached in cacheDir):
 * - Yale Bright Star Catalogue, 5th rev. ed. (Hoffleit & Warren 1991), public
 *   domain, VizieR V/50: star list, Bayer/Flamsteed names, V magnitudes,
 *   radial velocities (fallback).
 * - Hipparcos, the New Reduction (van Leeuwen 2007), VizieR I/311:
 *   positions, parallaxes, proper motions.
 * - Hipparcos main catalogue (ESA 1997), VizieR I/239: HD to HIP cross-index.
 * - Pulkovo radial velocities for 35 493 HIP stars (Gontcharov 2006),
 *   VizieR III/252: radial velocities.
 * - IAU Catalog of Star Names (IAU WGSN, maintained by E. Mamajek):
 *   official proper names.
 * - Traditional and Indian (nakshatra) names not in the IAU list, and a few
 *   non-stellar points used in astrology, are listed by hand below with
 *   their literature sources.
 *
 * Selection: every BSC star of magnitude 5.0 or brighter, plus every star
 * that carries a name. Positions are ICRS at epoch J2000 (Hipparcos epoch
 * 1991.25 moved to J2000 along the space motion).
 */

import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Downloads are cached (default: node_modules/.cache, which git ignores).
const cache = process.argv[2] ?? join(root, 'node_modules', '.cache', 'open-ephemeris-stars');
mkdirSync(cache, { recursive: true });

// The Harvard mirror of VizieR answered when the Strasbourg host timed out.
const VIZIER = ['https://vizier.cfa.harvard.edu/viz-bin/asu-tsv', 'https://vizier.cds.unistra.fr/viz-bin/asu-tsv'];
const MAG_LIMIT = 5.0;

async function fetchText(name, urls) {
  const file = join(cache, name);
  if (existsSync(file)) return readFileSync(file, 'utf8');
  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(300000) });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const text = await res.text();
      writeFileSync(file, text);
      return text;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

const vizier = (query) => VIZIER.map((v) => `${v}?${query}`);

/** Parse a VizieR TSV answer into objects keyed by column name. */
function tsv(text) {
  const lines = text.split('\n').filter((l) => l && !l.startsWith('#'));
  const head = lines[0].split('\t').map((s) => s.trim());
  // Line 1 is units, line 2 the dashes.
  return lines.slice(3).map((l) => {
    const f = l.split('\t');
    const o = {};
    head.forEach((h, i) => { o[h] = (f[i] ?? '').trim(); });
    return o;
  });
}

const num = (s) => (s === '' || s === undefined ? NaN : Number(s));

// --- download ------------------------------------------------------------------

const [bscT, hipMainT, hip2T, rvT, wgsnT] = await Promise.all([
  fetchText('bsc5.tsv', vizier('-source=V/50/catalog&-out=HR,Name,HD,RAJ2000,DEJ2000,Vmag,pmRA,pmDE,RadVel,Parallax&-out.max=20000')),
  fetchText('hip_main.tsv', vizier('-source=I/239/hip_main&-out=HIP,HD,Vmag&Vmag=<8&-out.max=200000')),
  fetchText('hip2.tsv', vizier('-source=I/311/hip2&-out=HIP,RArad,DErad,Plx,pmRA,pmDE,Hpmag&Hpmag=<9&-out.max=200000')),
  fetchText('pulkovo_rv.tsv', vizier('-source=III/252/table8&-out=HIP,RV&-out.max=200000')),
  fetchText('IAU-CSN.txt', ['https://www.pas.rochester.edu/~emamajek/WGSN/IAU-CSN.txt']),
]);

const bsc = tsv(bscT).filter((r) => r.HR);
const hdToHip = new Map();
for (const r of tsv(hipMainT)) if (r.HD) hdToHip.set(Number(r.HD), Number(r.HIP));
const hip2 = new Map();
for (const r of tsv(hip2T)) hip2.set(Number(r.HIP), r);
const rvByHip = new Map();
for (const r of tsv(rvT)) if (r.RV !== '') rvByHip.set(Number(r.HIP), Number(r.RV));

// --- IAU names ----------------------------------------------------------------------

/**
 * HIP or HR number to IAU name. The file has fixed-width columns counted in
 * bytes (UTF-8 Greek letters take two), so slice bytes, not characters.
 * Column starts come from the ASCII header line.
 */
const iauByHip = new Map(), iauByHr = new Map();
{
  const lines = Buffer.from(wgsnT, 'utf8').toString('latin1').split('\n');
  const head = lines.find((l) => l.startsWith('#Name/ASCII'));
  const col = (label) => head.indexOf(label);
  const cDes = col('Designation'), cId = col('ID');
  for (const line of lines) {
    if (!line || line.startsWith('#') || line.startsWith('$')) continue;
    const name = line.slice(0, 18).trim();
    const desig = line.slice(cDes, cId).trim();
    // The last columns are: band, HIP, HD, RA, Dec, date.
    const tail = /(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\d{4}-\d\d-\d\d)/.exec(line);
    const hip = tail ? tail[2] : '';
    if (!name) continue;
    if (/^\d+$/.test(hip)) iauByHip.set(Number(hip), name);
    const m = /^HR (\d+)$/.exec(desig);
    if (m) iauByHr.set(Number(m[1]), name);
  }
}

// --- nomenclature -------------------------------------------------------------------

const GREEK = {
  Alp: 'al', Bet: 'be', Gam: 'ga', Del: 'de', Eps: 'ep', Zet: 'ze', Eta: 'et', The: 'th', Iot: 'io',
  Kap: 'ka', Lam: 'la', Mu: 'mu', Nu: 'nu', Xi: 'xi', Omi: 'omi', Pi: 'pi', Rho: 'rh', Sig: 'si',
  Tau: 'ta', Ups: 'up', Phi: 'ph', Chi: 'ch', Psi: 'ps', Ome: 'ome',
};

/** BSC "Name" field (e.g. " 67Alp Vir", "Alp1Cen", " 33    Psc") to the "alVir" style. */
function nomenclature(name, hr) {
  const con = name.slice(-3).trim();
  const flam = name.slice(0, 3).trim();
  const bayer = name.slice(3, 6).trim();
  const sup = name.slice(6, 7).trim();
  if (bayer && GREEK[bayer] && con) return GREEK[bayer] + (sup ? '-' + sup : '') + con;
  if (flam && con) return flam + con;
  return 'HR' + hr;
}

// --- hand-written names ------------------------------------------------------------------

/**
 * Traditional names in astrological and navigational use that the IAU list
 * does not give (or gives in another spelling), keyed by nomenclature.
 * Western names: R. H. Allen, "Star Names: Their Lore and Meaning" (1899,
 * public domain). Nakshatra junction stars (yogataras): Burgess,
 * "Surya Siddhanta" (1860, public domain), ch. VIII.
 */
const EXTRA_NAMES = {
  alTau: ['Rohini'], etTau: ['Krittika'], beTau: ['El Nath'], zeTau: ['Al Hecka'],
  gaTau: ['Hyadum I'], 'de-1Tau': ['Hyadum II'],
  alOri: ['Ardra'], laOri: ['Mrigashira'],
  beGem: ['Punarvasu'], deCnc: ['Pushya', 'Asellus Australis', 'South Asellus'], gaCnc: ['North Asellus'],
  alLeo: ['Magha'], deLeo: ['Purva Phalguni'], beLeo: ['Uttara Phalguni'], etLeo: ['Al Jabhah'],
  epLeo: ['Algenubi'], thLeo: ['Coxa'],
  alVir: ['Citra', 'Chitra'], deVir: ['Auva'], deCrv: ['Hasta'],
  alBoo: ['Svati', 'Swati'], epBoo: ['Pulcherrima'],
  'al-2Lib': ['South Scale'], beLib: ['North Scale'],
  deSco: ['Anuradha'], alSco: ['Jyeshtha'], laSco: ['Mula'], 'be-1Sco': ['Graffias'],
  deSgr: ['Purva Ashadha'], siSgr: ['Uttara Ashadha', 'Pelagus'], omeSgr: ['Terebellum'], omiSgr: ['Manubrium'],
  alAql: ['Shravana'], laAqr: ['Shatabhisha'],
  alPeg: ['Purva Bhadrapada'], gaPeg: ['Uttara Bhadrapada'], zePsc: ['Revati'],
  beAri: ['Ashvini'], '41Ari': ['Bharani'],
  epHya: ['Ashlesha'],
  alLyr: ['Abhijit'], alCyg: ['Deneb Adige'], alUMi: ['Dhruva'],
  alPsc: ['Al Rischa', 'Al Rescha'], alAnd: ['Sirrah'], 'ga-1And': ['Almaak'], beCet: ['Deneb Kaitos'],
  etUMa: ['Benetnash'], gaDra: ['Etamin'], alOph: ['Ras Alhague'], 'al-1Her': ['Ras Algethi'],
  alCrB: ['Gemma'], 'al-1Cen': ['Rigel Kentaurus'], beCen: ['Agena'],
  'al-1Cap': ['Prima Giedi'], 'al-2Cap': ['Secunda Giedi', 'Giedi'],
  epCyg: ['Gienah Cygni'], zeAql: ['Deneb el Okab'],
};

/**
 * Non-stellar points. Positions ICRS J2000.
 * - Sgr A*: Reid & Brunthaler 2004, ApJ 616, 872 (VLBA position and proper
 *   motion; RA motion -3.151 mas/yr times cos dec); distance 8 kpc.
 * - M31: 2MASS centre (Skrutskie et al. 2006); radial velocity -300 km/s;
 *   distance 780 kpc (Stanek & Garnavich 1998).
 * - M87: ICRF3 VLBI position (Charlot et al. 2020); 16.4 Mpc; cz 1256 km/s.
 * - Virgo Cluster: centred on M87.
 * - Praesepe (M44): centre from Kharchenko et al. 2005, A&A 438, 1163;
 *   distance 187 pc (van Leeuwen 2009).
 * - Great Attractor: galactic l = 325.3, b = -7.2, cz = 4844 km/s
 *   (Kraan-Korteweg et al. 1996, Nature 379, 519); distance from H0 = 70.
 */
const MPC_PLX = (mpc) => 1 / (mpc * 1e6) * 1000; // parallax in mas
const SPECIAL = [
  { names: ['Galactic Center', 'Gal. Center'], nom: 'SgrA*', ra: hms(17, 45, 40.0409), dec: dms(-29, 0, 28.118), pmra: -3.151 * Math.cos(dms(-29, 0, 28.118) * Math.PI / 180), pmdec: -5.547, rv: 0, plx: 0.125, mag: 999.99 },
  { names: ['Andromeda Galaxy'], nom: 'M31', ra: hms(0, 42, 44.33), dec: dms(41, 16, 7.5), pmra: 0, pmdec: 0, rv: -300, plx: MPC_PLX(0.78), mag: 3.44 },
  { names: ['Messier 87'], nom: 'M87', ra: hms(12, 30, 49.42338), dec: dms(12, 23, 28.0439), pmra: 0, pmdec: 0, rv: 1256, plx: MPC_PLX(16.4), mag: 8.63 },
  { names: ['Virgo Cluster'], nom: 'VC', ra: hms(12, 30, 49.42338), dec: dms(12, 23, 28.0439), pmra: 0, pmdec: 0, rv: 0, plx: MPC_PLX(16.4), mag: 999.99 },
  { names: ['Praesepe Cluster', 'Praesepe'], nom: 'M44', ra: 130.054, dec: 19.621, pmra: -36.0, pmdec: -12.9, rv: 34.8, plx: 5.35, mag: 3.7 },
  // Clusters and nebulae named in astrological texts (Allen 1899; Robson,
  // "Fixed Stars and Constellations in Astrology", 1923). Centres from the
  // SEDS Messier and NGC listings (rounded to 0.1 arcmin), globular cluster
  // M22 from Harris (1996, 2010 ed.). Distances are rough; they only scale
  // the tiny annual parallax.
  { names: ['Pleiades'], nom: 'M45', ra: hms(3, 47, 0), dec: dms(24, 7, 0), pmra: 20, pmdec: -45, rv: 5.7, plx: 7.4, mag: 1.6 },
  { names: ['Facies'], nom: 'M22', ra: hms(18, 36, 23.94), dec: dms(-23, 54, 17.1), pmra: 0, pmdec: 0, rv: -146, plx: 0.31, mag: 5.1 },
  { names: ['Aculeus'], nom: 'M6', ra: hms(17, 40, 6), dec: dms(-32, 13, 0), pmra: 0, pmdec: 0, rv: 0, plx: 2.2, mag: 4.2 },
  { names: ['Acumen'], nom: 'M7', ra: hms(17, 53, 54), dec: dms(-34, 49, 0), pmra: 0, pmdec: 0, rv: 0, plx: 3.6, mag: 3.3 },
  { names: ['Spiculum'], nom: 'M8', ra: hms(18, 3, 48), dec: dms(-24, 23, 0), pmra: 0, pmdec: 0, rv: 0, plx: 0.8, mag: 6.0 },
  { names: ['Ensis'], nom: 'M42', ra: hms(5, 35, 24), dec: dms(-5, 27, 0), pmra: 0, pmdec: 0, rv: 0, plx: 2.5, mag: 4.0 },
  { names: ['Capulus'], nom: 'NGC869', ra: hms(2, 19, 0), dec: dms(57, 9, 0), pmra: 0, pmdec: 0, rv: 0, plx: 0.44, mag: 5.3 },
  { names: ['Copula'], nom: 'M51', ra: hms(13, 29, 54), dec: dms(47, 12, 0), pmra: 0, pmdec: 0, rv: 0, plx: MPC_PLX(8.6), mag: 8.4 },
  { names: ['Vertex'], nom: 'M31', ra: hms(0, 42, 44.33), dec: dms(41, 16, 7.5), pmra: 0, pmdec: 0, rv: -300, plx: MPC_PLX(0.78), mag: 3.44 },
  { names: ['Great Attractor'], nom: 'GA', ...galToIcrs(325.3, -7.2), pmra: 0, pmdec: 0, rv: 0, plx: MPC_PLX(4844 / 70), mag: 999.99 },
];

function hms(h, m, s) { return (h + m / 60 + s / 3600) * 15; }
function dms(d, m, s) { const sg = d < 0 || Object.is(d, -0) ? -1 : 1; return sg * (Math.abs(d) + m / 60 + s / 3600); }

/** Galactic to ICRS (Hipparcos definition of the galactic frame, ESA 1997 vol. 1, sec. 1.5.3). */
function galToIcrs(l, b) {
  const D = Math.PI / 180;
  // Rows: ICRS axes expressed in galactic coordinates (transpose of A_G).
  const A = [
    [-0.0548755604, +0.4941094279, -0.8676661490],
    [-0.8734370902, -0.4448296300, -0.1980763734],
    [-0.4838350155, +0.7469822445, +0.4559837762],
  ];
  const g = [Math.cos(b * D) * Math.cos(l * D), Math.cos(b * D) * Math.sin(l * D), Math.sin(b * D)];
  const r = [0, 1, 2].map((i) => A[i][0] * g[0] + A[i][1] * g[1] + A[i][2] * g[2]);
  let ra = Math.atan2(r[1], r[0]) / D;
  if (ra < 0) ra += 360;
  return { ra, dec: Math.asin(r[2]) / D };
}

// --- astrometry ----------------------------------------------------------------------

/** Move a Hipparcos (epoch 1991.25) position to epoch J2000 along the space motion. */
function toJ2000(raDeg, decDeg, pmra, pmdec, plx, rv) {
  const D = Math.PI / 180;
  const years = 2000.0 - 1991.25;
  const a = raDeg * D, d = decDeg * D;
  const u = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  const eRa = [-Math.sin(a), Math.cos(a), 0];
  const eDec = [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)];
  const k = D / 3.6e6; // mas to radians
  // Radial motion as a fraction of the distance per year (4.740470446 km/s = 1 AU/yr).
  const radial = plx > 0 ? (rv / 4.740470446) * (plx / 1000) * (D / 3600) : 0;
  const v = [0, 1, 2].map((i) => (eRa[i] * pmra + eDec[i] * pmdec) * k + u[i] * radial);
  const p = [0, 1, 2].map((i) => u[i] + v[i] * years);
  const n = Math.hypot(...p);
  const q = p.map((x) => x / n);
  let ra = Math.atan2(q[1], q[0]) / D;
  if (ra < 0) ra += 360;
  const dec = Math.asin(q[2]) / D;
  // Proper motion keeps its space velocity; re-project onto the new tangent plane.
  const a2 = ra * D, d2 = dec * D;
  const eRa2 = [-Math.sin(a2), Math.cos(a2), 0];
  const eDec2 = [-Math.sin(d2) * Math.cos(a2), -Math.sin(d2) * Math.sin(a2), Math.cos(d2)];
  const scale = 1 / n; // distance grows by n
  const pmra2 = (eRa2[0] * v[0] + eRa2[1] * v[1]) / k * scale;
  const pmdec2 = (eDec2[0] * v[0] + eDec2[1] * v[1] + eDec2[2] * v[2]) / k * scale;
  return { ra, dec, pmra: pmra2, pmdec: pmdec2, plx: plx * scale };
}

function sexaRa(s) { const [h, m, x] = s.split(/\s+/).map(Number); return hms(h, m, x); }
function sexaDec(s) {
  const neg = s.trim().startsWith('-');
  const [d, m, x] = s.replace(/^[+-]/, '').split(/\s+/).map(Number);
  return (neg ? -1 : 1) * (d + m / 60 + (x || 0) / 3600);
}

// --- assemble -----------------------------------------------------------------------------

const out = [];
const seenNom = new Set();
for (const r of bsc) {
  const hr = Number(r.HR);
  const vmag = num(r.Vmag);
  const nom = nomenclature(r.Name.padStart(10, ' ').slice(0, 10), hr);
  const hip = hdToHip.get(Number(r.HD));
  const iau = (hip && iauByHip.get(hip)) || iauByHr.get(hr);
  const names = [...new Set([iau, ...(EXTRA_NAMES[nom] ?? [])].filter(Boolean))];
  if (!(vmag <= MAG_LIMIT) && names.length === 0) continue;
  let star;
  const h = hip && hip2.get(hip);
  const rv = (hip && rvByHip.get(hip)) ?? (Number.isFinite(num(r.RadVel)) ? num(r.RadVel) : 0);
  if (h && h.RArad) {
    const plx = Math.max(0, num(h.Plx));
    star = { ...toJ2000(num(h.RArad), num(h.DErad), num(h.pmRA), num(h.pmDE), plx, rv), rv };
  } else {
    if (!r.RAJ2000) continue;
    const plx = Number.isFinite(num(r.Parallax)) && num(r.Parallax) > 0 ? num(r.Parallax) * 1000 : 0;
    star = { ra: sexaRa(r.RAJ2000), dec: sexaDec(r.DEJ2000), pmra: num(r.pmRA) * 1000 || 0, pmdec: num(r.pmDE) * 1000 || 0, plx, rv };
  }
  out.push({ names, nom, hr, ...star, mag: vmag });
}

// BSC lists some double stars twice under one designation (Castor A and B
// are both "Alp Gem"). The brighter component keeps the designation and the
// names; the other one is listed as "HR nnnn".
const byNom = new Map();
for (const s of out) {
  const prev = byNom.get(s.nom);
  if (!prev) { byNom.set(s.nom, s); continue; }
  const [keep, other] = prev.mag <= s.mag ? [prev, s] : [s, prev];
  keep.names = [...new Set([...keep.names, ...other.names])];
  other.names = [];
  other.nom = 'HR' + other.hr;
  byNom.set(keep.nom, keep);
}
void seenNom;
for (let i = out.length - 1; i >= 0; i--) {
  const s = out[i];
  if (s.names.length === 0 && !(s.mag <= MAG_LIMIT)) out.splice(i, 1);
}

// Named stars first, brightest first; then the unnamed ones.
out.sort((a, b) => (b.names.length > 0) - (a.names.length > 0) || a.mag - b.mag);
for (const s of SPECIAL) out.push(s);

const f = (x, d) => {
  const s = x.toFixed(d);
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
};
const lines = out.map((s) => [
  s.names.join('|'), s.nom, f(s.ra, 8), f(s.dec, 8), f(s.pmra, 2), f(s.pmdec, 2), f(s.rv, 1),
  s.plx < 0.01 ? s.plx.toPrecision(4) : f(s.plx, 3), f(s.mag, 2),
].join(';'));

const header = `/**
 * Built-in fixed star catalogue. Generated by scripts/build-stars.mjs; do not edit.
 *
 * Sources: Yale Bright Star Catalogue 5th ed. (public domain), Hipparcos New
 * Reduction (van Leeuwen 2007), Pulkovo radial velocities (Gontcharov 2006),
 * IAU Catalog of Star Names (WGSN), and the hand-written names and points
 * listed in the build script.
 *
 * Line format: names|...;nomenclature;RA;Dec (ICRS J2000, deg);
 * pmRA*cos(dec);pmDec (mas/yr);radial velocity (km/s);parallax (mas);V mag
 */
`;
const body = `export const STAR_DATA = ${JSON.stringify(lines.join('\n'))};\n`;
writeFileSync(join(root, 'src', 'data', 'stars-data.ts'), header + body);
console.log(`stars: ${out.length}, named: ${out.filter((s) => s.names.length).length}, bytes: ${(header + body).length}`);
