import eph from 'open-ephemeris';

console.log(eph.date_conversion(2024, 2, 29, 12, 'g')); // 2024 is a leap year
console.log(eph.date_conversion(2023, 2, 29, 12, 'g')); // no 29 February in 2023
