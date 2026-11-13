/**
 * Fixed-length result arrays, typed as labelled tuples so code written
 * against sweph's type declarations compiles unchanged. The labels name each
 * slot; the runtime arrays always have exactly this many elements.
 */

// ---- houses ----

/**
 * House system letters, e.g. 'P' Placidus, 'K' Koch, 'W' whole sign, 'E' equal, 'G' Gauquelin.
 * Call `house_name(letter)` for the full name.
 */
export type HouseSystems =
  | 'B' | 'Y' | 'X' | 'H' | 'C' | 'F' | 'A' | 'E' | 'D' | 'N' | 'G' | 'I' | 'i'
  | 'K' | 'U' | 'M' | 'P' | 'T' | 'O' | 'L' | 'Q' | 'R' | 'S' | 'V' | 'W';

/**
 * House cusps 1 to 12 in degrees. Index 0 is cusp 1 (the ascendant in most systems).
 */
export type HousesList = [
  house_1: number, house_2: number, house_3: number, house_4: number,
  house_5: number, house_6: number, house_7: number, house_8: number,
  house_9: number, house_10: number, house_11: number, house_12: number,
];

/**
 * Chart points in degrees: [0] ascendant, [1] MC, [2] ARMC, [3] vertex, [4] equatorial ascendant,
 * [5] co-ascendant (Koch), [6] co-ascendant (Munkasey), [7] polar ascendant (Munkasey).
 */
export type PointsList = [
  asc: number, mc: number, armc: number, vertex: number,
  equasc: number, coasc1: number, coasc2: number, polasc: number,
];

/**
 * Speeds of cusps 1 to 12, in degrees per day.
 */
export type HousesSpeeds = [
  house_1_speed: number, house_2_speed: number, house_3_speed: number, house_4_speed: number,
  house_5_speed: number, house_6_speed: number, house_7_speed: number, house_8_speed: number,
  house_9_speed: number, house_10_speed: number, house_11_speed: number, house_12_speed: number,
];

/**
 * Speeds of the 8 chart points in `PointsList`, in degrees per day.
 */
export type PointsSpeeds = [
  asc_speed: number, mc_speed: number, armc_speed: number, vertex_speed: number,
  equasc_speed: number, coasc1_speed: number, coasc2_speed: number, polasc_speed: number,
];

/**
 * The 36 Gauquelin sectors (house system 'G'), in degrees.
 */
export type GauquelinHousesList = [
  ...houses: HousesList,
  house_13: number, house_14: number, house_15: number, house_16: number,
  house_17: number, house_18: number, house_19: number, house_20: number,
  house_21: number, house_22: number, house_23: number, house_24: number,
  house_25: number, house_26: number, house_27: number, house_28: number,
  house_29: number, house_30: number, house_31: number, house_32: number,
  house_33: number, house_34: number, house_35: number, house_36: number,
];

/**
 * Speeds of the 36 Gauquelin sectors, in degrees per day.
 */
export type GauquelinHousesSpeeds = [
  ...houses: HousesSpeeds,
  house_13_speed: number, house_14_speed: number, house_15_speed: number, house_16_speed: number,
  house_17_speed: number, house_18_speed: number, house_19_speed: number, house_20_speed: number,
  house_21_speed: number, house_22_speed: number, house_23_speed: number, house_24_speed: number,
  house_25_speed: number, house_26_speed: number, house_27_speed: number, house_28_speed: number,
  house_29_speed: number, house_30_speed: number, house_31_speed: number, house_32_speed: number,
  house_33_speed: number, house_34_speed: number, house_35_speed: number, house_36_speed: number,
];

/**
 * Cusps and chart points. `T` is the cusp count: 12, or 36 for Gauquelin sectors.
 */
export interface HouseData<T = 12> {
  houses: T extends 36 ? GauquelinHousesList : HousesList;
  points: PointsList;
}

/**
 * Cusps and chart points with their speeds in degrees per day.
 */
export interface HouseExData<T = 12> extends HouseData<T> {
  housesSpeed: T extends 36 ? GauquelinHousesSpeeds : HousesSpeeds;
  pointsSpeed: PointsSpeeds;
}

// ---- eclipses and occultations ----

/**
 * Lunar eclipse times, UT Julian days (0 if the phase does not occur).
 * [0] maximum, [1] unused, [2]/[3] partial start/end, [4]/[5] total start/end, [6]/[7] penumbral start/end.
 */
export type EclipseTimes = [
  eclipse_max: number, _: number, partial_start: number, partial_end: number,
  total_start: number, total_end: number, penumbral_start: number, penumbral_end: number,
];

/**
 * Lunar eclipse times from one place: the 8 `EclipseTimes` slots, then [8] moonrise, [9] moonset.
 */
export type EclipseTimes2 = [...times: EclipseTimes, rise: number, set: number];

/**
 * Global solar eclipse or occultation times, UT Julian days (0 if not applicable).
 * [0] maximum, [1] local noon, [2]/[3] start/end, [4]/[5] totality start/end,
 * [6]/[7] central line start/end, [8] annular becomes total, [9] total becomes annular.
 */
export type EclipseTimes3 = [
  eclipse_max: number, local_noon: number, eclipse_start: number, eclipse_end: number,
  total_start: number, total_end: number, center_start: number, center_end: number,
  annular_total: number, total_annular: number,
];

