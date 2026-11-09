/**
 * Fixed stars: catalogue records, name lookup, and apparent positions.
 *
 * A star moves on a straight line through space (space motion) from its
 * catalogue position at J2000: proper motion and radial velocity give the
 * velocity, the parallax gives the distance. The observer-to-star vector
 * then gets light deflection by the Sun and aberration, and the shared
 * swe_calc output pipeline adds precession, nutation, sidereal, xyz, speeds.
 * Formulas: Explanatory Supplement to the Astronomical Almanac (3rd ed.,
 * ch. 7), and IERS Conventions 2010 for the frame bias.
 *
 * Two catalogue sources:
 * - a `sefstars.txt` file in the user's ephemeris path (the file sweph
 *   users already have), parsed from its documented CSV layout;
 * - otherwise the built-in catalogue in src/data/stars-data.ts, built from
 *   public data by scripts/build-stars.mjs.
 */

import { aberrate, deflect } from './apparent.ts';
import { calcCustomTT, F, observerState, type CalcResult } from './calc.ts';
import { DEG, J2000, KM_PER_AU, Vec3, add, cross, norm, scale, sub } from './math.ts';
import { getEngine } from '../engine/index.ts';
import { state } from '../state.ts';
import { fk4ToFk5 } from './stars-fk4.ts';

export interface StarRecord {
  /** Traditional name, may be empty. */
  name: string;
  /** Nomenclature (Bayer/Flamsteed or catalogue id), e.g. "alVir". */
  nom: string;
  /** Catalogue frame: 'ICRS', '2000' (FK5 / mean J2000) or '1950' (FK4). */
  frame: string;
  /** Right ascension and declination at J2000, degrees. */
  ra: number;
  dec: number;
  /** Proper motion, mas/yr; RA motion already multiplied by cos(dec). */
  pmra: number;
  pmdec: number;
  /** Radial velocity, km/s. */
  rv: number;
  /** Parallax, mas. */
  plx: number;
  mag: number;
  /** True when the file line had too few fields. */
  incomplete?: boolean;
}

// --- sefstars.txt format ---------------------------------------------------------

/**
 * Parse the sefstars.txt CSV layout: name, nomenclature, equinox, RA h m s,
 * Dec d m s, pm RA (mas/yr * cos dec), pm Dec (mas/yr), radial velocity
 * (km/s), parallax (mas), magnitude V, then optional fields we ignore.
 * Lines starting with '#' and blank lines are skipped.
 */
export function parseStarFile(text: string): StarRecord[] {
  const out: StarRecord[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.startsWith('#')) continue;
    const f = raw.split(',').map((x) => x.trim());
    const name = f[0] ?? '', nom = f[1] ?? '';
    if (f.length < 14) {
      out.push({ name, nom, frame: '', ra: 0, dec: 0, pmra: 0, pmdec: 0, rv: 0, plx: 0, mag: 0, incomplete: true });
      continue;
    }
    const num = (i: number) => Number.parseFloat(f[i]!) || 0;
    const ra = (num(3) + num(4) / 60 + num(5) / 3600) * 15;
    const neg = f[6]!.startsWith('-');
    const dec = (Math.abs(num(6)) + num(7) / 60 + num(8) / 3600) * (neg ? -1 : 1);
    out.push({
      name, nom, frame: f[2]!.toUpperCase(), ra, dec,
      pmra: num(9), pmdec: num(10), rv: num(11), plx: num(12), mag: num(13),
    });
  }
  return out;
}

// --- catalogue and name lookup ------------------------------------------------------

const squash = (s: string) => s.replace(/ /g, '');
const lowerKey = (s: string) => squash(s).toLowerCase();

export interface LookupResult {
  rec: StarRecord | null;
  error: string;
}

export class StarCatalogue {
  readonly records: StarRecord[];
  /** Records sorted by nomenclature, consecutive duplicates removed (fixstar2 numbering). */
  readonly sorted: StarRecord[];
  private readonly keys: string[];
  readonly fromFile: boolean;

  /**
   * `fromFile` selects sweph's exact rules for a sefstars.txt file. The
   * built-in catalogue prefers exact name matches before prefix matches.
   */
  constructor(records: StarRecord[], fromFile: boolean) {
    this.records = records;
    this.fromFile = fromFile;
    this.keys = records.map((r) => lowerKey(r.name));
    const kept = records.filter((r, i) => i === 0 || records[i - 1]!.nom !== r.nom);
    // Byte order, like C strcmp; Array.prototype.sort is stable.
    this.sorted = kept.slice().sort((a, b) => (a.nom < b.nom ? -1 : a.nom > b.nom ? 1 : 0));
  }

