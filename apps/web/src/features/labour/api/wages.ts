import { api, del, patch, post } from '../../../lib/api';


export interface Period {
  id: string;
  siteName: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  totalKes: number;
  workers: number;
  paid: number;
}
export interface Sheet extends Period {
  lines: { id: string; workerName: string; trade: string; days: number; overtimeHours: number; grossKes: number; deductionsKes: number; netKes: number; payStatus: string; mpesaReceipt: string | null; payoutId: string | null; payoutStatus: string | null; failureReason: string | null; adjustmentOf: string | null; mpesaPhone: string | null }[];
  bigChanges: { workerId: string; previousKes: number; currentKes: number }[];
  deductions: { id: string; workerName: string; amountKes: number; reason: string }[];
}
export interface SheetActionResult {
  missingRates?: string[];
  sent?: number;
  skippedNoPhone?: string[];
  /** Spring's pay answer: payouts sent to M-Pesa, refused, and lines left to pay in cash (no M-Pesa number). */
  queued?: number;
  rejected?: number;
  cash?: number;
}

type SpringLine = { id: string; workerName?: string; daysWorked?: number; overtimeHours?: number; grossKes?: number; deductionsKes?: number; netKes?: number; paymentStatus?: string; lastPayoutError?: string | null; adjustsLineId?: string | null; payoutId?: string | null; payoutStatus?: string | null; mpesaReceipt?: string | null };
type SpringPeriod = { id: string; periodStart: string; periodEnd: string; status: string; totalNetKes?: number; lines?: SpringLine[] };

const lower = (v: string | undefined, fallback: string) => (v ? v.toLowerCase() : fallback);

/** Spring PeriodView → our sheet. Spring has no trade, phone, big-change or deduction list on it. */
export function fromSpringPeriod(p: SpringPeriod, siteName: string): Sheet {
  const lines = (p.lines ?? []).map((l) => ({
    id: l.id,
    workerName: l.workerName ?? '—',
    trade: '',
    days: l.daysWorked ?? 0,
    overtimeHours: l.overtimeHours ?? 0,
    grossKes: l.grossKes ?? 0,
    deductionsKes: l.deductionsKes ?? 0,
    netKes: l.netKes ?? 0,
    payStatus: lower(l.paymentStatus, 'pending'),
    mpesaReceipt: l.mpesaReceipt ?? null,
    payoutId: l.payoutId ?? null,
    payoutStatus: l.payoutStatus ? l.payoutStatus.toLowerCase() : null,
    failureReason: l.lastPayoutError ?? null,
    adjustmentOf: l.adjustsLineId ?? null,
    mpesaPhone: null,
  }));
  return {
    id: p.id, siteName, periodStart: p.periodStart, periodEnd: p.periodEnd, status: lower(p.status, 'open'),
    totalKes: p.totalNetKes ?? 0, workers: lines.length, paid: lines.filter((l) => l.payStatus.startsWith('paid')).length,
    lines, bigChanges: [], deductions: [],
  };
}

const siteName = async (siteId: string) => (await api<{ name: string }>(`/sites/${siteId}`)).name;

export async function fetchPeriods(siteId: string): Promise<Period[]> {
  const [rows, name] = await Promise.all([api<SpringPeriod[]>(`/sites/${siteId}/wage-periods`), siteName(siteId)]);
  return rows.map((p) => fromSpringPeriod(p, name));
}

export async function fetchSheet(id: string): Promise<Sheet> {
  const p = await api<SpringPeriod & { siteId: string }>(`/wage-periods/${id}`);
  return fromSpringPeriod(p, await siteName(p.siteId));
}

export const openPeriod = (siteId: string, periodStart: string, periodEnd: string) =>
  post(`/sites/${siteId}/wage-periods`, { periodStart, periodEnd });

/** generate / submit / approve / return / pay. Approve takes { override }: an owner approving a sheet they
 *  prepared themselves, recorded in Spring's audit trail. */
export function sheetAction(id: string, path: string, override = false): Promise<SheetActionResult> {
  // Spring asks for a key on payouts, so a resent click cannot queue the M-Pesa payments twice.
  const headers = path === 'pay' ? { 'Idempotency-Key': crypto.randomUUID() } : undefined;
  return api<SheetActionResult>(`/wage-periods/${id}/${path}`, { method: 'POST', headers, body: JSON.stringify(path === 'approve' ? { override } : {}) });
}

/** Cash: Spring marks one line at a time with a reference. */
export async function payCash(lineIds: string[], ref: string): Promise<void> {
  for (const line of lineIds) await post(`/wage-lines/${line}/pay-cash`, { reference: ref });
}

/** Correct the dates of an OPEN or GENERATED period; a generated one goes back to OPEN. */
export const updatePeriodDates = (id: string, periodStart: string, periodEnd: string) => patch(`/wage-periods/${id}`, { periodStart, periodEnd });
/** Withdraw a period before it is submitted. */
export const cancelPeriod = (id: string) => del(`/wage-periods/${id}`);

const once = () => ({ 'Idempotency-Key': crypto.randomUUID() });
/** Settle a payout M-Pesa never answered for: PAID with the receipt from the M-Pesa statement, or FAILED.
 *  ponytail: outcome values are not in Spring's spec; PAID/FAILED is a guess, asked in SPRING_REQUESTS.md. */
export const resolvePayout = (payoutId: string, b: { outcome: 'PAID' | 'FAILED'; mpesaReceipt?: string; reason?: string }) =>
  api(`/wage-payouts/${payoutId}/resolve`, { method: 'POST', headers: once(), body: JSON.stringify(b) });
export const cancelPayout = (payoutId: string) => api(`/wage-payouts/${payoutId}/cancel`, { method: 'POST', headers: once(), body: '{}' });
