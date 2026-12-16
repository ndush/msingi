/** Leakage checks (blueprint 8.4). Each returns null when fine, or a plain-language warning. */
import { round2 } from './progress.js';

export interface Warning {
  code: 'usage_above_norm' | 'price_above_list' | 'delivery_mismatch' | 'large_issue_no_progress' | 'duplicate_invoice' | 'attendance_spike' | 'late_submission';
  pct?: number;
  message: string;
}

export function usageVariance(v: { material: string; used: number; qtyDone: number; workUnit: string; activity: string; normPerUnit: number; wastePct: number }): Warning | null {
  const allowed = v.qtyDone * v.normPerUnit * (1 + v.wastePct / 100);
  if (allowed <= 0) {
    return v.used > 0 ? { code: 'large_issue_no_progress', message: `${v.material} was used on ${v.activity} but no progress was recorded.` } : null;
  }
  const pct = round2(((v.used - allowed) / allowed) * 100);
  if (pct <= 0) return null;
  return { code: 'usage_above_norm', pct, message: `${v.material} is ${Math.round(pct)} percent above what ${v.qtyDone} ${v.workUnit} of ${v.activity} should need.` };
}

export function priceVariance(v: { material: string; price: number; listPrice: number; tolerancePct: number }): Warning | null {
  if (v.listPrice <= 0) return null;
  const pct = round2(((v.price - v.listPrice) / v.listPrice) * 100);
  return pct > v.tolerancePct ? { code: 'price_above_list', pct, message: `${v.material} costs ${Math.round(pct)} percent more than the price list.` } : null;
}

export function deliveryMismatch(v: { material: string; ordered: number; onNote: number; received: number }): Warning | null {
  if (v.received === v.ordered && v.onNote === v.received) return null;
  return {
    code: 'delivery_mismatch',
    message: `${v.material}: ordered ${v.ordered}, delivery note says ${v.onNote}, received ${v.received}.`,
  };
}
