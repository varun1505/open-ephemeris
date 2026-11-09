import eph from 'open-ephemeris';
const C = eph.constants;

console.log('version          ', eph.version());
console.log('get_library_path ', eph.get_library_path());
console.log('get_current_file_data', eph.get_current_file_data(0));
console.log('get_tid_acc      ', eph.get_tid_acc());