  /** swe_fixstar / swe_fixstar_ut / swe_fixstar_mag name rules. */
  lookupV1(input: string): LookupResult {
    const key = squash(input ?? '');
    if (!key) return { rec: null, error: 'swe_fixstar(): star name empty' };
    const notFound = { rec: null, error: `star ${input} not found` };
    if (/^[0-9]/.test(key)) {
      const n = Number.parseInt(key, 10);
      return n >= 1 && n <= this.records.length ? this.check(this.records[n - 1]!) : notFound;
    }
    const comma = key.indexOf(',');
    if (comma === 0) {
      const nk = key.slice(1);
      const exact = this.fromFile ? undefined : this.findNom(this.records, nk);
      const hit = exact ?? this.records.find((r) => r.nom.startsWith(nk));
      return hit ? this.check(hit) : notFound;
    }
    const tk = (comma > 0 ? key.slice(0, comma) : key).toLowerCase();
    if (!this.fromFile) {
      const i = this.keys.indexOf(tk);
      if (i >= 0) return this.check(this.records[i]!);
    }
    const i = this.keys.findIndex((k) => k.startsWith(tk));
    return i >= 0 ? this.check(this.records[i]!) : notFound;
  }

  /** swe_fixstar2 family name rules: exact matches only, sorted numbering. */
  lookupV2(input: string): LookupResult {
    const key = squash(input ?? '');
    if (!key) return { rec: null, error: 'swe_fixstar(): star name empty' };
    if (/^[0-9]/.test(key)) {
      const n = Number.parseInt(key, 10);
      if (n > 0) {
        if (n <= this.sorted.length) return this.check(this.sorted[n - 1]!);
        return { rec: null, error: `error, swe_fixstar(): sequential fixed star number ${n} is not available` };
      }
    }
    const comma = key.indexOf(',');
    if (comma >= 0) {
      const nk = key.slice(comma);
      const hit = this.findNom(this.sorted, nk.slice(1));
      return hit ? this.check(hit) : { rec: null, error: `error, swe_fixstar(): could not find star name ${nk}` };
    }
    const tk = key.toLowerCase();
    // Several records may share a name (Revati is zePsc and zePscA); sweph
    // then takes the one with the lowest designation.
    let best: StarRecord | null = null;
    for (let i = 0; i < this.records.length; i++) {
      if (this.keys[i] !== tk) continue;
      const r = this.records[i]!;
      if (!best || r.nom < best.nom) best = r;
    }
    return best ? this.check(best) : { rec: null, error: `error, swe_fixstar(): could not find star name ${tk}` };
  }

  /**
   * Exact nomenclature match. The built-in catalogue numbers components
   * ("al-1Cen") where sefstars.txt often does not ("alCen"), so it also
   * accepts the designation without the component number.
   */
  private findNom(list: StarRecord[], nk: string): StarRecord | undefined {
    const hit = list.find((r) => r.nom === nk);
    if (hit || this.fromFile) return hit;
    return list.find((r) => r.nom.replace(/-\d/, '') === nk);
  }

  private check(rec: StarRecord): LookupResult {
    if (rec.incomplete) return { rec: null, error: `data of star '${rec.name},${rec.nom}' incomplete` };
    return { rec, error: '' };
  }
}

// --- catalogue selection -------------------------------------------------------------

let builtin: StarCatalogue | null = null;
let builtinLoader: (() => StarRecord[]) | null = null;

/** Register the built-in catalogue (kept separate so the data loads lazily). */
export function setBuiltinStars(loader: () => StarRecord[]): void {
  builtinLoader = loader;
  builtin = null;
}

const fileCache = new Map<string, { mtime: number; cat: StarCatalogue | null }>();

interface NodeFs {
  statSync(p: string, o?: { throwIfNoEntry?: boolean }): { mtimeMs: number; isFile(): boolean } | undefined;
  readFileSync(p: string, enc: string): string;
}

/** Node's fs module when running under Node, else null (browsers, workers). */
function nodeFs(): NodeFs | null {
  const proc = (globalThis as { process?: { getBuiltinModule?: (m: string) => unknown } }).process;
  try {
    return (proc?.getBuiltinModule?.('node:fs') as NodeFs | undefined) ?? null;
  } catch {
    return null;
  }
}

