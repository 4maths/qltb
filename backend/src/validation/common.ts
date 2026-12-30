import { z } from 'zod';
import { notFound, validationError, type FieldErrors } from '../errors';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuidV4 = (value: string): boolean => UUID_V4.test(value);

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD. */
export const todayInVietnam = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);

const clean = (value: string): string => value.normalize('NFC').trim();
// PostgreSQL không lưu được ký tự NUL.
const NO_NUL = /^[^\u0000]*$/;

export const requiredText = (label: string, max: number) =>
  z.string({ error: `Vui lòng nhập ${label}.` }).transform(clean).pipe(
    z.string()
      .min(1, `Vui lòng nhập ${label}.`)
      .max(max, `Nội dung không được dài quá ${max} ký tự.`)
      .regex(NO_NUL, 'Nội dung có ký tự không hợp lệ.'));

export const optionalText = (max: number) =>
  z.string({ error: 'Nội dung không hợp lệ.' }).nullable().transform((value) => (value === null ? null : clean(value) || null)).pipe(
    z.string()
      .max(max, `Nội dung không được dài quá ${max} ký tự.`)
      .regex(NO_NUL, 'Nội dung có ký tự không hợp lệ.')
      .nullable());

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && value >= '1900-01-01';
}

export const pastDate = (label: string) =>
  z.string({ error: `Vui lòng nhập ${label}.` })
    .min(1, `Vui lòng nhập ${label}.`)
    .refine((value) => !value || isRealDate(value), 'Ngày không hợp lệ.')
    .refine((value) => !isRealDate(value) || value <= todayInVietnam(), 'Ngày không được sau hôm nay.');

const ID = /^[1-9]\d{0,14}$/;

export function parseIdParam(raw: unknown, message: string): number {
  if (typeof raw !== 'string' || !ID.test(raw)) throw notFound(message);
  return Number(raw);
}

export const queryId = z.string().regex(ID, 'Giá trị lọc không hợp lệ.').transform(Number);
export const queryPage = z.string().regex(/^[1-9]\d{0,5}$/, 'Số trang không hợp lệ.').transform(Number).default(1);

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;

  const fields: FieldErrors = {};
  for (const issue of result.error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) fields[key] ??= 'Không được gửi hoặc sửa trường này.';
    } else {
      fields[issue.path.join('.') || '_'] ??= issue.message;
    }
  }
  throw validationError(fields);
}
