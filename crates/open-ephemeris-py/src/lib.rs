//! Python interface of open-ephemeris.
//!
//! One function, `call(name, args)`, reaches every API function. The Python
//! package wraps it in named functions (python/open_ephemeris/__init__.py).

use std::rc::Rc;

use open_ephemeris::dispatch;
use open_ephemeris::engine::{self, EngineBody, EphemerisEngine, JplEngine, StateVector};
use open_ephemeris::value::Value;
use open_ephemeris::{constants, ErrorKind};
use pyo3::exceptions::{PyRuntimeError, PyTypeError, PyValueError};
use pyo3::prelude::*;
use pyo3::types::{PyBool, PyDict, PyFloat, PyInt, PyList, PyString, PyTuple};

fn to_value(obj: &Bound<'_, PyAny>) -> PyResult<Value> {
    if obj.is_none() {
        return Ok(Value::Null);
    }
    // bool is a subclass of int in Python: test it first.
    if let Ok(b) = obj.downcast::<PyBool>() {
        return Ok(Value::Bool(b.is_true()));
    }
    if obj.is_instance_of::<PyInt>() || obj.is_instance_of::<PyFloat>() {
        return Ok(Value::Num(obj.extract::<f64>()?));
    }
    if let Ok(s) = obj.downcast::<PyString>() {
        return Ok(Value::Str(s.to_string()));
    }
    if let Ok(d) = obj.downcast::<PyDict>() {
        let mut fields = Vec::with_capacity(d.len());
        for (k, v) in d.iter() {
            fields.push((k.extract::<String>()?, to_value(&v)?));
        }
        return Ok(Value::Map(fields));
    }
    if obj.downcast::<PyList>().is_ok() || obj.downcast::<PyTuple>().is_ok() {
        let mut items = Vec::new();
        for item in obj.try_iter()? {
            items.push(to_value(&item?)?);
        }
        return Ok(Value::List(items));
    }
    // Anything else that acts like a number (numpy scalars, Decimal, Fraction).
    if let Ok(x) = obj.extract::<f64>() {
        return Ok(Value::Num(x));
    }
    Err(PyTypeError::new_err(format!("open-ephemeris: cannot pass a {} to the library", obj.get_type().name()?)))
}

fn to_py(py: Python<'_>, v: &Value) -> PyResult<PyObject> {
    Ok(match v {
        Value::Null => py.None(),
        Value::Bool(b) => b.into_pyobject(py)?.to_owned().into_any().unbind(),
        Value::Num(x) => x.into_pyobject(py)?.into_any().unbind(),
        Value::Int(x) => x.into_pyobject(py)?.into_any().unbind(),
        Value::Str(s) => s.into_pyobject(py)?.into_any().unbind(),
        Value::List(items) => {
            let out = PyList::empty(py);
            for i in items {
                out.append(to_py(py, i)?)?;
            }
            out.into_any().unbind()
        }
        Value::Map(fields) => {
            let out = PyDict::new(py);
            for (k, v) in fields {
                out.set_item(k, to_py(py, v)?)?;
            }
            out.into_any().unbind()
        }
    })
}

/// Call an API function by its name with a list or tuple of arguments.
#[pyfunction]
fn call(py: Python<'_>, name: &str, args: &Bound<'_, PyAny>) -> PyResult<PyObject> {
    let args = match to_value(args)? {
        Value::List(items) => items,
        _ => return Err(PyTypeError::new_err("open-ephemeris: args must be a list or tuple")),
    };
    match dispatch::call(name, &args) {
        Ok(v) => to_py(py, &v),
        Err(e) if e.kind == ErrorKind::Type => Err(PyValueError::new_err(e.message)),
        Err(e) => Err(PyRuntimeError::new_err(e.message)),
    }
}

/// Every constant as a dict: name to int, float or str.
#[pyfunction]
fn all_constants(py: Python<'_>) -> PyResult<PyObject> {
    let out = PyDict::new(py);
    for (name, value) in constants::ALL {
        match value {
            constants::ConstValue::Int(x) => out.set_item(name, x)?,
            constants::ConstValue::Float(x) => out.set_item(name, x)?,
            constants::ConstValue::Str(x) => out.set_item(name, x)?,
        }
    }
    Ok(out.into_any().unbind())
}

/// Names of the functions `call` knows.
#[pyfunction]
fn function_names() -> Vec<&'static str> {
    dispatch::names()
}

