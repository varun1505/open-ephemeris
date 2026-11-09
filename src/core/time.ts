/**
 * Calendar and time scales: Julian day numbers, Delta T, UTC with leap seconds.
 */

import { OBSERVED_1955, OBSERVED_1955_START, SMH2016, USNO_MONTHLY, USNO_START } from './deltat-data.ts';
import { state } from '../state.ts';

export const SE_JUL_CAL = 0;
export const SE_GREG_CAL = 1;

// Shifting by whole 400-year (Gregorian) or 4-year (Julian) cycles keeps the
// classic algorithms in their valid range for any year.
const GREG_CYCLE_YEARS = 4000, GREG_CYCLE_DAYS = 1460970;
const JUL_CYCLE_YEARS = 4000, JUL_CYCLE_DAYS = 1461000;

/** Julian day number for a calendar date. `hour` is decimal hours. */
export function julday(year: number, month: number, day: number, hour: number, gregflag: number): number {
  const greg = gregflag === SE_GREG_CAL;
  let shift = 0;
  let y = year;
  while (y < -4000) { y += greg ? GREG_CYCLE_YEARS : JUL_CYCLE_YEARS; shift++; }
  let m = month;
  if (m <= 2) { y -= 1; m += 12; }
  let b = 0;
  if (greg) {
    const a = Math.floor(y / 100);
    b = 2 - a + Math.floor(a / 4);
  }
  const jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5 + hour / 24;
  return jd - shift * (greg ? GREG_CYCLE_DAYS : JUL_CYCLE_DAYS);
}

export interface CalendarDate { year: number; month: number; day: number; hour: number }

/** Calendar date for a Julian day number. */
export function revjul(jd: number, gregflag: number): CalendarDate {
  const greg = gregflag === SE_GREG_CAL;
  let shift = 0;
  let j = jd;
  while (j < 0) { j += greg ? GREG_CYCLE_DAYS : JUL_CYCLE_DAYS; shift++; }
  const jp = j + 0.5;
  const z = Math.floor(jp);
  const f = jp - z;
  let a = z;
  if (greg) {
    const alpha = Math.floor((z - 1867216.25) / 36524.25);
    a = z + 1 + alpha - Math.floor(alpha / 4);
  }
  const b = a + 1524;
  const c = Math.floor((b - 122.1) / 365.25);
  const d = Math.floor(365.25 * c);
  const e = Math.floor((b - d) / 30.6001);
  const dayf = b - d - Math.floor(30.6001 * e) + f;
  const day = Math.floor(dayf);
  const month = e < 14 ? e - 1 : e - 13;
  let year = month > 2 ? c - 4716 : c - 4715;
  year -= shift * (greg ? GREG_CYCLE_YEARS : JUL_CYCLE_YEARS);
  return { year, month, day, hour: (dayf - day) * 24 };
}

/** Decimal year for a Julian day, in the Gregorian sense used by Delta T tables. */
function decimalYear(jd: number): number {
  return 2000 + (jd - 2451544.5) / 365.2425;
}

/** Long-term parabola of SMH2016. */
const smhParabola = (y: number) => {
  const u = (y - 1825) / 100;
  return -320 + 32.5 * u * u;
};

function smhSpline(y: number): number {
  for (const [k0, k1, a0, a1, a2, a3] of SMH2016) {
    if (y >= k0 && y < k1) {
      const t = (y - k0) / (k1 - k0);
      return a0 + t * (a1 + t * (a2 + t * a3));
    }
  }
  const last = SMH2016[SMH2016.length - 1]!;
  return last[2] + last[3] + last[4] + last[5];
}

const SPLINE_START = SMH2016[0]![0];
const BLEND_START = 1952.4;
const USNO_START_YEAR = USNO_START.year + (USNO_START.month - 1) / 12;
const USNO_END_YEAR = USNO_START_YEAR + (USNO_MONTHLY.length - 1) / 12;
const USNO_LAST = USNO_MONTHLY[USNO_MONTHLY.length - 1]!;
const USNO_SLOPE = (USNO_LAST - USNO_MONTHLY[USNO_MONTHLY.length - 13]!); // s per year

// Before the spline: the long-term parabola, shifted to join the spline.
const PAST_OFFSET = smhSpline(SPLINE_START) - smhParabola(SPLINE_START);

