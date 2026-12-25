/**
 * Helpers for the generated database types, which reject an explicit
 * `undefined` on optional columns and arguments.
 */

/** Drops keys whose value is `undefined` — exactly what the JSON request body does anyway. */
export function defined<T extends object>(obj: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value;
  }
  return out as { [K in keyof T]: Exclude<T[K], undefined> };
}

/**
 * Nullable database-function arguments are typed as optional strings. The
 * database accepts NULL (or an omitted argument) for them, so this passes the
 * value through unchanged while satisfying the generated type.
 */
export function rpcArg<T>(value: T | null | undefined): T {
  return value as T;
}
