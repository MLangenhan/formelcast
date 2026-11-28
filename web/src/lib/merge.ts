/**
 * Immutable deep merge for feed diffs (same semantics as relay/relay/state.py).
 *
 * - object into object: merged key by key
 * - object with index keys into array: `{"0": {...}, "2": {...}}` updates items
 * - array: replaces the previous value
 * - scalar: replaces the previous value
 * - `_deleted`: keys to remove (handled defensively)
 *
 * Unchanged branches keep their identity (structural sharing), so React can
 * skip re-rendering rows whose data did not change.
 */

type Json = unknown;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isIndex = (k: string): boolean => /^\d+$/.test(k);

function clone(value: Json): Json {
  if (Array.isArray(value)) return value.map(clone);
  if (isObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = clone(v);
    return out;
  }
  return value;
}

export function deepMerge(target: Json, source: Json): Json {
  if (!isObject(source)) return clone(source);

  if (Array.isArray(target)) {
    const keys = Object.keys(source).filter((k) => k !== "_deleted");
    if (keys.every(isIndex)) {
      const out = target.slice();
      for (const k of keys) {
        const idx = Number(k);
        while (out.length <= idx) out.push(null);
        out[idx] = deepMerge(out[idx], source[k]);
      }
      return out;
    }
    target = Object.fromEntries(target.map((v, i) => [String(i), v]));
  }

  const base: Record<string, unknown> = isObject(target) ? target : {};
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(source)) {
    if (k === "_deleted") {
      for (const gone of Array.isArray(v) ? v : [v]) delete out[String(gone)];
      continue;
    }
    out[k] = deepMerge(base[k], v);
  }
  return out;
}

/** Normalise an array that may arrive as an index-keyed object. */
export function toList<T>(value: T[] | Record<string, T> | null | undefined): T[] {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  return Object.keys(value)
    .filter(isIndex)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => value[k] as T);
}

/** Item `i` of an array that may arrive as an index-keyed object. */
export function itemAt<T>(
  value: T[] | Record<string, T> | null | undefined,
  i: number,
): T | undefined {
  if (!value) return undefined;
  if (Array.isArray(value)) return value[i];
  return value[String(i)];
}
