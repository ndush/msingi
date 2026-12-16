/** Stores maths (blueprint 8.3). Balance is always the sum of signed movement rows. */
export const MOVEMENT_TYPES = ['in', 'issue', 'return', 'transfer_in', 'transfer_out', 'write_off', 'count_adjust'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

const SIGN: Record<MovementType, 1 | -1 | 0> = { in: 1, return: 1, transfer_in: 1, issue: -1, transfer_out: -1, write_off: -1, count_adjust: 0 };

/** Quantity as stored: positive for stock in, negative for stock out. count_adjust keeps its own sign. */
export function signedQty(type: MovementType, qty: number): number {
  const s = SIGN[type];
  if (s === 0) return qty;
  if (qty <= 0) throw new Error('Quantity must be positive');
  return s * qty;
}

export const balance = (movements: readonly { qty: number }[]): number =>
  Math.round(movements.reduce((s, m) => s + m.qty, 0) * 1000) / 1000;

/** Days until stock runs out at current average daily usage; null when nothing is being used. */
export function daysOfStockLeft(bal: number, avgDailyUsage: number): number | null {
  if (avgDailyUsage <= 0) return null;
  return Math.max(0, Math.floor(bal / avgDailyUsage));
}

export const isLowStock = (bal: number, reorderLevel: number | null): boolean => reorderLevel !== null && bal < reorderLevel;
