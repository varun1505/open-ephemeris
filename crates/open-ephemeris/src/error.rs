//! The error type shared by every module.

use std::fmt;

/// What kind of failure this is. The API layer turns some kinds into a
/// `flag: -1` result and passes others on to the caller.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorKind {
    /// A body or date the ephemeris cannot compute.
    Calc,
    /// A crossing search failed.
    Cross,
    /// A heliacal event search failed.
    Heliacal,
    /// An argument has the wrong type or an invalid value.
    Type,
    /// The function is not supported.
    NotImplemented,
    /// Anything else.
    Other,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Error {
    pub kind: ErrorKind,
    pub message: String,
    /// Return code reported in the `flag` field of a result. -1 unless a
    /// function defines another code.
    pub code: i32,
}

impl Error {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Error { kind, message: message.into(), code: -1 }
    }
    pub fn with_code(kind: ErrorKind, message: impl Into<String>, code: i32) -> Self {
        Error { kind, message: message.into(), code }
    }
    pub fn calc(message: impl Into<String>) -> Self { Self::new(ErrorKind::Calc, message) }
    pub fn cross(message: impl Into<String>) -> Self { Self::new(ErrorKind::Cross, message) }
    pub fn heliacal(message: impl Into<String>) -> Self { Self::new(ErrorKind::Heliacal, message) }
    pub fn type_error(message: impl Into<String>) -> Self { Self::new(ErrorKind::Type, message) }
    pub fn other(message: impl Into<String>) -> Self { Self::new(ErrorKind::Other, message) }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for Error {}

pub type Result<T> = std::result::Result<T, Error>;
