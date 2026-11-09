import eph from 'open-ephemeris';

const letters = 'ABCDEFGHIiJKLMNOPQRSTUVWXY';
console.log('| Letter | Name |');
console.log('|---|---|');
for (const ch of letters) console.log(`| \`${ch}\` | ${eph.house_name(ch)} |`);
