/**
 * Internal, for the tests: the one piece of global state they touch directly.
 *
 * The settings live in the WebAssembly core. Use the API (`set_topo`,
 * `set_sid_mode`, `close`, ...) to change them.
 */

import { call } from './core.ts';

/** The observer place, as `set_topo` stores it. */
export interface Topo { lon: number; lat: number; alt: number }

/** @internal */
export const state = {
  /** The observer place, or null before any `set_topo` call. */
  get topo(): Topo | null {
    return call('__get_topo', []);
  },
  /** Only null is accepted: it forgets the observer place. */
  set topo(v: null) {
    if (v !== null) throw new Error('open-ephemeris: state.topo can only be set to null; use set_topo to set a place');
    call('__clear_topo', []);
  },
};
