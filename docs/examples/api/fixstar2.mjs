import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.utc_to_jd(2024, 1, 1, 0, 0, 0, C.SE_GREG_CAL).data[1];

// fixstar2 wants the full name. A prefix fails.
console.log(eph.fixstar2_ut('Aldebaran', jd, 0).name);
console.log(eph.fixstar2_ut('Aldeb', jd, 0).error);
console.log(eph.fixstar2_ut(',alTau', jd, 0).name);

// Revati appears twice in the catalogue (zePsc and zePscA).
// fixstar2 picks the lower designation.
console.log(eph.fixstar2_ut('Revati', jd, 0).name);

// Numbers count through the catalogue in a different order for each family.
console.log('fixstar_ut("1"): ', eph.fixstar_ut('1', jd, 0).name);
console.log('fixstar2_ut("1"):', eph.fixstar2_ut('1', jd, 0).name);
