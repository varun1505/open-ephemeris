import eph from 'open-ephemeris';
const C = eph.constants;

// Julian day (UT) to a readable UTC string.
const pad = (n) => String(n).padStart(2, '0');
function utc(jd) {
  const d = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  return `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}:${pad(Math.floor(d.second))} UTC`;
}

const start = eph.julday(2025, 1, 1, 0, C.SE_GREG_CAL);

// The next four times the Moon crosses the ecliptic.
let t = start;
for (let i = 0; i < 4; i++) {
  const r = eph.mooncross_node_ut(t, C.SEFLG_SWIEPH);
  if (r.error) throw new Error(r.error);
  // Latitude was negative just before an ascending crossing.
  const before = eph.calc_ut(r.date - 0.1, C.SE_MOON, C.SEFLG_SWIEPH).data[1];
  const kind = before < 0 ? 'ascending ' : 'descending';
  console.log(kind, utc(r.date), ' lon', r.longitude.toFixed(3), ' lat', r.latitude.toExponential(1));
  t = r.date + 1;
}
