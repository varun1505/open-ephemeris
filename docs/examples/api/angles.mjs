import eph from 'open-ephemeris';

console.log('degnorm(-30)          =', eph.degnorm(-30));
console.log('degnorm(725)          =', eph.degnorm(725));
console.log('radnorm(-1)           =', eph.radnorm(-1).toFixed(6));
console.log('difdegn(10, 350)      =', eph.difdegn(10, 350));
console.log('difdegn(350, 10)      =', eph.difdegn(350, 10));
console.log('difdeg2n(10, 350)     =', eph.difdeg2n(10, 350));
console.log('difdeg2n(350, 10)     =', eph.difdeg2n(350, 10));
console.log('difrad2n(0.1, 6.2)    =', eph.difrad2n(0.1, 6.2).toFixed(6));
console.log('deg_midp(350, 20)     =', eph.deg_midp(350, 20));
console.log('rad_midp(6.2, 0.2)    =', eph.rad_midp(6.2, 0.2).toFixed(6));
console.log('d2l(2.5), d2l(-2.5)   =', eph.d2l(2.5), eph.d2l(-2.5));
