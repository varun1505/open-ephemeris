/** Dates, time scales, sidereal time, equation of time. */

import * as T from '../core/time.ts';
import { gastDeg, gmstDeg } from '../core/frames.ts';
import { calcTT, F } from '../core/calc.ts';
import { degnorm } from '../core/math.ts';

export interface DateObject { year: number; month: number; day: number; hour: number }
export interface DateObject2 extends DateObject { minute: number; second: number }

export function julday(year: number, month: number, day: number, hour: number, gregflag: number): number {
  return T.julday(year, month, day, hour, gregflag);
}

export function revjul(tjd: number, gregflag: number): DateObject {
  return T.revjul(tjd, gregflag);
}

/** Validates a date and converts it to a Julian day. flag is -1 for an invalid date. */
export function date_conversion(
  year: number, month: number, day: number, hour: number, calendar: string,
): { flag: number; data: number } {
  const greg = calendar === 'g' ? T.SE_GREG_CAL : T.SE_JUL_CAL;
  const jd = T.julday(year, month, day, hour, greg);
  const back = T.revjul(jd, greg);
  const ok = back.year === year && back.month === month && back.day === day;
  return { flag: ok ? 0 : -1, data: jd };
}

/** Day of week: Monday = 0 ... Sunday = 6. */
export function day_of_week(jd: number): number {
  return T.dayOfWeek(jd);
}

export function deltat(tjd: number): number {
  return T.deltat(tjd);
}

export function deltat_ex(tjd: number, _ephe: number): { error: string; data: number } {
  return { error: '', data: T.deltat(tjd) };
}

export function utc_to_jd(
  iyear: number, imonth: number, iday: number, ihour: number, imin: number, dsec: number, gregflag: number,
): { flag: number; error: string; data: [number, number] } {
  const check = T.revjul(T.julday(iyear, imonth, iday, 0, gregflag), gregflag);
  if (check.year !== iyear || check.month !== imonth || check.day !== iday) {
    return { flag: -1, error: `invalid date: year = ${iyear}, month = ${imonth}, day = ${iday}`, data: [0, 0] };
  }
  if (ihour < 0 || ihour > 23 || imin < 0 || imin > 59 || dsec < 0 || dsec >= 61) {
    return { flag: -1, error: `invalid time: ${ihour}:${imin}:${dsec.toFixed(2)}`, data: [0, 0] };
  }
  const r = T.utcToJd(iyear, imonth, iday, ihour, imin, dsec, gregflag);
  if (!r) {
    const p = (n: number) => String(n).padStart(2, '0');
    return { flag: -1, error: `invalid time (no leap second!): ${p(ihour)}:${p(imin)}:${dsec.toFixed(2).padStart(5, '0')}`, data: [0, 0] };
  }
  return { flag: 0, error: '', data: [r.et, r.ut] };
}

export function jdet_to_utc(tjd_et: number, gregflag: number): DateObject2 {
  return T.jdetToUtc(tjd_et, gregflag);
}

export function jdut1_to_utc(tjd_ut: number, gregflag: number): DateObject2 {
  return T.jdut1ToUtc(tjd_ut, gregflag);
}

export function utc_time_zone(
  iyear: number, imonth: number, iday: number, ihour: number, imin: number, dsec: number, d_timezone: number,
): DateObject2 {
  return T.utcTimeZone(iyear, imonth, iday, ihour, imin, dsec, d_timezone);
}

/** Greenwich apparent sidereal time in hours. */
export function sidtime(tjd_ut: number): number {
  return gastDeg(tjd_ut, T.utToTt(tjd_ut)) / 15;
}

/** Sidereal time in hours, with caller-supplied obliquity and nutation (degrees). */
export function sidtime0(tjd_ut: number, eps: number, nut: number): number {
  const gmst = gmstDeg(tjd_ut, T.utToTt(tjd_ut));
  return degnorm(gmst + nut * Math.cos(eps * Math.PI / 180)) / 15;
}

/** Equation of time E = LAT - LMT, in days. */
function equationOfTime(ut: number): number {
  const tt = T.utToTt(ut);
  const ra = calcTT(tt, 0, F.EQUATORIAL).data[0];
  const ha = degnorm(gastDeg(ut, tt) - ra);
  const lat = ha / 15 + 12;
  const lmt = ((ut + 0.5) % 1) * 24;
  let e = lat - lmt;
  while (e > 12) e -= 24;
  while (e < -12) e += 24;
  return e / 24;
}

export function time_equ(tjd_ut: number): { flag: number; error: string; data: number } {
  return { flag: 0, error: '', data: equationOfTime(tjd_ut) };
}

/** Local mean time to local apparent time (both as Julian days). */
export function lmt_to_lat(tjd_lmt: number, geolon: number): { flag: number; error: string; data: number } {
  const ut = tjd_lmt - geolon / 360;
  return { flag: 0, error: '', data: tjd_lmt + equationOfTime(ut) };
}

export function lat_to_lmt(tjd_lat: number, geolon: number): { flag: number; error: string; data: number } {
  let lmt = tjd_lat;
  for (let i = 0; i < 3; i++) lmt = tjd_lat - equationOfTime(lmt - geolon / 360);
  return { flag: 0, error: '', data: lmt };
}
