/**
 * Input schemas for every phase. Used by the API (authoritative) and by web/mobile forms.
 * All objects are strict: unknown fields are rejected.
 */
import { z } from 'zod';
import { MOVEMENT_TYPES } from '../calc/stock.js';
import { kenyanPhone, kes, uuid } from './common.js';

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const text = (max = 500) => z.string().trim().min(1).max(max);
const qty = z.number().nonnegative().max(1_000_000);
const posQty = z.number().positive().max(1_000_000);

// ---------------------------------------------------------------- Phase 1: structure ----------
export const programmeSchema = z.object({ name: text(120) }).strict();
export const projectSchema = z
  .object({
    name: text(120),
    programmeId: uuid.nullish(),
    location: z.string().max(120).nullish(),
    startDate: isoDate.nullish(),
    endDate: isoDate.nullish(),
    budgetKes: kes.default(0),
    status: z.enum(['planning', 'active', 'on_hold', 'completed', 'closed']).default('planning'),
    lostDayThresholdHours: z.number().min(0).max(24).default(4),
  })
  .strict();
export const siteSchema = z
  .object({ projectId: uuid, name: text(120), lat: z.number().min(-90).max(90).nullish(), lng: z.number().min(-180).max(180).nullish(), timezone: z.string().default('Africa/Nairobi') })
  .strict();
export const blockSchema = z.object({ siteId: uuid, name: text(60) }).strict();
export const unitSchema = z.object({ blockId: uuid, name: text(60), unitTypeId: uuid.nullish() }).strict();
export const phaseSchema = z.object({ projectId: uuid, name: text(80), sortOrder: z.number().int().min(0) }).strict();

export const templateActivitySchema = z
  .object({
    code: z.string().regex(/^[A-Z0-9_-]{1,12}$/),
    name: text(120),
    phase: text(80),
    trade: z.string().max(40),
    qty: qty,
    unit: z.string().max(12),
    weight: z.number().positive(),
    durationDays: z.number().int().min(1).max(365),
    weatherSensitive: z.boolean().default(false),
    materials: z.array(z.object({ code: z.string().max(20), perUnit: z.number().nonnegative() }).strict()).default([]),
  })
  .strict();
export const unitTypeSchema = z.object({ name: text(60), template: z.object({ activities: z.array(templateActivitySchema).max(200) }).strict() }).strict();
export const applyTemplateSchema = z
  .object({ unitTypeId: uuid, unitNames: z.array(text(20)).min(1).max(200), startDate: isoDate, staggerDays: z.number().int().min(0).max(60).default(0) })
  .strict();

// ---------------------------------------------------------------- Phase 1: workers ------------
export const TRADES = ['mason', 'carpenter', 'steel_fixer', 'plumber', 'electrician', 'painter', 'helper', 'welder', 'operator', 'other'] as const;
export const workerCreateSchema = z
  .object({
    id: uuid.optional(),
    name: text(120),
    nationalId: z.string().trim().regex(/^[A-Z0-9]{5,12}$/i, 'Enter the ID number as printed'),
    phone: kenyanPhone.optional(),
    mpesaPhone: kenyanPhone.optional(),
    trade: z.enum(TRADES),
    grade: z.enum(['A', 'B', 'C']).optional(),
    workerType: z.enum(['permanent', 'casual', 'subcontractor']),
    employer: z.string().max(120).optional(),
    consent: z.literal(true, { errorMap: () => ({ message: 'The worker must agree to SMS and data use' }) }),
    inductSiteId: uuid.optional(),
  })
  .strict();
export const workerPatchSchema = z
  .object({ name: text(120).optional(), trade: z.enum(TRADES).optional(), grade: z.enum(['A', 'B', 'C']).optional(), status: z.enum(['active', 'on_leave', 'blocked', 'left']).optional(), statusReason: z.string().max(300).optional() })
  .strict()
  .refine((w) => w.status !== 'blocked' || w.statusReason, { message: 'Give a reason for blocking', path: ['statusReason'] });
