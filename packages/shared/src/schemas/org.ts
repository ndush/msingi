import { z } from 'zod';
import { ROLES } from '../roles.js';
import { kenyanPhone, kes } from './common.js';

export const orgSettingsSchema = z
  .object({
    pmWageApprovalLimitKes: kes.default(0),
    /** Purchase orders above this need the owner (blueprint 8.3). */
    poOwnerApprovalAboveKes: kes.default(500_000),
    /** Price above the supplier's list by more than this is flagged. */
    priceTolerancePct: z.number().min(0).max(100).default(5),
    logDueHourLocal: z.number().int().min(0).max(23).default(19),
    missingLogAlertHourLocal: z.number().int().min(0).max(23).default(9),
    lostDayThresholdHours: z.number().min(0).max(24).default(4),
    wageCycle: z.enum(['weekly', 'fortnightly']).default('weekly'),
    dataRetentionYears: z.number().int().min(1).max(30).default(7),
  })
  .strict();

export const orgPatchSchema = z
  .object({ name: z.string().trim().min(2).max(120).optional(), settings: orgSettingsSchema.partial().optional() })
  .strict();

export const userCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    role: z.enum(ROLES),
    phone: kenyanPhone.optional(),
    email: z.string().trim().toLowerCase().email().optional(),
    projectIds: z.array(z.string().uuid()).default([]),
  })
  .strict()
  .refine((u) => u.phone ?? u.email, { message: 'Give a phone number or an email', path: ['phone'] });

export const userPatchSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    role: z.enum(ROLES).optional(),
    active: z.boolean().optional(),
    projectIds: z.array(z.string().uuid()).optional(),
  })
  .strict();

export type OrgSettings = z.infer<typeof orgSettingsSchema>;
export type UserCreateInput = z.infer<typeof userCreateSchema>;
export type UserPatchInput = z.infer<typeof userPatchSchema>;
