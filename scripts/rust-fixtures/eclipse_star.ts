/** Fixtures for crates/open-ephemeris/tests/eclipse_star.rs. Run: npx vite-node scripts/rust-fixtures/eclipse_star.ts */
import { save, spread } from './lib.ts';
import { starTarget } from '../../src/core/eclipse-star.ts';
import { bodies } from '../../src/core/eclipse-geom.ts';
import { geoSep, nextConjunction } from '../../src/core/eclipse-search.ts';
import { state, resetState } from '../../src/state.ts';

resetState();
state.ephePath = '';

const J2000 = 2451545;
const dates = [J2000, 2457800.5, 2460000.123, ...spread(4, J2000 - 365250 * 2, J2000 + 365250 * 2)];
const names = ['Regulus', 'Spica', 'Aldebaran', 'Antares', 'regulus', ',alTau', 'Alcyone', 'Reg', '1', 'NoSuchStar', '', ',zz', 'Sirius'];

const stars = names.map((name) => {
  const t = starTarget(name);
  if (typeof t === 'string') return { name, error: t };
  return {
    name, ipl: t.ipl, star: t.star, radius: t.radius,
    dirs: dates.map((tt) => [tt, ...t.starDir!(tt)]),
    // The target in use: Moon and star vectors, separation, next conjunction.
    use: [dates[1]!, ...bodies(dates[1]!, t).T, geoSep(dates[1]!, t), nextConjunction(dates[1]!, t, 1), nextConjunction(dates[1]!, t, -1)],
  };
});
console.log(stars.map((s) => ('error' in s ? `${s.name}: ${s.error}` : `${s.name} -> ${s.star}`)).join('\n'));
save('eclipse_star', { stars });
