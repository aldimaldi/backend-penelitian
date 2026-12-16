import { BadRequestError } from './errors';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_PATTERN.test(val.trim());
}

export function assertValidUuid(val: unknown, _fieldName?: string): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!UUID_PATTERN.test(s)) {
    throw BadRequestError('Parameter identifikasi data tidak valid.');
  }
  return s;
}

export function toOptionalUuid(val: unknown, _fieldName?: string): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const s = String(val).trim();
  if (s === '') return null;
  if (!UUID_PATTERN.test(s)) {
    throw BadRequestError('Parameter identifikasi data tidak valid.');
  }
  return s;
}

export function parseJsonField<T>(raw: unknown, _fieldName: string, fallback?: T): T {
  if (raw === undefined || raw === null || raw === '') {
    if (fallback !== undefined) return fallback;
    throw BadRequestError('Mohon lengkapi seluruh data yang wajib diisi.');
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed && fallback !== undefined) return fallback;
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      throw BadRequestError('Format data yang dikirimkan tidak valid.');
    }
  }
  return raw as T;
}

export function toOptionalString(val: unknown): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const s = String(val).trim();
  return s === '' ? null : s;
}

export function toOptionalInt(val: unknown, _fieldName?: string): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isInteger(n)) {
    throw BadRequestError('Format angka yang dimasukkan tidak valid.');
  }
  return n;
}

export function toRequiredInt(val: unknown, _fieldName?: string): number {
  if (val === undefined || val === null || val === '') {
    throw BadRequestError('Mohon lengkapi seluruh data yang wajib diisi.');
  }
  const n = Number(val);
  if (!Number.isInteger(n)) {
    throw BadRequestError('Format angka yang dimasukkan tidak valid.');
  }
  return n;
}

export function toDecimalNumber(val: unknown, _fieldName?: string, defaultVal = 0): number {
  if (val === undefined || val === null || val === '') return defaultVal;
  const n = Number(val);
  if (Number.isNaN(n) || n < 0) {
    throw BadRequestError('Nominal angka tidak valid.');
  }
  return n;
}

export function toOptionalDate(val: unknown, _fieldName?: string): Date | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) {
    throw BadRequestError('Format tanggal tidak valid.');
  }
  return d;
}

export function toBoolean(val: unknown, defaultVal = false): boolean {
  if (val === undefined || val === null || val === '') return defaultVal;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  const s = String(val).trim().toLowerCase();
  if (['true', '1', 'yes', 'ya'].includes(s)) return true;
  if (['false', '0', 'no', 'tidak'].includes(s)) return false;
  return defaultVal;
}

export function getPagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit || 10) || 10));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}
