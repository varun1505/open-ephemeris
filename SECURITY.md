# Security

## Report a vulnerability

Do not open a public issue for a security problem.

Report it privately on GitHub: open the [Security tab](https://github.com/varun1505/open-ephemeris/security) and choose **Report a vulnerability**.

Please include:

- what the problem is and what it lets an attacker do,
- the steps or the input that trigger it,
- the package (npm, Python or Rust) and its version.

## Supported versions

Only the latest release gets security fixes.

## What counts

open-ephemeris does calculations. It opens no network connections. It reads one kind of file: the star file `sefstars.txt`, and only from the folder you pass to `set_ephe_path`.

Problems worth reporting:

- an input that crashes or hangs the library,
- reading or writing memory out of bounds,
- reading a file outside the folder given to `set_ephe_path`.

In the Python package a Rust panic ends the Python process. An input that causes a panic is worth reporting.

A wrong planet position is a bug, not a security problem. Open a normal [issue](https://github.com/varun1505/open-ephemeris/issues) for that.
