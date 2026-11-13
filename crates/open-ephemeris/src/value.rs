//! A small dynamic value, for bindings to other languages.
//!
//! The typed Rust API is the real one. Bindings (WebAssembly, Python) call
//! `crate::dispatch::call` with a function name and a list of `Value`s and get
//! a `Value` back, so each binding only has to convert this one type.
//!
//! `encode` and `decode` turn a value into bytes and back. The format is
//! private to this library and its bindings:
//!
//! | tag | meaning | payload |
//! |---|---|---|
//! | 0 | null | |
//! | 1 | false | |
//! | 2 | true | |
//! | 3 | number | f64, little endian |
//! | 4 | string | u32 length, UTF-8 bytes |
//! | 5 | list | u32 count, values |
//! | 6 | map | u32 count, then (string without tag, value) pairs |
//! | 7 | list of numbers | u32 count, f64s |

use crate::error::{Error, Result};

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Null,
    Bool(bool),
    Num(f64),
    /// A number that is an integer by nature (a flag, a count). Languages
    /// with a separate integer type show it as one. Encoded like `Num`.
    Int(i64),
    Str(String),
    List(Vec<Value>),
    /// Fields in order. Keys are the JavaScript-style names of the API.
    Map(Vec<(String, Value)>),
}

impl Value {
    pub fn nums(xs: &[f64]) -> Value {
        Value::List(xs.iter().map(|x| Value::Num(*x)).collect())
    }

