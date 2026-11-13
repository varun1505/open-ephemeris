//! Visibility of a point source in the sky: extinction, sky brightness and
//! the eye's threshold. This is B. E. Schaefer's model as published in
//! "Astronomy and the limits of vision", Vistas in Astronomy 36 (1993) 311,
//! equations 2-6, 10, 12, 14, 31-34, with the sky brightness of his later
//! VISLIMIT program (see sky_brightness).
//!
//! Every constant comes from a published source. The sources are:
//! - [VL]  B. E. Schaefer, "To the visual limits", Sky & Telescope, May 1998,
//!         p. 57, and its BASIC program VISLIMIT.BAS (read from L. Bogan's
//!         JavaScript port, bogan.ca/astro/optics/vislimit.html).
//! - [VR]  V. Reijs, public JavaScript for limiting magnitude, extinction and
//!         shadow casting (archaeocosmology.org/js/vislimitvrb.js, page
//!         archaeocosmology.org/eng/vislimitvrb.htm, 2001-2003). Reijs extends
//!         VISLIMIT and Schaefer's Archaeoastronomy XI (1993) sky model, and
//!         cites Vistas in Astronomy p. 343 for the night-vision changes.
//! - [P90] B. E. Schaefer, "Telescopic limiting magnitudes", PASP 102 (1990)
//!         212, equations 2, 3 and 13.
//! Where no published value exists, a standard physical value is used and
//! the comment says so. Nothing here is fitted to another program's output.

use std::f64::consts::{PI, SQRT_2};

const DEG: f64 = PI / 180.0;

/// JavaScript's `Math.max` for two values: NaN if either is NaN.
fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.max(b) }
}

/// JavaScript's `Math.min` for two values: NaN if either is NaN.
fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) }
}

/// Atmosphere: pressure (hPa), temperature (C), relative humidity (%), ktot or range.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Atmosphere {
    pub press: f64,
    pub temp: f64,
    pub rh: f64,
    pub vr: f64,
}

/// Observer: age (years), Snellen ratio, binocular, magnification, aperture (mm), transmission.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Observer {
    pub age: f64,
    pub snellen: f64,
    pub binocular: bool,
    pub mag: f64,
    pub aperture: f64,
    pub trans: f64,
}

/// Components of the extinction coefficient (magnitudes per air mass).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Extinction {
    pub r: f64,
    pub a: f64,
    pub o: f64,
    pub w: f64,
    pub total: f64,
}

/// Season angle, standing in for the Sun's right ascension (zero near the
/// March equinox). VISLIMIT [VL] uses (month - 3) * 30 degrees; Reijs [VR]
/// refines it to (month + (day - 1) / 30.4 - 3.69) * 30 degrees. This uses
/// Reijs' form.
pub fn season_angle(month: f64, day: f64) -> f64 {
    (month + (day - 1.0) / 30.4 - 3.69) * 30.0 * DEG
}

/// Night-vision blend, 0 in daylight vision and 1 in full night vision. Reijs
/// [VR], after Vistas p. 343, ramps it linearly while the Sun sinks from 12 to
/// 18 degrees below the horizon (the start of astronomical twilight).
fn night_blend(alt_sun: f64) -> f64 {
    js_min(6.0, js_max(-alt_sun - 12.0, 0.0)) / 6.0
}

