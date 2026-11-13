import { constants } from '../../src/constants.ts';
import { save } from './lib.ts';

// Every name and value, in the order of the TS object.
save('constants', Object.entries(constants));
