//! Call any API function by name with dynamic values.
//!
//! This is the single entry point for bindings to other languages. Results
//! use the field names of the JavaScript API (`flag`, `error`, `data`, ...).

use crate::error::{Error, Result};
use crate::value::{to_int32, Value};
use crate::{api_ayanamsa, api_calc, api_eclipses, api_horizon, api_houses, api_phenomena, api_settings, api_time, calc, time, util};

/// Positional arguments of a call.
struct Args<'a>(&'a [Value]);

impl Args<'_> {
    fn get(&self, i: usize) -> &Value {
        self.0.get(i).unwrap_or(&Value::Null)
    }
    /// A number. A missing argument is NaN, as an `undefined` is in JavaScript arithmetic.
    fn f(&self, i: usize) -> f64 {
        match self.get(i) {
            Value::Num(x) => *x,
            Value::Int(x) => *x as f64,
            Value::Bool(b) => *b as i32 as f64,
            _ => f64::NAN,
        }
    }
    /// An integer, converted like JavaScript's bit operators do.
    fn i(&self, i: usize) -> i32 {
        to_int32(self.f(i))
    }
    fn b(&self, i: usize) -> bool {
        match self.get(i) {
            Value::Bool(b) => *b,
            Value::Num(x) => *x != 0.0 && !x.is_nan(),
            Value::Int(x) => *x != 0,
            Value::Str(s) => !s.is_empty(),
            Value::Null => false,
            _ => true,
        }
    }
    fn s(&self, i: usize) -> &str {
        match self.get(i) {
            Value::Str(s) => s,
            _ => "",
        }
    }
    /// A number, or None when the argument is missing or not a number.
    fn opt_f(&self, i: usize) -> Option<f64> {
        self.get(i).as_f64()
    }
    fn opt_s(&self, i: usize) -> Option<&str> {
        match self.get(i) {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }
    /// The first character of a string argument, or `default` if there is none.
    fn ch(&self, i: usize, default: char) -> char {
        self.s(i).chars().next().unwrap_or(default)
    }
    /// A place [longitude, latitude, height]. A missing height is 0.
    fn geo(&self, i: usize) -> [f64; 3] {
        let mut g = self.arr::<3>(i);
        if let Value::List(items) = self.get(i) {
            if items.len() < 3 {
                g[2] = 0.0;
            }
        }
        g
    }
    /// A list of exactly N numbers. Missing items are NaN.
    fn arr<const N: usize>(&self, i: usize) -> [f64; N] {
        let mut out = [f64::NAN; N];
        if let Value::List(items) = self.get(i) {
            for (o, v) in out.iter_mut().zip(items) {
                if let Some(x) = v.as_f64() {
                    *o = x;
                }
            }
        }
        out
    }
}

fn calc_result(r: calc::CalcResult) -> Value {
    Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("data", r.data.into())])
}

fn date(d: time::CalendarDate) -> Value {
    Value::map(vec![("year", d.year.into()), ("month", d.month.into()), ("day", d.day.into()), ("hour", d.hour.into())])
}

fn date_time(d: time::DateTime) -> Value {
    Value::map(vec![
        ("year", d.year.into()),
        ("month", d.month.into()),
        ("day", d.day.into()),
        ("hour", d.hour.into()),
        ("minute", d.minute.into()),
        ("second", d.second.into()),
    ])
}

fn time_result(r: api_time::TimeResult) -> Value {
    Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("data", r.data.into())])
}

fn ayanamsa(r: api_ayanamsa::Ayanamsa) -> Value {
    Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("data", r.data.into())])
}

fn flag_error_num(flag: i32, error: String, data: f64) -> Value {
    Value::map(vec![("flag", flag.into()), ("error", error.into()), ("data", data.into())])
}

fn fixstar(r: api_horizon::FixStar) -> Value {
    Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("name", r.name.into()), ("data", r.data.into())])
}

fn fixstar_mag(r: api_horizon::FixStarMag) -> Value {
    Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("name", r.name.into()), ("data", r.data.into())])
}

fn houses(r: api_houses::Houses) -> Value {
    let data = Value::map(vec![("houses", r.data.houses.into()), ("points", r.data.points.into())]);
    Value::map(vec![("flag", r.flag.into()), ("data", data)])
}

fn houses_ex(r: api_houses::HousesEx) -> Value {
    let data = Value::map(vec![
        ("houses", r.data.houses.into()),
        ("points", r.data.points.into()),
        ("housesSpeed", r.data.houses_speed.into()),
        ("pointsSpeed", r.data.points_speed.into()),
    ]);
    Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("data", data)])
}