/// Extinction at the observer, Schaefer eqs. 4-6 with the water-vapour term
/// of VISLIMIT [VL], in the V band (ozone 0.031, water 0.031 mag/air mass).
/// The eye's effective wavelength moves from 0.55 to 0.51 micron and ozone
/// absorption falls to 30.4% as night vision takes over [VR].
pub fn extinction(
    height_m: f64, lat_deg: f64, month: f64, day: f64, atm: Atmosphere, alt_sun: f64,
) -> Extinction {
    let night = night_blend(alt_sun);
    let x = (0.55 - 0.04 * night) / 0.55;
    let ra = season_angle(month, day);
    let lat = lat_deg * DEG;
    let rh = js_min(js_max(atm.rh, 0.0001), 99.9999);
    // Rayleigh scattering, scale height 8.2 km [VL, VR].
    let r = 0.1066 * (-height_m / 8200.0).exp() * x.powi(-4);
    let a = if atm.vr >= 1.0 {
        // Meteorological range in km. Koschmieder's law gives the extinction
        // coefficient 3.912 / range; Reijs [VR] uses it as the aerosol term.
        3.912 / atm.vr * x.powf(-1.3)
    } else {
        // Aerosols, scale height 1.5 km [VL, VR]; seasonal amplitude 0.33 [VR].
        let humid = (1.0 - 0.32 / (rh / 100.0).ln()).powf(1.33);
        // Math.sign: keeps zero and NaN as they are.
        let sign_lat = if lat > 0.0 { 1.0 } else if lat < 0.0 { -1.0 } else { lat };
        0.1 * (-height_m / 1500.0).exp() * x.powf(-1.3) * humid * (1.0 + 0.33 * sign_lat * ra.sin())
    };
    let o = 0.031 * (1.0 - 0.696 * night) * (3.0 + 0.4 * (lat * ra.cos() - (3.0 * lat).cos())) / 3.0;
    // Water vapour, scale height 8.2 km as in VISLIMIT [VL, VR].
    let w = 0.031 * 0.94 * (rh / 100.0) * (atm.temp / 15.0).exp() * (-height_m / 8200.0).exp();
    Extinction { r, a, o, w, total: r + a + o + w }
}

/// Air mass, Rozenberg's formula (Schaefer eq. 2b), with Schaefer's constants
/// 0.025 and 11 [VL]. z = zenith distance in degrees.
pub fn airmass(z_deg: f64) -> f64 {
    let c = (js_min(z_deg, 90.0) * DEG).cos();
    1.0 / (c + 0.025 * (-11.0 * c).exp())
}