    pub fn map(fields: Vec<(&str, Value)>) -> Value {
        Value::Map(fields.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
    }

    /// Field of a map, if this is a map that has it.
    pub fn get(&self, key: &str) -> Option<&Value> {
        match self {
            Value::Map(fields) => fields.iter().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }

    pub fn as_f64(&self) -> Option<f64> {
        match self {
            Value::Num(x) => Some(*x),
            Value::Int(x) => Some(*x as f64),
            _ => None,
        }
    }

    pub fn as_str(&self) -> Option<&str> {
        match self {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }

    pub fn as_list(&self) -> Option<&[Value]> {
        match self {
            Value::List(v) => Some(v),
            _ => None,
        }
    }
}

impl From<f64> for Value {
    fn from(x: f64) -> Value { Value::Num(x) }
}
impl From<i32> for Value {
    fn from(x: i32) -> Value { Value::Int(x as i64) }
}
impl From<bool> for Value {
    fn from(x: bool) -> Value { Value::Bool(x) }
}
impl From<&str> for Value {
    fn from(x: &str) -> Value { Value::Str(x.to_string()) }
}
impl From<String> for Value {
    fn from(x: String) -> Value { Value::Str(x) }
}
impl<const N: usize> From<[f64; N]> for Value {
    fn from(x: [f64; N]) -> Value { Value::nums(&x) }
}
impl From<Vec<f64>> for Value {
    fn from(x: Vec<f64>) -> Value { Value::nums(&x) }
}
impl From<&[f64]> for Value {
    fn from(x: &[f64]) -> Value { Value::nums(x) }
}
impl<T: Into<Value>> From<Option<T>> for Value {
    fn from(x: Option<T>) -> Value {
        match x {
            Some(v) => v.into(),
            None => Value::Null,
        }
    }
}

/// JavaScript's ToInt32: truncate, then wrap to 32 bits. NaN and infinities give 0.
pub fn to_int32(x: f64) -> i32 {
    if !x.is_finite() {
        return 0;
    }
    let t = x.trunc() % 4294967296.0;
    (t as i64) as u32 as i32
}

// --- bytes -------------------------------------------------------------------

fn put_str(out: &mut Vec<u8>, s: &str) {
    out.extend_from_slice(&(s.len() as u32).to_le_bytes());
    out.extend_from_slice(s.as_bytes());
}

/// Append the bytes of a value.
pub fn encode(v: &Value, out: &mut Vec<u8>) {
    match v {
        Value::Null => out.push(0),
        Value::Bool(false) => out.push(1),
        Value::Bool(true) => out.push(2),
        Value::Num(x) => {
            out.push(3);
            out.extend_from_slice(&x.to_le_bytes());
        }
        Value::Int(x) => {
            out.push(3);
            out.extend_from_slice(&(*x as f64).to_le_bytes());
        }
        Value::Str(s) => {
            out.push(4);
            put_str(out, s);
        }
        Value::List(items) => {
            if !items.is_empty() && items.iter().all(|i| matches!(i, Value::Num(_) | Value::Int(_))) {
                out.push(7);
                out.extend_from_slice(&(items.len() as u32).to_le_bytes());
                for i in items {
                    out.extend_from_slice(&i.as_f64().unwrap_or(f64::NAN).to_le_bytes());
                }
            } else {
                out.push(5);
                out.extend_from_slice(&(items.len() as u32).to_le_bytes());
                for i in items {
                    encode(i, out);
                }
            }
        }
        Value::Map(fields) => {
            out.push(6);
            out.extend_from_slice(&(fields.len() as u32).to_le_bytes());
            for (k, v) in fields {
                put_str(out, k);
                encode(v, out);
            }
        }
    }
}

struct Reader<'a> {
    buf: &'a [u8],
    pos: usize,
}

fn truncated() -> Error {
    Error::other("open-ephemeris: malformed call data")
}

impl Reader<'_> {
    fn take(&mut self, n: usize) -> Result<&[u8]> {
        let end = self.pos.checked_add(n).filter(|e| *e <= self.buf.len()).ok_or_else(truncated)?;
        let s = &self.buf[self.pos..end];
        self.pos = end;
        Ok(s)
    }
    fn u32(&mut self) -> Result<usize> {
        let b = self.take(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize)
    }
    fn f64(&mut self) -> Result<f64> {
        let b = self.take(8)?;
        let mut a = [0u8; 8];
        a.copy_from_slice(b);
        Ok(f64::from_le_bytes(a))
    }
    fn string(&mut self) -> Result<String> {
        let n = self.u32()?;
        let b = self.take(n)?;
        String::from_utf8(b.to_vec()).map_err(|_| truncated())
    }
    fn value(&mut self, depth: u32) -> Result<Value> {
        if depth > 64 {
            return Err(truncated());
        }
        let tag = self.take(1)?[0];
        Ok(match tag {
            0 => Value::Null,
            1 => Value::Bool(false),
            2 => Value::Bool(true),
            3 => Value::Num(self.f64()?),
            4 => Value::Str(self.string()?),
            5 => {
                let n = self.u32()?;
                let mut items = Vec::with_capacity(n.min(4096));
                for _ in 0..n {
                    items.push(self.value(depth + 1)?);
                }
                Value::List(items)
            }
            6 => {
                let n = self.u32()?;
                let mut fields = Vec::with_capacity(n.min(4096));
                for _ in 0..n {
                    let k = self.string()?;
                    fields.push((k, self.value(depth + 1)?));
                }
                Value::Map(fields)
            }
            7 => {
                let n = self.u32()?;
                let mut items = Vec::with_capacity(n.min(4096));
                for _ in 0..n {
                    items.push(Value::Num(self.f64()?));
                }
                Value::List(items)
            }
            _ => return Err(truncated()),
        })
    }
}

/// Read one value from bytes written by `encode`.
pub fn decode(buf: &[u8]) -> Result<Value> {
    let mut r = Reader { buf, pos: 0 };
    let v = r.value(0)?;
    if r.pos != buf.len() {
        return Err(truncated());
    }
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip() {
        let v = Value::map(vec![
            ("flag", Value::Num(-1.0)),
            ("error", Value::from("no")),
            ("data", Value::nums(&[1.5, f64::NAN, f64::INFINITY, -0.0])),
            ("mixed", Value::List(vec![Value::Null, Value::Bool(true), Value::from("é"), Value::List(vec![])])),
        ]);
        let mut b = Vec::new();
        encode(&v, &mut b);
        let back = decode(&b).unwrap();
        // NaN != NaN, so compare the debug text.
        assert_eq!(format!("{v:?}"), format!("{back:?}"));
        assert!(decode(&b[..b.len() - 1]).is_err());
    }

    #[test]
    fn to_int32_matches_javascript() {
        assert_eq!(to_int32(3.9), 3);
        assert_eq!(to_int32(-3.9), -3);
        assert_eq!(to_int32(4294967296.0 + 5.0), 5);
        assert_eq!(to_int32(2147483648.0), -2147483648);
        assert_eq!(to_int32(f64::NAN), 0);
        assert_eq!(to_int32(-1.0), -1);
    }
}
