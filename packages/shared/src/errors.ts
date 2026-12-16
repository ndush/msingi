/** Stable error codes. Clients translate them with the i18n dictionaries; never show raw codes. */
export const ERROR_CODES = [
  'validation_failed',
  'unauthenticated',
  'forbidden',
  'not_found',
  'conflict',
  'rate_limited',
  'invalid_credentials',
  'account_locked',
  'mfa_required',
  'mfa_invalid',
  'otp_invalid',
  'pin_not_set',
  'author_cannot_approve',
  'above_limit',
  'not_assigned',
  'record_locked',
  'duplicate_worker',
  'server_unreachable',
  'internal_error',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** The one error shape every API response uses. */
export interface ApiError {
  code: ErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
  requestId?: string;
}