/**
 * Local solar eclipse or occultation times, UT Julian days (0 if none).
 * [0] maximum, [1]-[4] contacts 1-4, [5] rise and [6] set of the Sun (or occulted object) during the event.
 */
export type EclipseTimes4 = [
  max_eclipse: number, first_contact: number, second_contact: number, third_contact: number,
  fourth_contact: number, sunrise: number, sunset: number,
];

/**
 * Eclipse position on Earth in degrees: [0] longitude, [1] latitude of the central line.
 * Slots 2-9 (umbra and penumbra limits) are always 0.
 */
export type EclipseCoords = [
  central_long: number, central_lat: number,
  north_umbra_long: number, north_umbra_lat: number,
  south_umbra_long: number, south_umbra_lat: number,
  north_penumbra_long: number, north_penumbra_lat: number,
  south_penumbra_long: number, south_penumbra_lat: number,
];

/**
 * Local circumstances of an occultation: [0] fraction of the diameter covered, [1] Moon/object
 * diameter ratio, [2] fraction of the disc covered, [3] umbra diameter (km), [4] azimuth, [5] true altitude,
 * [6] apparent altitude, [7] separation from the Moon (degrees).
 */
export type EclipseAttributes = [
  solar_diameter: number, lunar_diameter: number, solar_disc: number, core_shadow: number,
  sun_azimuth: number, true_altitude: number, mean_altitude: number, elongation: number,
];

/**
 * Local circumstances of a solar eclipse: the 8 `EclipseAttributes` slots, then
 * [8] NASA-style magnitude, [9] saros series, [10] member number in that series.
 */
export type EclipseAttributes2 = [...attr: EclipseAttributes, mag: number, saros: number, saros_member: number];

/**
 * Lunar eclipse circumstances: [0] umbral magnitude, [1] penumbral magnitude, [2]-[3] unused,
 * [4] Moon azimuth, [5] true altitude, [6] apparent altitude, [7] distance from opposition (degrees),
 * [8] umbral magnitude, [9] saros series, [10] member number.
 */
export type LunEclipseAttributes = [
  umbral: number, penumbral: number, _: number, _: number,
  azimuth: number, true_altitude: number, apparent_altitude: number, distance: number,
  mag: number, saros: number, saros_member: number,
];

/**
 * Occultation circumstances at the central line: [0] object diameter covered, [1] Moon/object
 * diameter ratio, [2] fraction of disc covered, [3] umbra diameter (km), [4] object azimuth,
 * [5] true altitude, [6] apparent altitude, [7] angular distance (degrees).
 */
export type LunEclipseAttributes2 = [
  object_diameter: number, lunar_diameter: number, object_disc: number, core_shadow: number,
  object_azimuth: number, true_altitude: number, apparent_altitude: number, angular_distance: number,
];

// ---- heliacal ----

/**
 * The 30 values `heliacal_pheno_ut` reports, in sweph's slot order. Angles in degrees.
 * Key slots: [0] object altitude, [3] object azimuth, [4] Sun altitude, [5] Sun azimuth,
 * [7] arcus visionis, [20] magnitude, [21] object rise time, [22] Sun rise time, [23] lag.
 * open-ephemeris: the Yallop slots ([15], [17], [18]) and `minTAV` ([11]) are not filled.
 */
export type HeliacalPhenoData = [
  AltO: number, AppAltO: number, GeoAltO: number, AziO: number, AltS: number, AziS: number,
  TAVact: number, ARCVact: number, DAZact: number, ARCLact: number, kact: number, minTAV: number,
  TfirstVR: number, TbVR: number, TlastVR: number, TbYallop: number, WMoon: number, qYal: number,
  qCrit: number, ParO: number, Magn: number, RiseO: number, RiseS: number, Lag: number,
  TvisVR: number, LMoon: number, CVAact: number, Illum: number, CVAact: number, MSk: number,
];

// ---- results that the core defines ----

/** Six numbers: a position and its speeds. */
export type Six = [number, number, number, number, number, number];

/**
 * Result of `calc`, `calc_ut` and `calc_pctr`.
 * `flag`: flags used, or -1 on failure. `error`: message, empty on success. `data`: position and speeds.
 */
export interface CalcResult { flag: number; error: string; data: Six }

/** The six slots `pheno` fills. */
export type PhenoSix = [number, number, number, number, number, number];

/**
 * Result of `pheno` and `pheno_ut`.
 */
export interface PhenoResult { flag: number; error: string; data: PhenoSix }

/** Nodes and apsides of an orbit, each as a position with speeds. */
export interface NodApsData { ascending: Six; descending: Six; perihelion: Six; aphelion: Six }

/**
 * Result of `nod_aps` and `nod_aps_ut`.
 */
export interface NodApsResult { flag: number; error: string; data: NodApsData }

/** The 17 slots of `get_orbital_elements`. */
export type Elements17 = [number, number, number, number, number, number, number, number, number,
  number, number, number, number, number, number, number, number];

/**
 * Result of `heliacal_ut`.
 */
export interface HeliacalResult { flag: number; error: string; data: [number, number, number] }

/**
 * Result of `vis_limit_mag`.
 */
export interface VisLimitResult { flag: number; error: string; data: [number, number, number, number, number, number, number, number] }
