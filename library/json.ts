import { errorText } from "./error";

type Parse<T> = (value: unknown, path: string) => T;

export const string: Parse<string> = (value, path) => {
  if (typeof value !== "string") {
    throw new Error(`${path} must be a string`);
  }
  return value;
};

export const number: Parse<number> = (value, path) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${path} must be a number`);
  }
  return value;
};

export const boolean: Parse<boolean> = (value, path) => {
  if (typeof value !== "boolean") {
    throw new Error(`${path} must be a boolean`);
  }
  return value;
};

export function integer(min: number): Parse<number> {
  return (value, path) => {
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < min
    ) {
      throw new Error(`${path}: expected an integer >= ${min}`);
    }
    return value;
  };
}

export function nullable<T>(parse: Parse<T>): Parse<T | null> {
  return (value, path) => (value === null ? null : parse(value, path));
}

export function array<T>(parse: Parse<T>): Parse<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) {
      throw new Error(`${path} must be an array`);
    }
    return value.map((item, index) => parse(item, `${path}[${index}]`));
  };
}

export function triple<T>(parse: Parse<T>): Parse<[T, T, T]> {
  return (value, path) => {
    if (!Array.isArray(value) || value.length !== 3) {
      throw new Error(`${path} must be an array of 3`);
    }
    return [
      parse(value[0], `${path}[0]`),
      parse(value[1], `${path}[1]`),
      parse(value[2], `${path}[2]`),
    ];
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type Shape = Record<string, Parse<unknown>>;
type Parsed<S extends Shape> = { [K in keyof S]: ReturnType<S[K]> };

export function exactObject<S extends Shape>(shape: S): Parse<Parsed<S>> {
  const fields = Object.entries(shape);
  return (value, path) => {
    if (!isObject(value)) {
      throw new Error(`${path} must be a json object`);
    }
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(shape, key)) {
        throw new Error(`${path}: unknown field ${key}`);
      }
    }
    return Object.fromEntries(
      fields.map(([key, parse]) => [key, parse(value[key], `${path} ${key}`)]),
    ) as Parsed<S>;
  };
}

export function refine<T>(
  parse: Parse<T>,
  check: (value: T, path: string) => void,
): Parse<T> {
  return (value, path) => {
    const parsed = parse(value, path);
    check(parsed, path);
    return parsed;
  };
}

export function text<T>(parse: Parse<T>, source: string, path: string): T {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (error) {
    throw new Error(`${path} must be json: ${errorText(error)}`, {
      cause: error,
    });
  }
  return parse(value, path);
}
