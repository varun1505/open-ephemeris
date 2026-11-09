import eph from 'open-ephemeris';
const C = eph.constants;

for (const ipl of [C.SE_SUN, C.SE_MOON, C.SE_TRUE_NODE, C.SE_MEAN_APOG, C.SE_CUPIDO, 10433, 99]) {
  console.log(String(ipl).padStart(5), eph.get_planet_name(ipl));
}