export const workerRateSchema = z.object({ dailyRateKes: kes, overtimeHourlyKes: kes.default(0), effectiveFrom: isoDate }).strict();
export const inductionSchema = z.object({ siteId: uuid, inductedOn: isoDate, expiresAt: isoDate.optional() }).strict();
export const certificateSchema = z.object({ certType: text(60), issuedOn: isoDate, expiresAt: isoDate.optional(), fileKey: z.string().max(300).optional() }).strict();

// ---------------------------------------------------------------- Phase 1: daily log ----------
export const CONDITIONS = ['sunny', 'cloudy', 'light_rain', 'heavy_rain', 'windy', 'hail'] as const;
export const weatherSchema = z
  .object({
    morning: z.enum(CONDITIONS),
    midday: z.enum(CONDITIONS),
    afternoon: z.enum(CONDITIONS),
    rainHours: z.number().min(0).max(24).default(0),
    tempC: z.number().min(-10).max(50).optional(),
    workStopped: z.enum(['none', 'partial', 'full']).default('none'),
    hoursLost: z.number().min(0).max(24).default(0),
    stoppageReason: z.string().max(300).optional(),
    stoppagePhotoId: uuid.optional(),
  })
  .strict();

export const attendanceEntrySchema = z
  .object({
    id: uuid,
    workerId: uuid,
    status: z.enum(['present', 'half_day', 'absent']),
    hours: z.number().min(0).max(24),
    overtimeHours: z.number().min(0).max(12).default(0),
    overtimeNote: z.string().max(300).optional(),
    activityId: uuid.optional(),
    crew: z.string().max(60).optional(),
  })
  .strict()
  .refine((a) => a.overtimeHours === 0 || a.overtimeNote, { message: "Overtime needs the engineer's approval note", path: ['overtimeNote'] });
export const activityEntrySchema = z
  .object({ id: uuid, activityId: uuid, qtyDone: qty.optional(), pctStep: z.union([z.literal(0), z.literal(25), z.literal(50), z.literal(75), z.literal(100)]).optional(), notes: z.string().max(500).optional() })
  .strict()
  .refine((a) => a.qtyDone !== undefined || a.pctStep !== undefined, { message: 'Enter a quantity or pick a step' });
export const materialEntrySchema = z.object({ id: uuid, materialId: uuid, storeId: uuid, qtyUsed: posQty, activityId: uuid.optional() }).strict();
export const equipmentEntrySchema = z.object({ id: uuid, equipmentId: uuid, hoursUsed: z.number().min(0).max(24), idleHours: z.number().min(0).max(24).default(0) }).strict();

export const logSchema = z
  .object({
    id: uuid,
    siteId: uuid,
    logDate: isoDate,
    weather: weatherSchema,
    noWorkReason: z.string().max(300).optional(),
    incidentReported: z.boolean().default(false),
    visitors: z.string().max(1000).optional(),
    notes: z.string().max(4000).optional(),
    attendance: z.array(attendanceEntrySchema).max(500).default([]),
    activities: z.array(activityEntrySchema).max(200).default([]),
    materials: z.array(materialEntrySchema).max(200).default([]),
    equipment: z.array(equipmentEntrySchema).max(100).default([]),
  })
  .strict();
export const returnLogSchema = z.object({ comment: text(1000) }).strict();
export const amendLogSchema = z.object({ id: uuid, reason: text(500) }).strict();