/// Scattering phase function, Schaefer eq. 14 (rho in degrees).
fn phase(rho: f64) -> f64 {
    let p = js_max(rho, 0.25);
    10f64.powf(5.36) * (1.06 + (p * DEG).cos().powi(2)) + 10f64.powf(6.15 - p / 40.0) + 6.2e7 * p.powi(-2)
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SkyInput {
    /// Object altitude, degrees.
    pub alt_o: f64,
    pub alt_s: f64,
    pub alt_m: f64,
    /// Angular distances object-Sun and object-Moon, degrees.
    pub rho_s: f64,
    pub rho_m: f64,
    /// Moon phase angle, degrees.
    pub moon_phase: f64,
    pub k: f64,
    /// Decimal year, for the solar-cycle term of the night sky.
    pub year: f64,
    pub dark: bool,
    pub no_moon: bool,
}

/// VISLIMIT [VL] works in erg/s/cm2/um/arcsec2 and converts to nanolamberts
/// by dividing by 1.11e-15. In the V band its zero-point "magnitudes" are
/// MO = -11.05 (sky) and MS = -26.74 (Sun).
const NL: f64 = 1.0 / 1.11e-15;
const MO_V: f64 = -11.05;
const MS_V: f64 = -26.74;
/// Dark-sky zenith brightness in V, B0 = 1.0e-13 [VL], i.e. 90.1 nL.
const B0: f64 = 1.0e-13 * NL;

/// Sky brightness behind the object in nanolamberts. This is the V-band sky
/// model of Schaefer's 1998 program VISLIMIT [VL] (also Archaeoastronomy XV,
/// 2000), which Reijs [VR] uses. It replaces the older eq. 15 of Vistas 1993
/// (Archaeoastronomy XI), whose daylight term has no multiple-scattering part
/// and so drops to almost nothing as soon as the Sun sets.
pub fn sky_brightness(s: SkyInput) -> f64 {
    let z = 90.0 - s.alt_o;
    let xo = airmass(z);
    let tr = 1.0 - 10f64.powf(-0.4 * s.k * xo);
    // Night sky: solar-cycle factor and zenith-distance law [VL]. Below 10
    // degrees altitude it is held at its 80-degree value (Vistas p. 343, as
    // implemented by Reijs [VR]).
    let zn = js_min(z, 80.0);
    let night = B0 * (1.0 + 0.3 * (2.0 * PI * (s.year - 1992.0) / 11.0).cos())
        * (0.4 + 0.6 / (1.0 - 0.96 * (zn * DEG).sin().powi(2)).sqrt())
        * 10f64.powf(-0.4 * s.k * airmass(zn));
    let mut moon = 0.0;
    if !s.no_moon && s.alt_m > 0.0 {
        // Moonlight [VL]: single scattering with phase function f(rho) plus a
        // multiple-scattering term 440000 (1 - C3).
        let mm = -12.73 + 0.026 * s.moon_phase.abs() + 4e-9 * s.moon_phase.powi(4);
        let c3 = 10f64.powf(-0.4 * s.k * airmass(90.0 - s.alt_m));
        moon = 10f64.powf(-0.4 * (mm - MO_V + 43.27)) * NL * tr * (phase(s.rho_m) * c3 + 440000.0 * (1.0 - c3));
    }
    let mut sun = 0.0;
    if !s.dark {
        // Twilight [VL]: 10^(-0.4 (MS - MO + 32.5 - h - Z / (360 k))) (100 / rho) tr,
        // h = Sun altitude, Z = object zenith distance (degrees).
        let twi = 10f64.powf(-0.4 * (MS_V - MO_V + 32.5 - s.alt_s - z / (360.0 * s.k)))
            * NL * (100.0 / js_max(s.rho_s, 0.25)) * tr;
        // Daylight [VL], with the Sun's air mass 40 once it has set.
        let c4 = 10f64.powf(-0.4 * s.k * airmass(90.0 - s.alt_s));
        let day = 10f64.powf(-0.4 * (MS_V - MO_V + 43.27)) * NL * tr * (phase(s.rho_s) * c4 + 440000.0 * (1.0 - c4));
        // VISLIMIT takes the smaller of the two.
        sun = js_min(twi, day);
    }
    night + moon + sun
}

/// Pupil diameter in cm, Schaefer eq. 32 (no glare).
fn pupil(age: f64, b: f64) -> f64 {
    js_max(0.2, 0.7 * (-0.5 * (age / 100.0).powi(2) - 0.16 * (b * 1e-6).powf(0.4)).exp())
}

/// Pupil of the standard 25-year-old observer, eq. 33.
fn pupil_std(b: f64) -> f64 {
    js_max(0.2, 0.68 * (-0.16 * (b * 1e-6).powf(0.4)).exp())
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LimitResult {
    pub mag: f64,
    pub scotopic: bool,
}

/// Limiting magnitude (above the atmosphere) for a point source seen against
/// a background of brightness b (nL), through extinction k at air mass x.
pub fn limiting_magnitude(b: f64, k: f64, x: f64, obs: Observer, color_bv: f64) -> LimitResult {
    let scotopic = b.log10() < 3.17;
    let p = pupil(obs.age, b);
    let pst = pupil_std(b);
    let fb = if obs.binocular { 1.0 } else { SQRT_2 };
    let fp = js_max(1.0, (pst / p).powi(2));
    let fr = 1.0 / (obs.snellen * obs.snellen);
    // Extinction factor 2.5 log Fe = q k X. PASP 1990 eq. 3 [P90] has q = 1.2
    // for night vision because k_V is about 20% low at 0.51 micron. Here k is
    // already computed at the eye's wavelength (see extinction), so q = 1, as
    // in VISLIMIT and Reijs' program (limit minus k X) [VL, VR].
    let fe = 10f64.powf(0.4 * k * x);
    let fc = if scotopic { 10f64.powf(-0.4 * (1.0 - color_bv / 2.0)) } else { 1.0 };
    let f_i = fb * fp * fr * fe * fc;
    let f_b = fb * fp * fc;
    let bb = b * f_b;
    // Threshold constants, PASP 1990 eq. 2 [P90]. No offset is added.
    let [c, kk] = if scotopic { [10f64.powf(-9.8), 10f64.powf(-1.9)] } else { [10f64.powf(-8.35), 10f64.powf(-5.9)] };
    let ith = c * (1.0 + (kk * bb).sqrt()).powi(2);
    LimitResult { mag: -16.57 - 2.5 * (ith * f_i).log10(), scotopic }
}
