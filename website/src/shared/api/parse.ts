import { ApiError, isRecord } from './client';

export function unexpected(): ApiError {
  return new ApiError(200, 'UNEXPECTED_RESPONSE', 'The server returned an unexpected response');
}

/** Reads fields of an API response, failing clearly when one has the wrong type. */
export class Reader {
  private readonly data: Record<string, unknown>;

  constructor(value: unknown) {
    if (!isRecord(value)) throw unexpected();
    this.data = value;
  }

  string(key: string): string {
    const value = this.data[key];
    if (typeof value !== 'string') throw unexpected();
    return value;
  }

  number(key: string): number {
    const value = this.data[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) throw unexpected();
    return value;
  }

  boolean(key: string): boolean {
    const value = this.data[key];
    if (typeof value !== 'boolean') throw unexpected();
    return value;
  }

  list<T>(key: string, parse: (item: unknown) => T): T[] {
    const value = this.data[key];
    if (!Array.isArray(value)) throw unexpected();
    return value.map((item: unknown) => parse(item));
  }

  object<T>(key: string, parse: (reader: Reader) => T): T {
    return parse(new Reader(this.data[key]));
  }

  nullable<T>(key: string, parse: (value: unknown) => T): T | null {
    const value = this.data[key];
    return value === null || value === undefined ? null : parse(value);
  }
}

export function asString(value: unknown): string {
  if (typeof value !== 'string') throw unexpected();
  return value;
}
