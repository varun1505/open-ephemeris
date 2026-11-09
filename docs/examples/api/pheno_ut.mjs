import eph from 'open-ephemeris';
const C = eph.constants;

const jd = eph.julday(2024, 1, 1, 0, C.SE_GREG_CAL); // UT

for (const [name, ipl] of [['Moon', C.SE_MOON], ['Venus', C.SE_VENUS], ['Jupiter', C.SE_JUPITER]]) {
  const p = eph.pheno_ut(jd, ipl, C.SEFLG_SWIEPH);
  if (p.flag < 0) throw new Error(p.error);
  const [phaseAngle, phase, elongation, diameter, magnitude] = p.data;
  console.log(
    name.padEnd(8),
    'phase angle', phaseAngle.toFixed(2).padStart(7),
    ' lit', (phase * 100).toFixed(1).padStart(5) + '%',
    ' elongation', elongation.toFixed(2).padStart(6),
    ' diameter', (diameter * 3600).toFixed(1).padStart(7) + '"',
    ' mag', magnitude.toFixed(2),
  );
}

// pheno takes TT instead of UT. The difference here is about 69 seconds.
const tt = jd + eph.deltat(jd);
console.log('Venus via pheno (TT):', eph.pheno(tt, C.SE_VENUS, C.SEFLG_SWIEPH).data[4].toFixed(2));
