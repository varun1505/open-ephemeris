import eph from 'open-ephemeris';
const C = eph.constants;

// Print all 47 predefined ayanamsas as a markdown table, with the value on 1 Jan 2000.
const jd = eph.julday(2000, 1, 1, 0, C.SE_GREG_CAL);
const byNumber = Object.entries(C)
  .filter(([k]) => k.startsWith('SE_SIDM_') && k !== 'SE_SIDM_USER')
  .sort((a, b) => a[1] - b[1]);

console.log('| Number | Constant | Name | Value on 2000-01-01 |');
console.log('|---|---|---|---|');
for (const [key, n] of byNumber) {
  eph.set_sid_mode(n, 0, 0);
  const aya = eph.get_ayanamsa_ut(jd);
  console.log(`| ${n} | \`${key}\` | ${eph.get_ayanamsa_name(n)} | ${aya.toFixed(4)}° |`);
}