// ---------------------------------------------------------------- Phase 1: photos + sync ------
export const photoMetaSchema = z
  .object({
    id: uuid,
    siteId: uuid,
    blockId: uuid.optional(),
    unitId: uuid.optional(),
    activityId: uuid.optional(),
    logId: uuid.optional(),
    /** Incident, issue, snag or delivery the photo belongs to. */
    refId: uuid.optional(),
    purpose: z.enum(['progress', 'weather_stoppage', 'issue', 'incident', 'delivery', 'snag', 'other']).default('progress'),
    takenAt: z.string().datetime(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    gpsAccuracyM: z.number().min(0).optional(),
    mime: z.enum(['image/jpeg', 'image/webp']),
    bytes: z.number().int().min(1).max(10 * 1024 * 1024),
  })
  .strict();

export const SYNC_ENTITIES = ['daily_log', 'photo', 'incident', 'issue'] as const;
export const syncPushSchema = z
  .object({
    records: z.array(z.object({ entity: z.enum(SYNC_ENTITIES), baseVersion: z.number().int().nullable(), data: z.unknown() }).strict()).max(200),
  })
  .strict();
export type SyncPushInput = z.infer<typeof syncPushSchema>;
export interface SyncResult {
  entity: string;
  id: string | null;
  status: 'accepted' | 'rejected' | 'conflict';
  rowVersion?: number;
  code?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  server?: unknown;
}

// ---------------------------------------------------------------- Phase 2: materials + stores -
export const MATERIAL_CATEGORIES = ['cement', 'steel', 'sand', 'ballast', 'blocks', 'timber', 'roofing', 'plumbing', 'electrical', 'paint', 'other'] as const;
export const materialSchema = z
  .object({ code: z.string().regex(/^[A-Z0-9_-]{1,20}$/), name: text(120), category: z.enum(MATERIAL_CATEGORIES), unit: text(12), packSize: z.number().positive().optional(), reorderLevel: qty.optional(), wastePct: z.number().min(0).max(100).default(5) })
  .strict();
export const supplierSchema = z
  .object({ name: text(120), contactName: z.string().max(120).optional(), phone: kenyanPhone.optional(), kraPin: z.string().regex(/^[A-Z]\d{9}[A-Z]$/, 'KRA PIN looks like A123456789B').optional(), leadTimeDays: z.number().int().min(0).max(365).optional(), rating: z.number().int().min(1).max(5).optional() })
  .strict();
export const priceListSchema = z.object({ supplierId: uuid, materialId: uuid, priceKes: kes, validFrom: isoDate, validTo: isoDate.optional() }).strict();
export const storeSchema = z.object({ siteId: uuid, name: text(60), storekeeperId: uuid.optional() }).strict();

export const stockMoveSchema = z
  .object({ id: uuid.optional(), materialId: uuid, qty: posQty, activityId: uuid.optional(), receivedBy: z.string().max(120).optional(), receiverPin: z.string().regex(/^\d{4,6}$/).optional(), note: z.string().max(300).optional() })
  .strict();
export const transferSchema = stockMoveSchema.extend({ toStoreId: uuid }).strict();
export const writeOffSchema = stockMoveSchema.extend({ reason: text(300) }).strict();
export const stockCountSchema = z
  .object({ countedOn: isoDate, lines: z.array(z.object({ materialId: uuid, countedQty: qty, explanation: z.string().max(300).optional() }).strict()).min(1).max(500) })
  .strict();
export { MOVEMENT_TYPES };

export const requisitionSchema = z
  .object({ siteId: uuid, activityId: uuid.optional(), blockId: uuid.optional(), neededBy: isoDate.optional(), lines: z.array(z.object({ materialId: uuid, qty: posQty }).strict()).min(1).max(100) })
  .strict();
export const purchaseOrderSchema = z
  .object({ requisitionId: uuid.optional(), supplierId: uuid, siteId: uuid, lines: z.array(z.object({ materialId: uuid, qty: posQty, unitPriceKes: kes }).strict()).min(1).max(100) })
  .strict();
export const deliverySchema = z
  .object({
    id: uuid.optional(),
    poId: uuid,
    storeId: uuid,
    deliveryNoteNo: text(60),
    vehicleNo: z.string().max(20).optional(),
    deliveredBy: z.string().max(120).optional(),
    photoId: uuid.optional(),
    invoiceNo: z.string().max(60).optional(),
    invoiceAmountKes: kes.optional(),
    lines: z.array(z.object({ poLineId: uuid, qtyOnNote: qty, qtyReceived: qty, condition: z.enum(['good', 'damaged', 'short']).default('good'), note: z.string().max(300).optional() }).strict()).min(1),
  })
  .strict();

// ---------------------------------------------------------------- Phase 2: wages --------------
export const wagePeriodSchema = z.object({ siteId: uuid, periodStart: isoDate, periodEnd: isoDate }).strict().refine((p) => p.periodEnd >= p.periodStart, { message: 'End must be after start', path: ['periodEnd'] });
export const deductionSchema = z.object({ workerId: uuid, amountKes: kes, reason: text(200), kind: z.enum(['advance', 'tool_loss', 'statutory', 'other']) }).strict();
export const cashPaymentSchema = z.object({ lineIds: z.array(uuid).min(1), photoId: uuid }).strict();

// ---------------------------------------------------------------- Phase 3: planning -----------
export const activitySchema = z
  .object({
    projectId: uuid,
    phaseId: uuid,
    blockId: uuid.optional(),
    unitId: uuid.optional(),
    code: z.string().max(40),
    name: text(160),
    trade: z.string().max(40).optional(),
    plannedStart: isoDate,
    plannedEnd: isoDate,
    plannedQty: qty.optional(),
    qtyUnit: z.string().max(12).optional(),
    weight: z.number().positive().default(1),
    dependsOn: uuid.optional(),
    subcontractorId: uuid.optional(),
    weatherSensitive: z.boolean().default(false),
    materials: z.array(z.object({ materialId: uuid, perUnit: z.number().nonnegative() }).strict()).default([]),
  })
  .strict()
  .refine((a) => a.plannedEnd >= a.plannedStart, { message: 'End must be on or after start', path: ['plannedEnd'] });
export const activityPatchSchema = z
  .object({ plannedStart: isoDate.optional(), plannedEnd: isoDate.optional(), status: z.enum(['not_started', 'in_progress', 'blocked', 'done']).optional(), subcontractorId: uuid.nullish(), weight: z.number().positive().optional() })
  .strict();
export const milestoneSchema = z.object({ projectId: uuid, name: text(160), due: isoDate, activityIds: z.array(uuid).min(1) }).strict();

// ---------------------------------------------------------------- Phase 4: safety, issues, quality
export const INCIDENT_TYPES = ['injury', 'near_miss', 'dangerous_occurrence', 'damage', 'theft', 'spill', 'community', 'vehicle'] as const;
export const SEVERITIES = ['first_aid', 'medical', 'lost_time', 'serious', 'fatal'] as const;
export const incidentSchema = z
  .object({
    id: uuid,
    siteId: uuid,
    logId: uuid.optional(),
    type: z.enum(INCIDENT_TYPES),
    occurredAt: z.string().datetime(),
    blockId: uuid.optional(),
    unitId: uuid.optional(),
    description: text(4000),
    immediateAction: z.string().max(2000).optional(),
    severity: z.enum(SEVERITIES).optional(),
    workerIds: z.array(uuid).max(50).default([]),
    photoIds: z.array(uuid).max(20).default([]),
  })
  .strict();
export const triageSchema = z.object({ severity: z.enum(SEVERITIES), investigate: z.boolean() }).strict();
export const investigateSchema = z.object({ whatHappened: text(4000), why: text(4000), rootCause: text(2000), contributingFactors: z.string().max(2000).optional(), witnessStatements: z.string().max(8000).optional(), statutoryNoticeOn: isoDate.optional() }).strict();
export const incidentActionSchema = z.object({ description: text(500), ownerId: uuid, due: isoDate, preventive: z.boolean().default(false) }).strict();

export const ISSUE_CATEGORIES = ['materials', 'labour', 'design', 'weather', 'finance', 'permits', 'community', 'equipment', 'safety', 'other'] as const;
export const issueSchema = z
  .object({
    id: uuid,
    siteId: uuid,
    logId: uuid.optional(),
    title: text(160),
    description: z.string().max(4000).optional(),
    category: z.enum(ISSUE_CATEGORIES),
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    ownerId: uuid.optional(),
    due: isoDate.optional(),
    blockingActivityIds: z.array(uuid).max(50).default([]),
    impactDays: z.number().min(0).optional(),
    impactCostKes: kes.optional(),
    photoIds: z.array(uuid).max(20).default([]),
  })
  .strict();
export const issueUpdateSchema = z.object({ comment: text(2000), status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(), actualDays: z.number().min(0).optional(), actualCostKes: kes.optional() }).strict();
export const riskSchema = z
  .object({ projectId: uuid, title: text(160), category: z.enum(ISSUE_CATEGORIES), probability: z.number().int().min(1).max(5), impact: z.number().int().min(1).max(5), mitigation: z.string().max(2000).optional(), ownerId: uuid.optional(), reviewDate: isoDate.optional() })
  .strict();
export const convertRiskSchema = z.object({ issueId: uuid, siteId: uuid, due: isoDate.optional() }).strict();

export const inspectionSchema = z
  .object({
    id: uuid,
    siteId: uuid,
    unitId: uuid.optional(),
    activityId: uuid.optional(),
    checklist: z.enum(['foundation', 'reinforcement', 'walls', 'roof', 'plumbing_pressure', 'electrical', 'finishes', 'scaffolding', 'excavation', 'housekeeping', 'ppe']),
    items: z.array(z.object({ item: text(200), result: z.enum(['pass', 'fail', 'na']), photoId: uuid.optional(), note: z.string().max(500).optional() }).strict()).min(1).max(100),
  })
  .strict();
export const snagSchema = z.object({ id: uuid, unitId: uuid, location: text(120), description: text(1000), trade: z.enum(TRADES), due: isoDate, photoId: uuid.optional() }).strict();
export const snagPatchSchema = z.object({ status: z.enum(['open', 'fixed', 'closed', 'reopened']), note: z.string().max(500).optional(), photoId: uuid.optional() }).strict();
export const handoverSchema = z
  .object({ signedByName: text(120), signedByRole: text(80), keysHandedOver: z.number().int().min(0).max(50), meterReadings: z.record(z.string().max(40), z.number()).default({}), asBuiltNotes: z.string().max(4000).optional() })
  .strict();
export const toolboxTalkSchema = z.object({ id: uuid, siteId: uuid, heldOn: isoDate, topic: text(200), attendeeWorkerIds: z.array(uuid).max(500), photoId: uuid.optional() }).strict();
export const subcontractorSchema = z.object({ name: text(120), scope: z.string().max(1000).optional(), contractValueKes: kes.optional(), retentionPct: z.number().min(0).max(20).default(10), insuranceExpires: isoDate.optional() }).strict();
export const equipmentSchema = z.object({ name: text(120), siteId: uuid.optional(), ownership: z.enum(['owned', 'hired']), dailyRateKes: kes.optional(), nextServiceOn: isoDate.optional() }).strict();
export const documentSchema = z
  .object({ projectId: uuid, folder: z.enum(['drawings', 'permits', 'contracts', 'boq', 'certificates', 'delivery_notes', 'minutes', 'other']), name: text(200), fileKey: text(300), expiresAt: isoDate.optional(), offlinePin: z.boolean().default(false) })
  .strict();

// ---------------------------------------------------------------- Phase 5: costs, reports, notifications
export const budgetLineSchema = z.object({ projectId: uuid, phaseId: uuid.optional(), blockId: uuid.optional(), category: z.enum(['labour', 'materials', 'equipment', 'subcontractors', 'overheads']), amountKes: kes }).strict();
export const REPORT_TYPES = ['daily_site', 'weekly_progress', 'wage_register', 'lost_days', 'materials', 'incidents', 'issues', 'snags', 'cost', 'audit_trail', 'labour'] as const;
export const reportRequestSchema = z
  .object({ type: z.enum(REPORT_TYPES), format: z.enum(['csv', 'html']), projectId: uuid.optional(), siteId: uuid.optional(), from: isoDate, to: isoDate })
  .strict();
export const notificationSettingsSchema = z.object({ muted: z.array(z.string().max(60)).max(50), whatsappDailySummary: z.boolean() }).strict();
