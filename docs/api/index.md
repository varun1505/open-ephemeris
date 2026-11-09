# API reference

open-ephemeris has **102 functions**, the `constants` object, and three engine exports. They match the `sweph` package one for one.

## How to read these pages

- Each function has its **signature**, its **arguments**, the **result** with every `data` slot, and a **runnable example** with real output.
- Functions ending in `_ut` take a **UT** Julian day. Their twins without `_ut` take **TT**. See [Time](/guide/time).
- Most results are `{ flag, error, data }`. **`flag` below 0 means failure.** See [Results and errors](/guide/results).
- Flags and body numbers are in [Constants](/api/constants).
- "open-ephemeris difference" notes mark where behaviour differs from sweph.

## All functions by group

### [Calc and bodies](/api/calc)

| Function | What it does |
|---|---|
| [`calc_ut`](/api/calc#calc_ut) | Position of a body at a UT Julian day |
| [`calc`](/api/calc#calc) | Same, at a TT Julian day |
| [`calc_pctr`](/api/calc#calc_pctr) | Position of a body seen from another planet |
| [`get_planet_name`](/api/calc#get_planet_name) | Name of a body number |

### [Dates and time](/api/time)

| Function | What it does |
|---|---|
| [`julday`](/api/time#julday) | Calendar date to Julian day |
| [`revjul`](/api/time#revjul) | Julian day to calendar date |
| [`date_conversion`](/api/time#date_conversion) | Calendar date to Julian day, with a validity check |
| [`day_of_week`](/api/time#day_of_week) | Day of the week of a Julian day |
| [`utc_to_jd`](/api/time#utc_to_jd) | UTC date and time to Julian days in TT and UT |
| [`jdut1_to_utc`](/api/time#jdut1_to_utc) | UT Julian day to UTC date and time |
| [`jdet_to_utc`](/api/time#jdet_to_utc) | TT Julian day to UTC date and time |
| [`utc_time_zone`](/api/time#utc_time_zone) | Shift a date and time by a time zone offset |
| [`deltat`](/api/time#deltat) | Delta T (TT − UT) for a date |
| [`deltat_ex`](/api/time#deltat_ex) | Same, in a result object |
| [`sidtime`](/api/time#sidtime) | Greenwich sidereal time |
| [`sidtime0`](/api/time#sidtime0) | Greenwich sidereal time with your own obliquity and nutation |
| [`time_equ`](/api/time#time_equ) | Equation of time |
| [`lmt_to_lat`](/api/time#lmt_to_lat) | Local mean time to local apparent time |
| [`lat_to_lmt`](/api/time#lat_to_lmt) | Local apparent time to local mean time |

### [Ayanamsa and sidereal](/api/ayanamsa)

| Function | What it does |
|---|---|
| [`set_sid_mode`](/api/ayanamsa#set_sid_mode) | Choose the ayanamsa used by `SEFLG_SIDEREAL` |
| [`get_ayanamsa_ex_ut`](/api/ayanamsa#get_ayanamsa_ex_ut) | True ayanamsa (with nutation) at a UT Julian day |
| [`get_ayanamsa_ex`](/api/ayanamsa#get_ayanamsa_ex) | Same, at a TT Julian day |
| [`get_ayanamsa_ut`](/api/ayanamsa#get_ayanamsa_ut) | Mean ayanamsa (no nutation) at a UT Julian day |
| [`get_ayanamsa`](/api/ayanamsa#get_ayanamsa) | Same, at a TT Julian day |
| [`get_ayanamsa_name`](/api/ayanamsa#get_ayanamsa_name) | Name of an ayanamsa mode |

### [Houses](/api/houses)

| Function | What it does |
|---|---|
| [`houses`](/api/houses#houses) | Cusps and angles for a date and place |
| [`houses_ex`](/api/houses#houses_ex) | Same, with flags (sidereal, radians, no nutation) |
| [`houses_ex2`](/api/houses#houses_ex2) | Same as `houses_ex`, plus daily speeds and an error message |
| [`houses_armc`](/api/houses#houses_armc) | Cusps from ARMC, latitude and obliquity, with no date |
| [`houses_armc_ex2`](/api/houses#houses_armc_ex2) | Same as `houses_armc`, plus speeds |
| [`house_name`](/api/houses#house_name) | The name of a house system letter |
| [`house_pos`](/api/houses#house_pos) | The house position of a body, as a number like 8.81 |
| [`gauquelin_sector`](/api/houses#gauquelin_sector) | The Gauquelin sector (1 to 36) of a body |

### [Rise, set and horizon](/api/horizon)

| Function | What it does |
|---|---|
| [`rise_trans`](/api/horizon#rise_trans) | Next rise, set or meridian transit of a body or star |
| [`rise_trans_true_hor`](/api/horizon#rise_trans_true_hor) | Same, for a horizon that is higher or lower than flat (hills, sea) |
| [`azalt`](/api/horizon#azalt) | Ecliptic or equatorial position → azimuth and altitude |
| [`azalt_rev`](/api/horizon#azalt_rev) | Azimuth and altitude → ecliptic or equatorial position |
| [`refrac`](/api/horizon#refrac) | True altitude ↔ apparent altitude, simple model |
| [`refrac_extended`](/api/horizon#refrac_extended) | Same, for an observer above sea level, with the dip of the horizon |

### [Eclipses and occultations](/api/eclipses)

| Function | What it does |
|---|---|
| [`sol_eclipse_when_glob`](/api/eclipses#sol_eclipse_when_glob) | Next solar eclipse anywhere on Earth |
| [`sol_eclipse_when_loc`](/api/eclipses#sol_eclipse_when_loc) | Next solar eclipse visible from a place |
| [`sol_eclipse_where`](/api/eclipses#sol_eclipse_where) | Where the centre of the shadow is at a given moment |
| [`sol_eclipse_how`](/api/eclipses#sol_eclipse_how) | How a solar eclipse looks from a place at a given moment |
| [`lun_eclipse_when`](/api/eclipses#lun_eclipse_when) | Next lunar eclipse |
| [`lun_eclipse_when_loc`](/api/eclipses#lun_eclipse_when_loc) | Next lunar eclipse visible from a place |
| [`lun_eclipse_how`](/api/eclipses#lun_eclipse_how) | How a lunar eclipse looks from a place at a given moment |
| [`lun_occult_when_glob`](/api/eclipses#lun_occult_when_glob) | Next occultation of a planet or star anywhere on Earth |
| [`lun_occult_when_loc`](/api/eclipses#lun_occult_when_loc) | Next occultation visible from a place |
| [`lun_occult_where`](/api/eclipses#lun_occult_where) | Where the centre of an occultation is at a given moment |

### [Phenomena, nodes, crossings, heliacal](/api/phenomena)

| Function | What it does |
|---|---|
| [`pheno`, `pheno_ut`](/api/phenomena#pheno_ut) | Phase, elongation, apparent size and magnitude |
| [`nod_aps`, `nod_aps_ut`](/api/phenomena#nod_aps_ut) | Positions of a body's orbital nodes and apsides |
| [`get_orbital_elements`](/api/phenomena#get_orbital_elements) | The 17 orbital elements of a body |
| [`orbit_max_min_true_distance`](/api/phenomena#orbit_max_min_true_distance) | Largest, smallest and current distance |
| [`solcross`, `solcross_ut`](/api/phenomena#solcross_ut) | When the Sun reaches a longitude |
| [`mooncross`, `mooncross_ut`](/api/phenomena#mooncross_ut) | When the Moon reaches a longitude |
| [`mooncross_node`, `mooncross_node_ut`](/api/phenomena#mooncross_node_ut) | When the Moon next crosses the ecliptic |
| [`helio_cross`, `helio_cross_ut`](/api/phenomena#helio_cross_ut) | When a planet reaches a heliocentric longitude |
| [`heliacal_ut`](/api/phenomena#heliacal_ut) | First or last visibility of a star or planet at dawn or dusk |
| [`heliacal_pheno_ut`](/api/phenomena#heliacal_pheno_ut) | Details of a body's visibility at one moment |
| [`vis_limit_mag`](/api/phenomena#vis_limit_mag) | The faintest magnitude the eye can see at a place and time |

### [Fixed stars](/api/stars)

| Function | What it does |
|---|---|
| [`fixstar_ut`](/api/stars#fixstar_ut) | Position of a star at a UT Julian day. Name prefixes allowed. |
| [`fixstar`](/api/stars#fixstar) | Same, at a TT Julian day |
| [`fixstar2_ut`](/api/stars#fixstar2_ut) | Position at a UT Julian day. Exact names only. |
| [`fixstar2`](/api/stars#fixstar2) | Same, at a TT Julian day |
| [`fixstar_mag`](/api/stars#fixstar_mag) | Visual magnitude. Name prefixes allowed. |
| [`fixstar2_mag`](/api/stars#fixstar2_mag) | Visual magnitude. Exact names only. |

### [Utilities](/api/utilities)

| Function | What it does |
|---|---|
| [`degnorm`](/api/utilities#degnorm) | Bring degrees into 0 to 360 |
| [`radnorm`](/api/utilities#radnorm) | Bring radians into 0 to 2π |
| [`difdegn`](/api/utilities#difdegn) | Distance from one angle to another, 0 to 360 |
| [`difdeg2n`](/api/utilities#difdeg2n) | Signed distance between angles, -180 to 180 |
| [`difrad2n`](/api/utilities#difrad2n) | Signed distance in radians, -π to π |
| [`deg_midp`](/api/utilities#deg_midp) | Midpoint of two longitudes |
| [`rad_midp`](/api/utilities#rad_midp) | Midpoint in radians |
| [`d2l`](/api/utilities#d2l) | Round to the nearest whole number |
| [`csnorm`](/api/utilities#csnorm) | Bring centiseconds into 0 to 360° |
| [`difcsn`](/api/utilities#difcsn) | Distance in centiseconds, 0 to 360° |
| [`difcs2n`](/api/utilities#difcs2n) | Signed distance in centiseconds |
| [`csroundsec`](/api/utilities#csroundsec) | Round centiseconds to whole arc seconds |
| [`cs2degstr`](/api/utilities#cs2degstr) | Format as degrees within a sign |
| [`cs2lonlatstr`](/api/utilities#cs2lonlatstr) | Format as a geographic coordinate, like `77E35'24` |
| [`cs2timestr`](/api/utilities#cs2timestr) | Format as a time, like `13:30:00` |
| [`split_deg`](/api/utilities#split_deg) | Split degrees into sign, degrees, minutes, seconds |
| [`cotrans`](/api/utilities#cotrans) | Ecliptic ↔ equatorial coordinates |
| [`cotrans_sp`](/api/utilities#cotrans_sp) | Same, with speeds |

### [Settings](/api/settings)

| Function | What it does |
|---|---|
| [`set_sid_mode`](/api/ayanamsa#set_sid_mode) | Choose the ayanamsa (documented on the Ayanamsa page) |
| [`set_topo`](/api/settings#set_topo) | Set the observer's place for `SEFLG_TOPOCTR` |
| [`set_ephe_path`](/api/settings#set_ephe_path) | Folder of your own `sefstars.txt` |
| [`set_delta_t_userdef`](/api/settings#set_delta_t_userdef) | Use a fixed Delta T |
| [`set_tid_acc`](/api/settings#set_tid_acc) | Set the Moon's tidal acceleration |
| [`get_tid_acc`](/api/settings#get_tid_acc) | Read the Moon's tidal acceleration |
| [`set_lapse_rate`](/api/settings#set_lapse_rate) | Temperature lapse rate for refraction |
| [`set_interpolate_nut`](/api/settings#set_interpolate_nut) | Accepted for compatibility, no effect |
| [`set_jpl_file`](/api/settings#set_jpl_file) | Accepted for compatibility, no effect |
| [`close`](/api/settings#close) | Clear the ephemeris path |
| [`version`](/api/settings#version) | Version string |
| [`get_library_path`](/api/settings#get_library_path) | Library name |
| [`get_current_file_data`](/api/settings#get_current_file_data) | Name and date range of the engine |

### [Engine (open-ephemeris only)](/api/engine)

| Export | What it is |
|---|---|
| [`getEngine`](/api/engine#getengine) | The engine in use |
| [`setEngine`](/api/engine#setengine) | Replace the engine |
| [`createAstronomyEngine`](/api/engine#createastronomyengine) | Make the default engine |
| [`EphemerisEngine`](/api/engine#ephemerisengine) | The type your engine must match |
| [`EngineBody`](/api/engine#enginebody) | Body names an engine handles |
| [`StateVector`](/api/engine#statevector) | A position and a velocity |

### [Constants](/api/constants)

All named numbers: bodies, flags, sidereal modes, house points, eclipse bits, rise and set bits.
