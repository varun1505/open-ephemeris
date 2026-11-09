#!/bin/sh
# Download the Swiss Ephemeris data files used by the reference library in tests.
# They are AGPL-licensed data, used only for comparison, never shipped.
set -e
cd "$(dirname "$0")/../test"
mkdir -p ephe
for f in sepl_18.se1 semo_18.se1 seas_18.se1 sefstars.txt; do
  [ -f "ephe/$f" ] || curl -sfL -o "ephe/$f" "https://raw.githubusercontent.com/aloistr/swisseph/master/ephe/$f"
done
