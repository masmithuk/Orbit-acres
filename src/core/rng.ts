/** Pure mulberry32. State is a uint32 number; every call returns the new state. */
export function nextFloat(rng: number): [value: number, rng: number] {
  const state = (rng + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, state];
}

/** Inclusive integer in [min, max]. */
export function nextInt(rng: number, min: number, max: number): [number, number] {
  const [v, next] = nextFloat(rng);
  return [min + Math.floor(v * (max - min + 1)), next];
}

export function pick<T>(rng: number, arr: T[]): [T, number] {
  const [i, next] = nextInt(rng, 0, arr.length - 1);
  return [arr[i] as T, next];
}
