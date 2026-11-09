/**
 * Fixed-length result arrays, typed as labelled tuples so code written
 * against sweph's type declarations compiles unchanged. The labels name each
 * slot; the runtime arrays always have exactly this many elements.
 */

// ---- houses ----

/** House system letters that sweph accepts. */
export type HouseSystems =
  | 'B' | 'Y' | 'X' | 'H' | 'C' | 'F' | 'A' | 'E' | 'D' | 'N' | 'G' | 'I' | 'i'
  | 'K' | 'U' | 'M' | 'P' | 'T' | 'O' | 'L' | 'Q' | 'R' | 'S' | 'V' | 'W';

/** Cusps 1 to 12 (index 0 is cusp 1). */
export type HousesList = [
  house_1: number, house_2: number, house_3: number, house_4: number,
  house_5: number, house_6: number, house_7: number, house_8: number,
  house_9: number, house_10: number, house_11: number, house_12: number,
];

/** Ascendant, MC, ARMC, vertex, equatorial ascendant, two co-ascendants, polar ascendant. */
export type PointsList = [
  asc: number, mc: number, armc: number, vertex: number,
  equasc: number, coasc1: number, coasc2: number, polasc: number,
];

/** Daily speeds of the 12 cusps. */
export type HousesSpeeds = [
  house_1_speed: number, house_2_speed: number, house_3_speed: number, house_4_speed: number,
  house_5_speed: number, house_6_speed: number, house_7_speed: number, house_8_speed: number,
  house_9_speed: number, house_10_speed: number, house_11_speed: number, house_12_speed: number,
];

/** Daily speeds of the 8 points. */
export type PointsSpeeds = [
  asc_speed: number, mc_speed: number, armc_speed: number, vertex_speed: number,
  equasc_speed: number, coasc1_speed: number, coasc2_speed: number, polasc_speed: number,
];

/** The 36 Gauquelin sectors (house system "G"). */
export type GauquelinHousesList = [
  ...houses: HousesList,
  house_13: number, house_14: number, house_15: number, house_16: number,
  house_17: number, house_18: number, house_19: number, house_20: number,
  house_21: number, house_22: number, house_23: number, house_24: number,
  house_25: number, house_26: number, house_27: number, house_28: number,
  house_29: number, house_30: number, house_31: number, house_32: number,
  house_33: number, house_34: number, house_35: number, house_36: number,
];

/** Daily speeds of the 36 Gauquelin sectors. */
export type GauquelinHousesSpeeds = [
  ...houses: HousesSpeeds,
  house_13_speed: number, house_14_speed: number, house_15_speed: number, house_16_speed: number,
  house_17_speed: number, house_18_speed: number, house_19_speed: number, house_20_speed: number,
  house_21_speed: number, house_22_speed: number, house_23_speed: number, house_24_speed: number,
  house_25_speed: number, house_26_speed: number, house_27_speed: number, house_28_speed: number,
  house_29_speed: number, house_30_speed: number, house_31_speed: number, house_32_speed: number,
  house_33_speed: number, house_34_speed: number, house_35_speed: number, house_36_speed: number,
];

/** Cusps and points. `T` is the cusp count: 12, or 36 for Gauquelin sectors. */
export interface HouseData<T = 12> {
  houses: T extends 36 ? GauquelinHousesList : HousesList;
  points: PointsList;
}

/** Cusps and points with their speeds. */
export interface HouseExData<T = 12> extends HouseData<T> {
  housesSpeed: T extends 36 ? GauquelinHousesSpeeds : HousesSpeeds;
  pointsSpeed: PointsSpeeds;
}

// ---- eclipses and occultations ----

/** Global lunar eclipse times (slot 1 is unused, always 0). */
export type EclipseTimes = [
  eclipse_max: number, _: number, partial_start: number, partial_end: number,
  total_start: number, total_end: number, penumbral_start: number, penumbral_end: number,
];

/** Local lunar eclipse times: the global set plus moonrise and moonset. */
export type EclipseTimes2 = [...times: EclipseTimes, rise: number, set: number];

/** Global solar eclipse or occultation times. */
export type EclipseTimes3 = [
  eclipse_max: number, local_noon: number, eclipse_start: number, eclipse_end: number,
  total_start: number, total_end: number, center_start: number, center_end: number,
  annular_total: number, total_annular: number,
];

/** Local solar eclipse or occultation times: maximum, four contacts, rise and set. */
export type EclipseTimes4 = [
  max_eclipse: number, first_contact: number, second_contact: number, third_contact: number,
  fourth_contact: number, sunrise: number, sunset: number,
];

/** Central line point and the umbra and penumbra limits, as longitude/latitude pairs. */
export type EclipseCoords = [
  central_long: number, central_lat: number,
  north_umbra_long: number, north_umbra_lat: number,
  south_umbra_long: number, south_umbra_lat: number,
  north_penumbra_long: number, north_penumbra_lat: number,
  south_penumbra_long: number, south_penumbra_lat: number,
];

/** Local circumstances of an occultation. */
export type EclipseAttributes = [
  solar_diameter: number, lunar_diameter: number, solar_disc: number, core_shadow: number,
  sun_azimuth: number, true_altitude: number, mean_altitude: number, elongation: number,
];

/** Local circumstances of a solar eclipse, with magnitude and saros data. */
export type EclipseAttributes2 = [...attr: EclipseAttributes, mag: number, saros: number, saros_member: number];

/** Circumstances of a lunar eclipse (slots 2 and 3 are unused). */
export type LunEclipseAttributes = [
  umbral: number, penumbral: number, _: number, _: number,
  azimuth: number, true_altitude: number, apparent_altitude: number, distance: number,
  mag: number, saros: number, saros_member: number,
];

/** Circumstances of an occultation at the central line point. */
export type LunEclipseAttributes2 = [
  object_diameter: number, lunar_diameter: number, object_disc: number, core_shadow: number,
  object_azimuth: number, true_altitude: number, apparent_altitude: number, angular_distance: number,
];

// ---- heliacal ----

/** The 30 values heliacal_pheno_ut reports, in sweph's slot order. */
export type HeliacalPhenoData = [
  AltO: number, AppAltO: number, GeoAltO: number, AziO: number, AltS: number, AziS: number,
  TAVact: number, ARCVact: number, DAZact: number, ARCLact: number, kact: number, minTAV: number,
  TfirstVR: number, TbVR: number, TlastVR: number, TbYallop: number, WMoon: number, qYal: number,
  qCrit: number, ParO: number, Magn: number, RiseO: number, RiseS: number, Lag: number,
  TvisVR: number, LMoon: number, CVAact: number, Illum: number, CVAact: number, MSk: number,
];
