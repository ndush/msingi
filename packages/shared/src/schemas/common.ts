import { z } from 'zod';

export const uuid = z.string().uuid();

/** Kenyan mobile numbers normalised to E.164 (+2547XXXXXXXX or +2541XXXXXXXX). */
export const kenyanPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .transform((v) => (v.startsWith('0') ? `+254${v.slice(1)}` : v.startsWith('254') ? `+${v}` : v))
  .pipe(z.string().regex(/^\+254[17]\d{8}$/, 'Enter a Kenyan mobile number, e.g. 0712 345 678'));

/** Money is always whole shillings. */
export const kes = z.number().int().nonnegative();

export const pin = z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits');