/**
 * Tidal correction before 1955. Historical Delta T depends on the Moon's
 * tidal acceleration (ndot) assumed by the lunar ephemeris. The standard
 * adjustment (Explanatory Supplement, 3rd ed., sec. 3.6; Morrison & Stephenson
 * 2004) is -0.91072 * (ndot - ndot0) * ((y - 1955) / 100)^2 seconds, where
 * ndot0 = -25.85 is the value the Stephenson-Morrison-Hohenkerk 2016 model
 * assumes. The default ndot is -25.936, the value of the DE431-based files
 * sweph uses; set_tid_acc changes it.
 */
export const TIDAL_DEFAULT = -25.936;
const SMH_NDOT = -25.85;
const tidal = (y: number) => {
  if (y >= 1955) return 0;
  const ndot = state.tidAcc === SE_TIDAL_AUTOMATIC ? TIDAL_DEFAULT : state.tidAcc;
  const t = (y - 1955) / 100;
  return -0.91072 * (ndot - SMH_NDOT) * t * t;
};

// After the observations: blend from the last observed value into the parabola
// with a linear correction. Any future Delta T is a prediction.
const FAR_START = 2500;
const FAR_SLOPE = -1.1381;
const FAR_AT_5000 = -3150.71;
const far = (y: number) => smhParabola(y) + FAR_AT_5000 + FAR_SLOPE * (y - 5000);
const farSlope = (y: number) => 2 * 32.5 * (y - 1825) / 10000 + FAR_SLOPE;

function hermite(y: number, y0: number, v0: number, s0: number, y1: number, v1: number, s1: number): number {
  const h = y1 - y0;
  const t = (y - y0) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * h * s0 + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * h * s1;
}

/** Delta T = TT - UT in seconds for a decimal year. */
const SE_TIDAL_AUTOMATIC = 999999;

export function deltaTSecondsForYear(y: number): number {
  if (y < SPLINE_START) return smhParabola(y) + PAST_OFFSET + tidal(y);
  if (y < BLEND_START) return smhSpline(y) + tidal(y);
  if (y < OBSERVED_1955_START) {
    // Join the spline to the observed series without a jump.
    const s0 = (smhSpline(BLEND_START + 0.01) + tidal(BLEND_START + 0.01) - smhSpline(BLEND_START) - tidal(BLEND_START)) / 0.01;
    const s1 = OBSERVED_1955[1]! - OBSERVED_1955[0]!;
    return hermite(y, BLEND_START, smhSpline(BLEND_START) + tidal(BLEND_START), s0, OBSERVED_1955_START, OBSERVED_1955[0]!, s1);
  }
  if (y < USNO_START_YEAR) {
    const x = y - OBSERVED_1955_START;
    const i = Math.min(Math.floor(x), OBSERVED_1955.length - 2);
    const f = x - i;
    const v = OBSERVED_1955[i]! * (1 - f) + OBSERVED_1955[i + 1]! * f;
    // Join the monthly series smoothly in its first month.
    return v;
  }
  if (y <= USNO_END_YEAR) {
    const x = (y - USNO_START_YEAR) * 12;
    const i = Math.min(Math.floor(x), USNO_MONTHLY.length - 2);
    const f = x - i;
    return USNO_MONTHLY[i]! * (1 - f) + USNO_MONTHLY[i + 1]! * f;
  }
  if (y < FAR_START) {
    return hermite(y, USNO_END_YEAR, USNO_LAST, USNO_SLOPE, FAR_START, far(FAR_START), farSlope(FAR_START));
  }
  return far(y);
}

/** Delta T in days for a Julian day in UT, honouring a user-defined value. */
export function deltat(jdUt: number): number {
  if (state.deltaTUserDef !== null) return state.deltaTUserDef;
  return deltaTSecondsForYear(decimalYear(jdUt)) / 86400;
}

export const utToTt = (jdUt: number) => jdUt + deltat(jdUt);

/** Inverse of utToTt by fixed-point iteration. */
export function ttToUt(jdTt: number): number {
  let ut = jdTt - deltat(jdTt);
  for (let i = 0; i < 3; i++) ut = jdTt - deltat(ut);
  return ut;
}

export function dayOfWeek(jd: number): number {
  // Monday = 0 ... Sunday = 6.
  return ((Math.floor(jd - 2433282 - 1.5) % 7) + 7) % 7;
}

/**
 * Leap seconds: dates (as YYYYMMDD) at which TAI - UTC increased by one second.
 * Before 1972 UTC is treated as UT1.
 */
