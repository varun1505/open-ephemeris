"""Checks of the Python binding.

The reference numbers come from the JavaScript package, which runs the same
Rust core. These tests check the wiring: names, argument order, result keys.
The core itself is tested against the TypeScript reference in the Rust crate.
"""
import math
import os

import pytest

import open_ephemeris as eph
from open_ephemeris import _core

JD = 2460409.2625  # 2024-04-08 18:18 UT, the day of a total solar eclipse
PUNE = [73.86, 18.52, 560]


def close(got, want, tol=1e-9):
    assert got == pytest.approx(want, rel=tol, abs=tol)


def test_constants_match_the_core():
    core = _core.all_constants()
    assert len(core) > 300
    for name, value in core.items():
        assert getattr(eph, name) == value, name
        assert getattr(eph.constants, name) == value, name


def test_every_function_reaches_the_core():
    known = set(_core.function_names())
    public = {n for n in eph.__all__ if callable(getattr(eph, n))} - {"set_engine", "set_jpl_engine", "engine_info"}
    assert public <= known, sorted(public - known)
    assert known <= public, sorted(known - public)


def test_time():
    assert eph.julday(2024, 4, 8, 18.3, eph.SE_GREG_CAL) == JD
    d = eph.revjul(JD, eph.SE_GREG_CAL)
    assert (d["year"], d["month"], d["day"]) == (2024, 4, 8)
    close(d["hour"], 18.3, 1e-8)


def test_positions():
    flags = eph.SEFLG_SWIEPH | eph.SEFLG_SPEED
    sun = eph.calc_ut(JD, eph.SE_SUN, flags)
    assert sun["error"] == ""
    close(sun["data"][0], 19.39838544615308)
    close(sun["data"][3], 0.9829518892132683)
    moon = eph.calc_ut(JD, eph.SE_MOON, flags)
    close(moon["data"][0], 19.369791555109916)
    close(moon["data"][1], 0.3466268483635513)
    assert eph.get_planet_name(eph.SE_MARS) == "Mars"


def test_ayanamsa_and_houses():
    eph.set_sid_mode(eph.SE_SIDM_LAHIRI, 0, 0)
    close(eph.get_ayanamsa_ut(JD), 24.196121569647584)
    points = eph.houses(JD, 18.52, 73.86, "P")["data"]["points"]
    close(points[0], 267.71855818666944)
    close(points[1], 186.37877101806902)
    eph.set_sid_mode(eph.SE_SIDM_FAGAN_BRADLEY, 0, 0)


def test_rise_and_star():
    rise = eph.rise_trans(JD, eph.SE_SUN, None, 0, eph.SE_CALC_RISE, PUNE, 1013.25, 15)
    close(rise["data"], 2460409.5362718874)
    star = eph.fixstar2_ut("Spica", JD, eph.SEFLG_SWIEPH)
    close(star["data"][0], 204.18428300661077)
    close(star["data"][1], -2.0563019872139563)


def test_eclipse_crossing_pheno():
    close(eph.sol_eclipse_when_glob(JD - 30, 0, 0, False)["data"][0], 2460409.2620952595)
    close(eph.solcross_ut(0, JD, 0)["date"], 2460754.876090765)
    pheno = eph.pheno_ut(JD, eph.SE_VENUS, 0)["data"]
    close(pheno[0], 20.91551214935315)
    close(pheno[4], -3.8762154883697084)


def test_custom_engine():
    before = eph.calc_ut(JD, eph.SE_MARS, 0)["data"][0]

    class Fixed:
        name = "fixed"

        def heliocentric(self, body, tt):
            return [1.5, 0.0, 0.0, 0.0, 0.01, 0.0] if body == "Mars" else [1.0, 0.0, 0.0, 0.0, 0.017, 0.0]

        def sun_barycentric(self, tt):
            return [0.0] * 6

        def geocentric_moon(self, tt):
            return [0.0026, 0.0, 0.0, 0.0, 0.0005, 0.0]

    eph.set_engine(Fixed())
    try:
        assert eph.engine_info()["name"] == "fixed"
        during = eph.calc_ut(JD, eph.SE_MARS, 0)["data"][0]
        assert math.isfinite(during) and abs(during - before) > 1
    finally:
        eph.set_engine(None)
    assert eph.calc_ut(JD, eph.SE_MARS, 0)["data"][0] == before


DE440S = os.path.join(os.path.dirname(__file__), "..", "..", "..", "test", "jpl", "de440s.bsp")


@pytest.mark.skipif(not os.path.exists(DE440S), reason="test/jpl/de440s.bsp not found")
def test_jpl_engine():
    before = eph.calc_ut(JD, eph.SE_MARS, 0)["data"][0]
    eph.set_jpl_engine(DE440S)
    try:
        info = eph.engine_info()
        assert info["name"].startswith("jpl:")
        assert len(info["bodies"]) == 11
        during = eph.calc_ut(JD, eph.SE_MARS, 0)["data"][0]
        # The built-in engine is within about 20" of JPL.
        assert during != before and abs(during - before) * 3600 < 30
    finally:
        eph.set_engine(None)
    assert eph.calc_ut(JD, eph.SE_MARS, 0)["data"][0] == before


def test_jpl_engine_bad_file():
    with pytest.raises(ValueError):
        eph.set_jpl_engine(__file__)


def test_wrong_argument_type():
    with pytest.raises(TypeError):
        eph.calc_ut(JD, object(), 0)
