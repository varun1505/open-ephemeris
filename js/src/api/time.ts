/** Dates, time scales, sidereal time, equation of time. */

import { call } from '../core.ts';

/**
 * A calendar date. `hour` is decimal hours (14.5 = 14:30).
 */
export interface DateObject { year: number; month: number; day: number; hour: number }
/**
 * A calendar date and time. `second` may have a fraction.
 */
export interface DateObject2 extends DateObject { minute: number; second: number }

/**
 * Julian day number for a calendar date and time.
 *
 * The result is in whatever time scale you pass in: UT in gives a UT Julian day.
 * It does not check the date; use `date_conversion` or `utc_to_jd` for that.
 * @param year Year. Astronomical numbering: 1 BC is 0, 2 BC is -1.
 * @param month Month, 1-12.
 * @param day Day of the month.
 * @param hour Decimal hours, e.g. 13.75 for 13:45.
 * @param gregflag `constants.SE_GREG_CAL` (1) for Gregorian, `constants.SE_JUL_CAL` (0) for Julian.
 * @returns Julian day.
 * @example
 * const jd = julday(2000, 1, 1, 12, constants.SE_GREG_CAL); // 2451545
 */
export function julday(year: number, month: number, day: number, hour: number, gregflag: number): number {
  return call('julday', [year, month, day, hour, gregflag]);
}

/**
 * Calendar date for a Julian day. The reverse of `julday`.
 *
 * @param tjd Julian day.
 * @param gregflag `constants.SE_GREG_CAL` (1) for Gregorian, `constants.SE_JUL_CAL` (0) for Julian.
 * @returns `{ year, month, day, hour }`, with `hour` in decimal hours.
 * @example
 * const { year, month, day, hour } = revjul(2451545, constants.SE_GREG_CAL); // 2000-01-01, 12
 */
export function revjul(tjd: number, gregflag: number): DateObject {
  return call('revjul', [tjd, gregflag]);
}

/**
 * Check a calendar date and convert it to a Julian day.
 *
 * @param year Year (astronomical numbering).
 * @param month Month, 1-12.
 * @param day Day of the month.
 * @param hour Decimal hours.
 * @param calendar "g" for Gregorian; anything else means Julian.
 * @returns `{ flag, data }`. `flag` is 0 for a valid date, -1 for an invalid one (e.g. 30 February). `data` is the Julian day.
 */
export function date_conversion(
  year: number, month: number, day: number, hour: number, calendar: string,
): { flag: number; data: number } {
  return call('date_conversion', [year, month, day, hour, calendar]);
}

/**
 * Day of the week for a Julian day: Monday = 0 ... Sunday = 6.
 *
 * @param jd Julian day.
 * @returns 0 (Monday) to 6 (Sunday).
 */
export function day_of_week(jd: number): number {
  return call('day_of_week', [jd]);
}

/**
 * Delta T (TT minus UT) for a UT Julian day, in days.
 *
 * Add it to a UT Julian day to get TT. Uses the value from `set_delta_t_userdef` if one is set.
 * @param tjd Julian day in UT.
 * @returns Delta T in days. Multiply by 86400 for seconds.
 * @example
 * const tt = jd_ut + deltat(jd_ut);
 * const seconds = deltat(jd_ut) * 86400; // about 64 in 2000
 */
export function deltat(tjd: number): number {
  return call('deltat', [tjd]);
}

/**
 * Delta T for a UT Julian day, in days. Same as `deltat`.
 *
 * @param tjd Julian day in UT.
 * @param _ephe Ephemeris flag. Ignored: open-ephemeris uses one Delta T model.
 * @returns `{ error, data }`. `data` is Delta T in days.
 */
export function deltat_ex(tjd: number, _ephe: number): { error: string; data: number } {
  return call('deltat_ex', [tjd, _ephe]);
}

/**
 * Convert a UTC date and time to Julian days in TT and UT.
 *
 * Handles leap seconds. Use this to turn a clock time into input for `calc` (TT) or `calc_ut` (UT).
 * @param iyear Year.
 * @param imonth Month, 1-12.
 * @param iday Day of the month.
 * @param ihour Hour, 0-23 (UTC, not local time; see `utc_time_zone`).
 * @param imin Minute, 0-59.
 * @param dsec Seconds, may have a fraction. 60 is allowed only during a leap second.
 * @param gregflag `constants.SE_GREG_CAL` (1) for Gregorian, `constants.SE_JUL_CAL` (0) for Julian.
 * @returns `{ flag, error, data }`. `flag` is 0, or -1 for an invalid date or time (read `error`).
 *   `data`: [0] Julian day in TT, [1] Julian day in UT.
 * @example
 * const { data: [jd_tt, jd_ut] } = utc_to_jd(2024, 3, 20, 3, 6, 0, constants.SE_GREG_CAL);
 */