const LEAP_DATES = [
  19720701, 19730101, 19740101, 19750101, 19760101, 19770101, 19780101, 19790101,
  19800101, 19810701, 19820701, 19830701, 19850701, 19880101, 19900101, 19910101,
  19920701, 19930701, 19940701, 19960101, 19970701, 19990101, 20060101, 20090101,
  20120701, 20150701, 20170101,
];
/** TAI - UTC on 1972-01-01. */
const TAI_UTC_1972 = 10;
const TT_TAI = 32.184;
const JD_1972 = 2441317.5;

function taiMinusUtc(ymd: number): number {
  let n = TAI_UTC_1972;
  for (const d of LEAP_DATES) if (ymd >= d) n++;
  return n;
}

export interface JdPair { et: number; ut: number }

/**
 * UTC calendar date to [TT, UT1] Julian days. Returns null when the seconds
 * value is invalid for that date.
 */
export function utcToJd(
  y: number, m: number, d: number, h: number, min: number, sec: number, gregflag: number,
): JdPair | null {
  const jd0 = julday(y, m, d, 0, gregflag);
  const ymd = y * 10000 + m * 100 + d;
  if (jd0 < JD_1972 || gregflag !== SE_GREG_CAL) {
    const ut = jd0 + (h + min / 60 + sec / 3600) / 24;
    return { ut, et: ut + deltat(ut) };
  }
  if (sec >= 60) {
    // A 60th second is only valid on the last minute of a leap-second day.
    const next = revjul(jd0 + 1, gregflag);
    const nextYmd = next.year * 10000 + next.month * 100 + next.day;
    if (!(h === 23 && min === 59 && taiMinusUtc(nextYmd) > taiMinusUtc(ymd) && sec < 61)) return null;
  }
  const dat = taiMinusUtc(ymd);
  const et = jd0 + (h * 3600 + min * 60 + sec + dat + TT_TAI) / 86400;
  return { et, ut: ttToUt(et) };
}

export interface DateTime { year: number; month: number; day: number; hour: number; minute: number; second: number }

function splitDay(jd: number, gregflag: number, extraSecond = 0): DateTime {
  const r = revjul(jd, gregflag);
  let secs = r.hour * 3600 + extraSecond;
  const hour = Math.floor(secs / 3600);
  secs -= hour * 3600;
  const minute = Math.floor(secs / 60);
  return { year: r.year, month: r.month, day: r.day, hour, minute, second: secs - minute * 60 };
}

/** TT Julian day to a UTC calendar date. */
export function jdetToUtc(et: number, gregflag: number): DateTime {
  const ut = ttToUt(et);
  if (ut < JD_1972 || gregflag !== SE_GREG_CAL) return splitDay(ut, gregflag);
  // A UTC day D starts at TAI = D + (TAI-UTC on D). Find the day that contains
  // this instant, then count seconds from its start. On a day that ends with a
  // leap second the count runs to 86401, and the last second reads 23:59:60.
  const tai = et - TT_TAI / 86400;
  const datOf = (dayStart: number) => {
    const r = revjul(dayStart, gregflag);
    return taiMinusUtc(r.year * 10000 + r.month * 100 + r.day);
  };
  let day = Math.floor(tai - 0.5) + 0.5;
  if (tai < day + datOf(day) / 86400) day -= 1;
  const secs = (tai - day) * 86400 - datOf(day);
  // 1e-4 s absorbs the rounding of a Julian day stored as a double.
  const leapDay = datOf(day + 1) > datOf(day);
  if (leapDay && secs >= 86400 - 1e-4) {
    const r = revjul(day, gregflag);
    return { year: r.year, month: r.month, day: r.day, hour: 23, minute: 59, second: 60 + Math.max(0, secs - 86400) };
  }
  return splitDay(day + secs / 86400, gregflag);
}

export function jdut1ToUtc(ut: number, gregflag: number): DateTime {
  return jdetToUtc(ut + deltat(ut), gregflag);
}

/** Shift a local date-time by a time zone (hours east of UTC) to get UTC. */
export function utcTimeZone(
  y: number, m: number, d: number, h: number, min: number, sec: number, tz: number,
): DateTime {
  const whole = Math.floor(sec);
  const frac = sec - whole;
  const jd = julday(y, m, d, 0, SE_GREG_CAL) + (h * 3600 + min * 60 + whole - tz * 3600) / 86400;
  const r = splitDay(jd + 1e-9, SE_GREG_CAL);
  return { ...r, second: Math.floor(r.second + 1e-6) + frac };
}