/// `{ flag, error, data }` from a result struct with those fields.
macro_rules! fed {
    ($r:expr) => {{
        let r = $r;
        Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("data", r.data.into())])
    }};
}

/// `{ flag, error, data, attributes }` from a result struct with those fields.
macro_rules! feda {
    ($r:expr) => {{
        let r = $r;
        Value::map(vec![
            ("flag", r.flag.into()),
            ("error", r.error.into()),
            ("data", r.data.into()),
            ("attributes", r.attributes.into()),
        ])
    }};
}

fn nod_aps(r: api_phenomena::NodAps) -> Value {
    let data = Value::map(vec![
        ("ascending", r.data.ascending.into()),
        ("descending", r.data.descending.into()),
        ("perihelion", r.data.perihelion.into()),
        ("aphelion", r.data.aphelion.into()),
    ]);
    Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("data", data)])
}

fn cross(r: api_phenomena::Cross) -> Value {
    Value::map(vec![("date", r.date.into()), ("error", r.error.into())])
}

fn node_cross(r: api_phenomena::NodeCross) -> Value {
    Value::map(vec![
        ("date", r.date.into()),
        ("error", r.error.into()),
        ("longitude", r.longitude.into()),
        ("latitude", r.latitude.into()),
    ])
}

fn helio_cross(r: api_phenomena::HelioCross) -> Value {
    Value::map(vec![("date", r.date.into()), ("flag", r.flag.into()), ("error", r.error.into())])
}

/// Names of every function `call` knows.
pub fn names() -> Vec<&'static str> {
    NAMES.to_vec()
}