/** The user's sefstars.txt from the ephemeris path, if there is one. */
function fileCatalogue(): StarCatalogue | null {
  const path = state.ephePath;
  if (!path) return null;
  const fs = nodeFs();
  if (!fs) return null;
  // sweph accepts several directories separated by ':' (';' on Windows).
  const dirs = path.split(path.includes(';') ? ';' : ':').filter(Boolean);
  for (const d of dirs) {
    const file = d.replace(/[\\/]+$/, '') + '/sefstars.txt';
    let st;
    try { st = fs.statSync(file, { throwIfNoEntry: false }); } catch { st = undefined; }
    if (!st || !st.isFile()) continue;
    const hit = fileCache.get(file);
    if (hit && hit.mtime === st.mtimeMs) return hit.cat;
    let cat: StarCatalogue | null = null;
    try {
      cat = new StarCatalogue(parseStarFile(fs.readFileSync(file, 'latin1')), true);
    } catch {
      cat = null;
    }
    fileCache.set(file, { mtime: st.mtimeMs, cat });
    if (cat) return cat;
  }
  return null;
}

/** The catalogue in use: the user's file if present, else the built-in one. */
export function activeCatalogue(): StarCatalogue {
  const f = fileCatalogue();
  if (f) return f;
  if (!builtin) builtin = new StarCatalogue(builtinLoader ? builtinLoader() : [], false);
  return builtin;
}

// --- positions ---------------------------------------------------------------------------

/** Barycentric distance (AU) used when the parallax is zero or unknown. */
const NO_PARALLAX_DIST = 1e9;
/** AU per parsec. */
const AU_PER_PC = 206264.80624709636;

interface StarMotion { r0: Vec3; v: Vec3 }

/** Rotation vector from FK5 to ICRS, radians. */
const MAS = DEG / 3.6e6;
const FK5_TO_ICRS: Vec3 = [-26.719998539 * MAS, 25.717134398 * MAS, -8.299815357 * MAS];

const motionCache = new WeakMap<StarRecord, StarMotion>();

/** ICRS barycentric position at J2000 (AU) and velocity (AU/day). */
export function starMotion(rec: StarRecord): StarMotion {
  const hit = motionCache.get(rec);
  if (hit) return hit;
  let { ra, dec, pmra, pmdec, rv, plx } = rec;
  if (rec.frame === '1950') ({ ra, dec, pmra, pmdec, rv, plx } = fk4ToFk5(ra, dec, pmra, pmdec, rv, plx));
  const a = ra * DEG, d = dec * DEG;
  const ca = Math.cos(a), sa = Math.sin(a), cd = Math.cos(d), sd = Math.sin(d);
  const u: Vec3 = [cd * ca, cd * sa, sd];
  const eRa: Vec3 = [-sa, ca, 0];
  const eDec: Vec3 = [-sd * ca, -sd * sa, cd];
  const dist = plx > 0 ? AU_PER_PC / (plx / 1000) : NO_PARALLAX_DIST;
  // mas/yr to radians per day.
  const k = DEG / 3.6e6 / 365.25;
  const vr = rv * 86400 / KM_PER_AU;
  let r0 = scale(u, dist);
  let v = add(add(scale(eRa, pmra * k * dist), scale(eDec, pmdec * k * dist)), scale(u, vr));
  if (rec.frame !== 'ICRS') {
    // FK5 (J2000) to ICRS: a small fixed rotation r' = r + w x r. The
    // vector w was measured from sweph's output for test stars spread over
    // the sky (residual below 1e-5 mas), so '2000' entries agree with it.
    r0 = add(r0, cross(FK5_TO_ICRS, r0));
    v = add(v, cross(FK5_TO_ICRS, v));
  }
  const m = { r0, v };
  motionCache.set(rec, m);
  return m;
}

/** Apparent observer-to-star vector in the ICRS (AU), for the normalised flags. */
function starIcrs(rec: StarRecord, tt: number, flags: number): Vec3 {
  const { r0, v } = starMotion(rec);
  const obs = observerState(tt, flags);
  const r = add(r0, scale(v, tt - J2000));
  const rel = sub(r, obs.pos);
  const dist = norm(rel);
  let p = scale(rel, 1 / dist);
  if (!(flags & F.NOGDEFL)) {
    const sun = getEngine().barycentric('Sun', tt).pos;
    p = deflect(p, sub(r, sun), sub(obs.pos, sun));
  }
  if (!(flags & F.NOABERR)) p = aberrate(p, obs.vel);
  return scale(p, dist);
}

/** Star position on TT with swe_calc flags. Speeds only with SEFLG_SPEED, as in sweph. */
export function starCalcTT(rec: StarRecord, tt: number, iflag: number): CalcResult {
  const work = (iflag & F.SPEED) ? iflag : iflag & ~F.SPEED3;
  const r = calcCustomTT(tt, work, (t, fl) => starIcrs(rec, t, fl));
  return { flag: iflag, error: '', data: r.data };
}
