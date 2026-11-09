import eph from 'open-ephemeris';

// 1 degree = 3600 arc seconds = 360000 centiseconds.
const cs = (deg) => Math.round(deg * 360000);

const lon = cs(123.4567); // 3 deg 27' 24" in the 5th sign (Leo)
console.log('csnorm(-cs(10))           =', eph.csnorm(-cs(10)), '=', eph.csnorm(-cs(10)) / 360000, 'deg');
console.log('difcsn(cs(10), cs(350))   =', eph.difcsn(cs(10), cs(350)) / 360000, 'deg');
console.log('difcs2n(cs(350), cs(10))  =', eph.difcs2n(cs(350), cs(10)) / 360000, 'deg');
console.log('csroundsec(lon)           =', eph.csroundsec(lon));
console.log('cs2degstr(lon)            =', JSON.stringify(eph.cs2degstr(lon)));
console.log('cs2lonlatstr(cs(77.59))   =', eph.cs2lonlatstr(cs(77.59), 'E', 'W'));
console.log('cs2lonlatstr(cs(-33.87))  =', eph.cs2lonlatstr(cs(-33.87), 'N', 'S'));
console.log('cs2timestr(cs(13.5))      =', eph.cs2timestr(cs(13.5), ':', false));
console.log('cs2timestr(cs(13.5), true)=', eph.cs2timestr(cs(13.5), ':', true));