/// Call an API function by its sweph name.
pub fn call(name: &str, args: &[Value]) -> Result<Value> {
    let a = Args(args);
    Ok(match name {
        // --- positions ---
        "calc" => calc_result(api_calc::calc(a.f(0), a.i(1), a.i(2))?),
        "calc_ut" => calc_result(api_calc::calc_ut(a.f(0), a.i(1), a.i(2))?),
        "calc_pctr" => calc_result(api_calc::calc_pctr(a.f(0), a.i(1), a.i(2), a.i(3))?),
        "get_planet_name" => api_calc::get_planet_name(a.i(0)).into(),

        // --- time ---
        "julday" => api_time::julday(a.f(0), a.f(1), a.f(2), a.f(3), a.i(4)).into(),
        "revjul" => date(api_time::revjul(a.f(0), a.i(1))),
        "date_conversion" => {
            let r = api_time::date_conversion(a.f(0), a.f(1), a.f(2), a.f(3), a.s(4));
            Value::map(vec![("flag", r.flag.into()), ("data", r.data.into())])
        }
        "day_of_week" => api_time::day_of_week(a.f(0)).into(),
        "deltat" => api_time::deltat(a.f(0)).into(),
        "deltat_ex" => {
            let r = api_time::deltat_ex(a.f(0), a.i(1));
            Value::map(vec![("error", r.error.into()), ("data", r.data.into())])
        }
        "utc_to_jd" => {
            let r = api_time::utc_to_jd(a.f(0), a.f(1), a.f(2), a.f(3), a.f(4), a.f(5), a.i(6));
            Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("data", r.data.into())])
        }
        "jdet_to_utc" => date_time(api_time::jdet_to_utc(a.f(0), a.i(1))),
        "jdut1_to_utc" => date_time(api_time::jdut1_to_utc(a.f(0), a.i(1))),
        "utc_time_zone" => date_time(api_time::utc_time_zone(a.f(0), a.f(1), a.f(2), a.f(3), a.f(4), a.f(5), a.f(6))),
        "sidtime" => api_time::sidtime(a.f(0)).into(),
        "sidtime0" => api_time::sidtime0(a.f(0), a.f(1), a.f(2)).into(),
        "time_equ" => time_result(api_time::time_equ(a.f(0))?),
        "lmt_to_lat" => time_result(api_time::lmt_to_lat(a.f(0), a.f(1))?),
        "lat_to_lmt" => time_result(api_time::lat_to_lmt(a.f(0), a.f(1))?),

        // --- settings ---
        "close" => {
            api_settings::close();
            Value::Null
        }
        "set_ephe_path" => {
            api_settings::set_ephe_path(a.s(0));
            Value::Null
        }
        "set_jpl_file" => {
            api_settings::set_jpl_file(a.s(0));
            Value::Null
        }
        "set_sid_mode" => {
            api_settings::set_sid_mode(a.i(0), a.f(1), a.f(2));
            Value::Null
        }
        "set_topo" => {
            api_settings::set_topo(a.f(0), a.f(1), a.f(2));
            Value::Null
        }
        "set_delta_t_userdef" => {
            api_settings::set_delta_t_userdef(a.f(0));
            Value::Null
        }
        "set_tid_acc" => {
            api_settings::set_tid_acc(a.f(0));
            Value::Null
        }
        "get_tid_acc" => api_settings::get_tid_acc().into(),
        "set_lapse_rate" => {
            api_settings::set_lapse_rate(a.f(0));
            Value::Null
        }
        "set_interpolate_nut" => {
            api_settings::set_interpolate_nut(a.b(0));
            Value::Null
        }
        "version" => api_settings::version().into(),
        "get_library_path" => api_settings::get_library_path().into(),
        "get_current_file_data" => {
            let r = api_settings::get_current_file_data(a.i(0));
            Value::map(vec![("path", r.path.into()), ("start", r.start.into()), ("end", r.end.into()), ("denum", r.denum.into())])
        }

        // --- ayanamsa ---
        "get_ayanamsa" => api_ayanamsa::get_ayanamsa(a.f(0))?.into(),
        "get_ayanamsa_ut" => api_ayanamsa::get_ayanamsa_ut(a.f(0))?.into(),
        "get_ayanamsa_ex" => ayanamsa(api_ayanamsa::get_ayanamsa_ex(a.f(0), a.i(1))?),
        "get_ayanamsa_ex_ut" => ayanamsa(api_ayanamsa::get_ayanamsa_ex_ut(a.f(0), a.i(1))?),
        "get_ayanamsa_name" => api_ayanamsa::get_ayanamsa_name(a.i(0))?.into(),

        // --- utilities ---
        "degnorm" => util::degnorm(a.f(0)).into(),
        "radnorm" => util::radnorm(a.f(0)).into(),
        "difdegn" => util::difdegn(a.f(0), a.f(1)).into(),
        "difdeg2n" => util::difdeg2n(a.f(0), a.f(1)).into(),
        "difrad2n" => util::difrad2n(a.f(0), a.f(1)).into(),
        "deg_midp" => util::deg_midp(a.f(0), a.f(1)).into(),
        "rad_midp" => util::rad_midp(a.f(0), a.f(1)).into(),
        "d2l" => util::d2l(a.f(0)).into(),
        "csnorm" => util::csnorm(a.i(0)).into(),
        "difcsn" => util::difcsn(a.i(0), a.i(1)).into(),
        "difcs2n" => util::difcs2n(a.i(0), a.i(1)).into(),
        "csroundsec" => util::csroundsec(a.i(0)).into(),
        "cs2degstr" => util::cs2degstr(a.i(0)).into(),
        "cs2lonlatstr" => util::cs2lonlatstr(a.i(0), a.ch(1, ' '), a.ch(2, ' ')).into(),
        "cs2timestr" => util::cs2timestr(a.i(0), a.ch(1, ' '), a.b(2)).into(),
        "split_deg" => {
            let r = util::split_deg(a.f(0), a.i(1));
            Value::map(vec![
                ("degree", r.degree.into()),
                ("minute", r.minute.into()),
                ("second", r.second.into()),
                ("fraction", r.fraction.into()),
                ("sign", r.sign.into()),
            ])
        }
        "cotrans" => util::cotrans(a.arr::<3>(0), a.f(1)).into(),
        "cotrans_sp" => util::cotrans_sp(a.arr::<6>(0), a.f(1)).into(),

        // --- horizon, rise and set, fixed stars ---
        "azalt" => api_horizon::azalt(a.f(0), a.i(1), a.geo(2), a.f(3), a.f(4), a.arr::<3>(5)).into(),
        "azalt_rev" => api_horizon::azalt_rev(a.f(0), a.i(1), a.geo(2), a.arr::<2>(3)).into(),
        "refrac" => api_horizon::refrac(a.f(0), a.f(1), a.f(2), a.i(3)).into(),
        "refrac_extended" => {
            let r = api_horizon::refrac_extended(a.f(0), a.f(1), a.f(2), a.f(3), a.f(4), a.i(5));
            Value::map(vec![("data", r.data.into()), ("extended", r.extended.into())])
        }
        "rise_trans" => {
            let r = api_horizon::rise_trans(a.f(0), a.i(1), a.opt_s(2), a.i(3), a.i(4), a.geo(5), a.f(6), a.f(7))?;
            flag_error_num(r.flag, r.error, r.data)
        }
        "rise_trans_true_hor" => {
            let r = api_horizon::rise_trans_true_hor(a.f(0), a.i(1), a.opt_s(2), a.i(3), a.i(4), a.geo(5), a.f(6), a.f(7), a.f(8))?;
            flag_error_num(r.flag, r.error, r.data)
        }
        "fixstar" => fixstar(api_horizon::fixstar(a.s(0), a.f(1), a.i(2))?),
        "fixstar_ut" => fixstar(api_horizon::fixstar_ut(a.s(0), a.f(1), a.i(2))?),
        "fixstar_mag" => fixstar_mag(api_horizon::fixstar_mag(a.s(0))),
        "fixstar2" => fixstar(api_horizon::fixstar2(a.s(0), a.f(1), a.i(2))?),
        "fixstar2_ut" => fixstar(api_horizon::fixstar2_ut(a.s(0), a.f(1), a.i(2))?),
        "fixstar2_mag" => fixstar_mag(api_horizon::fixstar2_mag(a.s(0))),

        // --- houses ---
        "houses_armc" => houses(api_houses::houses_armc(a.f(0), a.f(1), a.f(2), a.s(3), a.opt_f(4))),
        "houses_armc_ex2" => houses_ex(api_houses::houses_armc_ex2(a.f(0), a.f(1), a.f(2), a.s(3), a.opt_f(4))),
        "houses" => houses(api_houses::houses(a.f(0), a.f(1), a.f(2), a.s(3))?),
        "houses_ex" => houses(api_houses::houses_ex(a.f(0), a.i(1), a.f(2), a.f(3), a.s(4))?),
        "houses_ex2" => houses_ex(api_houses::houses_ex2(a.f(0), a.i(1), a.f(2), a.f(3), a.s(4))?),
        "house_name" => api_houses::house_name(a.s(0)).into(),
        "house_pos" => {
            let r = api_houses::house_pos(a.f(0), a.f(1), a.f(2), a.s(3), a.arr::<2>(4));
            Value::map(vec![("error", r.error.into()), ("data", r.data.into())])
        }
        "gauquelin_sector" => {
            let r = api_houses::gauquelin_sector(a.f(0), a.i(1), a.opt_s(2), a.i(3), a.i(4), a.geo(5), a.f(6), a.f(7))?;
            flag_error_num(r.flag, r.error, r.data)
        }

        // --- phenomena, orbits, crossings, heliacal events ---
        "pheno" => fed!(api_phenomena::pheno(a.f(0), a.i(1), a.i(2))?),
        "pheno_ut" => fed!(api_phenomena::pheno_ut(a.f(0), a.i(1), a.i(2))?),
        "nod_aps" => nod_aps(api_phenomena::nod_aps(a.f(0), a.i(1), a.i(2), a.i(3))?),
        "nod_aps_ut" => nod_aps(api_phenomena::nod_aps_ut(a.f(0), a.i(1), a.i(2), a.i(3))?),
        "get_orbital_elements" => fed!(api_phenomena::get_orbital_elements(a.f(0), a.i(1), a.i(2))?),
        "orbit_max_min_true_distance" => {
            let r = api_phenomena::orbit_max_min_true_distance(a.f(0), a.i(1), a.i(2))?;
            let data = Value::map(vec![("max", r.data.max.into()), ("min", r.data.min.into()), ("true", r.data.true_dist.into())]);
            Value::map(vec![("flag", r.flag.into()), ("error", r.error.into()), ("data", data)])
        }
        "solcross" => cross(api_phenomena::solcross(a.f(0), a.f(1), a.i(2))?),
        "solcross_ut" => cross(api_phenomena::solcross_ut(a.f(0), a.f(1), a.i(2))?),
        "mooncross" => cross(api_phenomena::mooncross(a.f(0), a.f(1), a.i(2))?),
        "mooncross_ut" => cross(api_phenomena::mooncross_ut(a.f(0), a.f(1), a.i(2))?),
        "mooncross_node" => node_cross(api_phenomena::mooncross_node(a.f(0), a.i(1))?),
        "mooncross_node_ut" => node_cross(api_phenomena::mooncross_node_ut(a.f(0), a.i(1))?),
        "helio_cross" => helio_cross(api_phenomena::helio_cross(a.i(0), a.f(1), a.f(2), a.i(3), a.i(4))?),
        "helio_cross_ut" => helio_cross(api_phenomena::helio_cross_ut(a.i(0), a.f(1), a.f(2), a.i(3), a.i(4))?),
        "heliacal_ut" => {
            fed!(api_phenomena::heliacal_ut(a.f(0), a.arr::<3>(1), a.arr::<4>(2), a.arr::<6>(3), a.s(4), a.i(5), a.i(6))?)
        }
        "heliacal_pheno_ut" => fed!(api_phenomena::heliacal_pheno_ut(
            a.f(0),
            a.arr::<3>(1),
            a.arr::<4>(2),
            a.arr::<6>(3),
            a.s(4),
            a.i(5),
            a.i(6)
        )?),
        "vis_limit_mag" => {
            fed!(api_phenomena::vis_limit_mag(a.f(0), a.arr::<3>(1), a.arr::<4>(2), a.arr::<6>(3), a.s(4), a.i(5))?)
        }

        // --- eclipses and occultations ---
        "sol_eclipse_when_glob" => fed!(api_eclipses::sol_eclipse_when_glob(a.f(0), a.i(1), a.i(2), a.b(3))?),
        "sol_eclipse_where" => feda!(api_eclipses::sol_eclipse_where(a.f(0), a.i(1))?),
        "sol_eclipse_how" => fed!(api_eclipses::sol_eclipse_how(a.f(0), a.i(1), a.geo(2))?),
        "sol_eclipse_when_loc" => feda!(api_eclipses::sol_eclipse_when_loc(a.f(0), a.i(1), a.geo(2), a.b(3))?),
        "lun_occult_when_glob" => {
            fed!(api_eclipses::lun_occult_when_glob(a.f(0), a.i(1), a.opt_s(2), a.i(3), a.i(4), a.b(5))?)
        }
        "lun_occult_when_loc" => {
            feda!(api_eclipses::lun_occult_when_loc(a.f(0), a.i(1), a.opt_s(2), a.i(3), a.geo(4), a.b(5))?)
        }
        "lun_occult_where" => feda!(api_eclipses::lun_occult_where(a.f(0), a.i(1), a.opt_s(2), a.i(3))?),
        "lun_eclipse_when" => fed!(api_eclipses::lun_eclipse_when(a.f(0), a.i(1), a.i(2), a.b(3))?),
        "lun_eclipse_how" => fed!(api_eclipses::lun_eclipse_how(a.f(0), a.i(1), a.geo(2))?),
        "lun_eclipse_when_loc" => feda!(api_eclipses::lun_eclipse_when_loc(a.f(0), a.i(1), a.geo(2), a.b(3))?),

        _ => return Err(Error::other(format!("open-ephemeris: unknown function {name}"))),
    })
}

