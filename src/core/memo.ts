/** Tiny fixed-size cache keyed by number (or string), for hot pure functions. */
export function memo<K, V>(size: number, fn: (k: K) => V): (k: K) => V {
  const keys: K[] = [];
  const vals: V[] = [];
  let next = 0;
  return (k: K) => {
    for (let i = 0; i < keys.length; i++) if (keys[i] === k) return vals[i]!;
    const v = fn(k);
    keys[next] = k;
    vals[next] = v;
    next = (next + 1) % size;
    return v;
  };
}
