import eph from 'open-ephemeris';
const C = eph.constants;

// A station is the moment a planet's longitude speed changes sign.
// Speed comes back in data[3] when you pass SEFLG_SPEED.
const speed = (body, jd) => eph.calc_ut(jd, body, C.SEFLG_SPEED).data[3];

function stations(body, from, to) {
  const out = [];
  let prev = speed(body, from);
  for (let d = from + 1; d <= to; d++) {
    const cur = speed(body, d);
    if (Math.sign(cur) !== Math.sign(prev)) {
      // Bisection on the speed, to about one minute.
      let lo = d - 1, hi = d;
      while (hi - lo > 1 / 1440) {
        const mid = (lo + hi) / 2;
        if (Math.sign(speed(body, mid)) === Math.sign(prev)) lo = mid; else hi = mid;
      }
      const lon = eph.calc_ut(hi, body, 0).data[0];
      out.push({ jd: hi, lon, kind: prev > 0 ? 'stations retrograde' : 'stations direct' });
    }
    prev = cur;
  }
  return out;
}

const utc = (jd) => {
  const u = eph.jdut1_to_utc(jd, C.SE_GREG_CAL);
  const p = (n) => String(n).padStart(2, '0');
  return `${u.year}-${p(u.month)}-${p(u.day)} ${p(u.hour)}:${p(u.minute)} UTC`;
};

const from = eph.julday(2027, 1, 1, 0, C.SE_GREG_CAL);
const to = eph.julday(2028, 1, 1, 0, C.SE_GREG_CAL);
for (const [name, body] of [['Mercury', C.SE_MERCURY], ['Venus', C.SE_VENUS], ['Mars', C.SE_MARS]]) {
  console.log(`${name} in 2027:`);
  const list = stations(body, from, to);
  if (list.length === 0) console.log('   no stations');
  for (const s of list) console.log('  ', s.kind.padEnd(20), utc(s.jd), ' at', s.lon.toFixed(2) + '°');
}
