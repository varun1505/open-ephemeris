/** The user star file shared by the stars and api_horizon fixture scripts. */

/**
 * A user star file in the sefstars.txt layout. It has the three frames, lines
 * with too few fields, CRLF line ends, a Latin-1 name, two records for one
 * name, a name that starts with a digit, and numbers written in odd ways.
 */
export const FILE_TEXT = [
  '# test star file',
  '',
  'Aldebaran    ,alTau,ICRS,04,35,55.2387,+16,30,33.485,62.78,-189.36,54.3,48.94,0.87, 16, 629',
  'Spica,alVir,ICRS,13,25,11.5793,-11,09,40.759,-42.50,-31.73,1,12.44,0.98,-10,3672\r',
  'Sirius,alCMa,2000,06,45,08.9173,-16,42,58.017,-546.01,-1223.07,-5.5,379.21,-1.46,-16,1591',
  '  \t ',
  'Old Star,olTst,1950,10,05,42.6,+12,12,44.5,-249.4,4.91,5.9,42.09,1.35,12,2149',
  'Mimosa,be-1Cru, icrs ,12,47,43.2,-59,41,19.5,-48.24,-12.82,15.6,9.25,1.25',
  'Broken,brTst,2000,1,2',
  'Zero Dec,zdTst,2000,00,10,00,-00,30,00,0,0,0,0,5.5,0,0',
  'Revati,zePscA,ICRS,01,13,43.8,+07,34,31.3,145,-55.69,15,22.09,5.24, 6, 174',
  'Revati,zePsc,ICRS,01,13,44.9,+07,34,31.9,141,-55.6,15,18.76,5.3, 6, 174',
  'Twin One,twTst,2000,02,00,00,+10,00,00,10,10,0,5,3.1,0,0',
  'Twin Two,twTst,2000,02,00,00,+10,00,00,10,10,0,5,3.1,0,0',
  '3C 273,3C273,ICRS,12,29,06.7,+02,03,08.6,0,0,47400,0,12.9,0,0',
  '61 Cyg-A,61-1Cyg,2000,21,06,53.9,+38,44,57.9,4168.3,3269.2,-65.7,285.9,5.2,0,0',
  'Café Star,céTst,fké,5.,.5,1e1,-.5,+3,1.5e,12abc,abc,Infinity,-0,0x10,0,0',
  '#Hidden,hiTst,ICRS,01,00,00,+01,00,00,0,0,0,0,1,0,0',
  ' Spaced Name , spTst , 2000 , 23 , 59 , 59.9 , -89 , 59 , 59.9 , 1.5 , -2.5 , 3 , 0 , 6 ,,',
  'OnlyName',
  ',noName,ICRS,03,00,00,-45,00,00,5,5,5,5,5,0,0',
  'Last Star,laTst,1950,18,00,00,-30,00,00,-10,20,-30,40,2.2,0,0\r',
].join('\n');