export function utc_to_jd(
  iyear: number, imonth: number, iday: number, ihour: number, imin: number, dsec: number, gregflag: number,
): { flag: number; error: string; data: [number, number] } {
  return call('utc_to_jd', [iyear, imonth, iday, ihour, imin, dsec, gregflag]);
}

/**
 * Convert a TT Julian day to a UTC date and time.
 *
 * @param tjd_et Julian day in TT (Terrestrial Time). Get it from `utc_to_jd(...).data[0]`, or `ut + deltat(ut)`.
 * @param gregflag `constants.SE_GREG_CAL` (1) for Gregorian, `constants.SE_JUL_CAL` (0) for Julian.
 * @returns `{ year, month, day, hour, minute, second }` in UTC.
 */
export function jdet_to_utc(tjd_et: number, gregflag: number): DateObject2 {
  return call('jdet_to_utc', [tjd_et, gregflag]);
}

/**
 * Convert a UT Julian day to a UTC date and time.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param gregflag `constants.SE_GREG_CAL` (1) for Gregorian, `constants.SE_JUL_CAL` (0) for Julian.
 * @returns `{ year, month, day, hour, minute, second }` in UTC.
 */
export function jdut1_to_utc(tjd_ut: number, gregflag: number): DateObject2 {
  return call('jdut1_to_utc', [tjd_ut, gregflag]);
}

/**
 * Shift a date and time by a time zone offset: local time to UTC.
 *
 * Always uses the Gregorian calendar. To go from UTC to local time, pass the offset with the opposite sign.
 * @param iyear Year.
 * @param imonth Month, 1-12.
 * @param iday Day of the month.
 * @param ihour Hour, 0-23.
 * @param imin Minute, 0-59.
 * @param dsec Seconds, may have a fraction.
 * @param d_timezone Time zone offset in hours, east of Greenwich positive (India is 5.5).
 * @returns `{ year, month, day, hour, minute, second }` with the offset removed.
 * @example
 * const utc = utc_time_zone(2024, 1, 1, 10, 0, 0, 5.5); // 04:30 UTC
 */
export function utc_time_zone(
  iyear: number, imonth: number, iday: number, ihour: number, imin: number, dsec: number, d_timezone: number,
): DateObject2 {
  return call('utc_time_zone', [iyear, imonth, iday, ihour, imin, dsec, d_timezone]);
}

/**
 * Greenwich apparent sidereal time, in hours.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @returns Sidereal time in hours, 0-24. Add east longitude / 15 for local sidereal time.
 */
export function sidtime(tjd_ut: number): number {
  return call('sidtime', [tjd_ut]);
}

/**
 * Greenwich sidereal time in hours, with your own obliquity and nutation.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @param eps Obliquity of the ecliptic in degrees.
 * @param nut Nutation in longitude in degrees.
 * @returns Sidereal time in hours, 0-24.
 */
export function sidtime0(tjd_ut: number, eps: number, nut: number): number {
  return call('sidtime0', [tjd_ut, eps, nut]);
}

/**
 * Equation of time: local apparent time minus local mean time.
 *
 * @param tjd_ut Julian day in UT. Get it from `julday` or `utc_to_jd(...).data[1]`.
 * @returns `{ flag, error, data }`. `data` is the difference in days (multiply by 1440 for minutes).
 */
export function time_equ(tjd_ut: number): { flag: number; error: string; data: number } {
  return call('time_equ', [tjd_ut]);
}

/**
 * Convert local mean time to local apparent (sundial) time.
 *
 * @param tjd_lmt Local mean time as a Julian day.
 * @param geolon Longitude in degrees, east positive.
 * @returns `{ flag, error, data }`. `data` is local apparent time as a Julian day.
 */
export function lmt_to_lat(tjd_lmt: number, geolon: number): { flag: number; error: string; data: number } {
  return call('lmt_to_lat', [tjd_lmt, geolon]);
}

/**
 * Convert local apparent (sundial) time to local mean time.
 *
 * @param tjd_lat Local apparent time as a Julian day.
 * @param geolon Longitude in degrees, east positive.
 * @returns `{ flag, error, data }`. `data` is local mean time as a Julian day.
 */
export function lat_to_lmt(tjd_lat: number, geolon: number): { flag: number; error: string; data: number } {
  return call('lat_to_lmt', [tjd_lat, geolon]);
}