const NAMES: &[&str] = &[
    "calc", "calc_ut", "calc_pctr", "get_planet_name",
    "julday", "revjul", "date_conversion", "day_of_week", "deltat", "deltat_ex", "utc_to_jd", "jdet_to_utc",
    "jdut1_to_utc", "utc_time_zone", "sidtime", "sidtime0", "time_equ", "lmt_to_lat", "lat_to_lmt",
    "close", "set_ephe_path", "set_jpl_file", "set_sid_mode", "set_topo", "set_delta_t_userdef", "set_tid_acc",
    "get_tid_acc", "set_lapse_rate", "set_interpolate_nut", "version", "get_library_path", "get_current_file_data",
    "get_ayanamsa", "get_ayanamsa_ut", "get_ayanamsa_ex", "get_ayanamsa_ex_ut", "get_ayanamsa_name",
    "degnorm", "radnorm", "difdegn", "difdeg2n", "difrad2n", "deg_midp", "rad_midp", "d2l", "csnorm", "difcsn",
    "difcs2n", "csroundsec", "cs2degstr", "cs2lonlatstr", "cs2timestr", "split_deg", "cotrans", "cotrans_sp",
    "azalt", "azalt_rev", "refrac", "refrac_extended", "rise_trans", "rise_trans_true_hor", "fixstar", "fixstar_ut",
    "fixstar_mag", "fixstar2", "fixstar2_ut", "fixstar2_mag",
    "houses_armc", "houses_armc_ex2", "houses", "houses_ex", "houses_ex2", "house_name", "house_pos", "gauquelin_sector",
    "pheno", "pheno_ut", "nod_aps", "nod_aps_ut", "get_orbital_elements", "orbit_max_min_true_distance", "solcross",
    "solcross_ut", "mooncross", "mooncross_ut", "mooncross_node", "mooncross_node_ut", "helio_cross", "helio_cross_ut",
    "heliacal_ut", "heliacal_pheno_ut", "vis_limit_mag",
    "sol_eclipse_when_glob", "sol_eclipse_where", "sol_eclipse_how", "sol_eclipse_when_loc", "lun_occult_when_glob",
    "lun_occult_when_loc", "lun_occult_where", "lun_eclipse_when", "lun_eclipse_how", "lun_eclipse_when_loc",
];
