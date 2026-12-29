/** Structural equality of plain data: primitives, arrays and plain objects. */
export const isDeepEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) {
    return true;
  }

  if (!a || !b || typeof a !== "object" || typeof b !== "object") {
    return false;
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => isDeepEqual(item, b[index]))
    );
  }

  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) {
    return false;
  }

  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const keys = Object.keys(aRecord);
  return (
    keys.length === Object.keys(bRecord).length &&
    keys.every(
      (key) =>
        Object.hasOwn(bRecord, key) && isDeepEqual(aRecord[key], bRecord[key]),
    )
  );
};

/** Deep copy of plain data: primitives, arrays and plain objects. */
export const cloneDeep = <T>(value: T): T => {
  if (!value || typeof value !== "object") return value;

  if (Array.isArray(value)) {
    return value.map((item) => cloneDeep(item)) as T;
  }

  const prototype = Object.getPrototypeOf(value) as object | null;
  // A class instance is not plain data.
  if (prototype !== Object.prototype && prototype !== null) return value;

  const record = value as Record<string, unknown>;
  const copy = Object.create(prototype) as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    copy[key] = cloneDeep(record[key]);
  }

  return copy as T;
};

/** One level of {@link isDeepEqual}: nested values are compared with `Object.is`. */
export const isShallowEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) {
    return true;
  }

  if (!a || !b || typeof a !== "object" || typeof b !== "object") {
    return false;
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => Object.is(item, b[index]))
    );
  }

  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) {
    return false;
  }

  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const keys = Object.keys(aRecord);
  return (
    keys.length === Object.keys(bRecord).length &&
    keys.every(
      (key) =>
        Object.hasOwn(bRecord, key) && Object.is(aRecord[key], bRecord[key]),
    )
  );
};

export const updateIfChanged = <T>(prev: T, next: T): T =>
  isShallowEqual(prev, next) ? prev : next;

export const isEmptyObj = (value: object): boolean =>
  Object.keys(value).length === 0;

/** The fields of `next` whose value differs from `prev`, compared with `Object.is`. */
export const getChangedFields = <T extends object>(
  prev: T,
  next: T,
): Partial<T> => {
  const changed: Partial<T> = {};
  for (const key of Object.keys(next) as (keyof T)[]) {
    if (!Object.is(prev[key], next[key])) {
      changed[key] = next[key];
    }
  }
  return changed;
};
