import { z } from 'zod';
import { kenyanPhone, pin } from './common.js';

// .strict() everywhere: unknown fields are rejected, not silently dropped.
export const fieldLoginSchema = z.object({ phone: kenyanPhone, pin, deviceName: z.string().max(80).optional() }).strict();
export const otpRequestSchema = z.object({ phone: kenyanPhone }).strict();
/** First login: SMS code proves the phone, then the user sets a PIN. */
export const otpVerifySchema = z
  .object({ phone: kenyanPhone, code: z.string().regex(/^\d{6}$/), newPin: pin, deviceName: z.string().max(80).optional() })
  .strict();
export const officeLoginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(12).max(200),
    totp: z.string().regex(/^\d{6}$/).optional(),
  })
  .strict();
/**
 * The Spring API signs office staff in with one `login` (email or phone) and checks the password rules itself, so
 * the form only checks that something was typed. See docs/SPRING_API.md.
 */
export const springOfficeLoginSchema = z
  .object({ email: z.string().trim().min(3).max(254), password: z.string().min(1).max(128), totp: z.string().optional() })
  .strict();
export const refreshSchema = z.object({ refreshToken: z.string().min(20).optional() }).strict();
export const mfaConfirmSchema = z.object({ totp: z.string().regex(/^\d{6}$/) }).strict();

export type FieldLoginInput = z.infer<typeof fieldLoginSchema>;
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
export type OfficeLoginInput = z.infer<typeof officeLoginSchema>;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