/// An engine written in Python: any object with `heliocentric(body, tt)`,
/// `sun_barycentric(tt)` and `geocentric_moon(tt)`, each returning six
/// numbers (position in AU, velocity in AU/day, ICRF).
struct PyEngine {
    obj: PyObject,
    name: String,
    bodies: Vec<EngineBody>,
    range: (f64, f64),
}

fn state_of(result: PyResult<Bound<'_, PyAny>>) -> StateVector {
    let nan = StateVector { pos: [f64::NAN; 3], vel: [f64::NAN; 3] };
    match result.and_then(|r| r.extract::<Vec<f64>>()) {
        Ok(v) if v.len() >= 6 => StateVector { pos: [v[0], v[1], v[2]], vel: [v[3], v[4], v[5]] },
        // The engine interface cannot report an error: a failed call gives
        // NaN, which the caller sees as a NaN position.
        _ => nan,
    }
}

impl EphemerisEngine for PyEngine {
    fn name(&self) -> String {
        self.name.clone()
    }
    fn bodies(&self) -> Vec<EngineBody> {
        self.bodies.clone()
    }
    fn range(&self) -> (f64, f64) {
        self.range
    }
    fn heliocentric(&self, body: EngineBody, tt: f64) -> StateVector {
        Python::with_gil(|py| state_of(self.obj.bind(py).call_method1("heliocentric", (body.name(), tt))))
    }
    fn sun_barycentric(&self, tt: f64) -> StateVector {
        Python::with_gil(|py| state_of(self.obj.bind(py).call_method1("sun_barycentric", (tt,))))
    }
    fn geocentric_moon(&self, tt: f64) -> StateVector {
        Python::with_gil(|py| state_of(self.obj.bind(py).call_method1("geocentric_moon", (tt,))))
    }
}

/// Replace the source of planet positions on this thread. `None` puts the
/// built-in engine back.
#[pyfunction]
#[pyo3(signature = (engine=None))]
fn set_engine(engine: Option<Bound<'_, PyAny>>) -> PyResult<()> {
    let Some(obj) = engine else {
        engine::set_engine(Rc::new(engine::AstronomyEngine::new()));
        return Ok(());
    };
    let name = obj.getattr("name").and_then(|n| n.extract::<String>()).unwrap_or_else(|_| "custom".to_string());
    let bodies = match obj.getattr("bodies") {
        Ok(b) => {
            let mut out = Vec::new();
            for item in b.try_iter()? {
                let s = item?.extract::<String>()?;
                out.push(EngineBody::from_name(&s).ok_or_else(|| PyValueError::new_err(format!("unknown body {s}")))?);
            }
            out
        }
        Err(_) => EngineBody::ALL.to_vec(),
    };
    let range = obj.getattr("range").and_then(|r| r.extract::<(f64, f64)>()).unwrap_or((f64::NEG_INFINITY, f64::INFINITY));
    engine::set_engine(Rc::new(PyEngine { obj: obj.unbind(), name, bodies, range }));
    Ok(())
}

/// Use a NASA JPL ephemeris file (SPK `.bsp`, such as DE440) on this thread.
#[pyfunction]
fn set_jpl_engine(path: &str) -> PyResult<()> {
    let e = JplEngine::open(path).map_err(|e| PyValueError::new_err(e.message))?;
    engine::set_engine(Rc::new(e));
    Ok(())
}

/// Name, bodies and valid TT range of the engine in use.
#[pyfunction]
fn engine_info(py: Python<'_>) -> PyResult<PyObject> {
    let e = engine::get_engine();
    let out = PyDict::new(py);
    out.set_item("name", e.name())?;
    out.set_item("bodies", e.bodies().iter().map(|b| b.name()).collect::<Vec<_>>())?;
    out.set_item("range", e.range())?;
    Ok(out.into_any().unbind())
}

#[pymodule]
fn _core(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_function(wrap_pyfunction!(call, m)?)?;
    m.add_function(wrap_pyfunction!(all_constants, m)?)?;
    m.add_function(wrap_pyfunction!(function_names, m)?)?;
    m.add_function(wrap_pyfunction!(set_engine, m)?)?;
    m.add_function(wrap_pyfunction!(set_jpl_engine, m)?)?;
    m.add_function(wrap_pyfunction!(engine_info, m)?)?;
    Ok(())
}
