/**
 * Internal: throw for a function that open-ephemeris does not support yet.
 *
 * @param name Function name, used in the error message.
 */
export function notImplemented(name: string): never {
  throw new Error(`open-ephemeris: ${name} is not implemented yet`);
}
