/** Like ref.ts but imports only the eclipse API, so other modules' work in progress cannot break it. */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as eclipses from '../src/api/eclipses.ts';
const require = createRequire(import.meta.url);
export const ref = require('sweph') as typeof import('sweph');
export const C = ref.constants;
ref.set_ephe_path(fileURLToPath(new URL('./ephe/', import.meta.url)));
export const ours = eclipses;
