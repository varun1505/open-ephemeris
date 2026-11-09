export function notImplemented(name: string): never {
  throw new Error(`open-ephemeris: ${name} is not implemented yet`);
}
