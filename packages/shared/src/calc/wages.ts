/** Wage maths (blueprint 7.3). Money is whole shillings; rounding happens once per line. */
export interface AttendanceDay {
  workerId: string;
  date: string;
  status: 'present' | 'half_day' | 'absent';
  overtimeHours: number;
}
export interface Rate {
  workerId: string;
  effectiveFrom: string;
  dailyRateKes: number;
  overtimeHourlyKes: number;
}
export interface WageLine {
  workerId: string;
  days: number;
  overtimeHours: number;
  grossKes: number;
  deductionsKes: number;
  netKes: number;
}

const DAY_VALUE = { present: 1, half_day: 0.5, absent: 0 } as const;

/** The rate in force on a date: latest effective_from on or before it. */
export function rateOn(rates: readonly Rate[], workerId: string, date: string): Rate | null {
  let best: Rate | null = null;
  for (const r of rates) if (r.workerId === workerId && r.effectiveFrom <= date && (!best || r.effectiveFrom > best.effectiveFrom)) best = r;
  return best;
}

/** One line per worker from approved attendance. Each day is priced at the rate in force that day. */
export function generateWageLines(days: readonly AttendanceDay[], rates: readonly Rate[], deductions: ReadonlyMap<string, number> = new Map()): { lines: WageLine[]; missingRates: string[] } {
  const acc = new Map<string, { days: number; ot: number; gross: number }>();
  const missing = new Set<string>();
  for (const d of days) {
    const r = rateOn(rates, d.workerId, d.date);
    if (!r) {
      if (d.status !== 'absent') missing.add(d.workerId);
      continue;
    }
    const a = acc.get(d.workerId) ?? { days: 0, ot: 0, gross: 0 };
    a.days += DAY_VALUE[d.status];
    a.ot += d.overtimeHours;
    a.gross += DAY_VALUE[d.status] * r.dailyRateKes + d.overtimeHours * r.overtimeHourlyKes;
    acc.set(d.workerId, a);
  }
  const lines = [...acc.entries()]
    .filter(([, a]) => a.days > 0 || a.ot > 0)
    .map(([workerId, a]) => {
      const grossKes = Math.round(a.gross);
      const deductionsKes = Math.min(deductions.get(workerId) ?? 0, grossKes); // never pay a negative amount
      return { workerId, days: a.days, overtimeHours: a.ot, grossKes, deductionsKes, netKes: grossKes - deductionsKes };
    })
    .sort((x, y) => x.workerId.localeCompare(y.workerId));
  return { lines, missingRates: [...missing].sort() };
}

export const sheetTotal = (lines: readonly { netKes: number }[]): number => lines.reduce((s, l) => s + l.netKes, 0);

/** Who must approve: PM up to the limit, owner above it. */
export const approvalRoute = (totalKes: number, pmLimitKes: number): 'project_manager' | 'owner' => (totalKes <= pmLimitKes ? 'project_manager' : 'owner');

/** Lines whose net changed by more than `pct` percent vs the previous period, for the accountant's check. */
export function differencesFromPrevious(current: readonly WageLine[], previous: readonly WageLine[], pct = 20): { workerId: string; previousKes: number; currentKes: number }[] {
  const prev = new Map(previous.map((l) => [l.workerId, l.netKes]));
  return current
    .filter((l) => {
      const p = prev.get(l.workerId);
      return p === undefined || (p === 0 ? l.netKes > 0 : Math.abs(l.netKes - p) / p > pct / 100);
    })
    .map((l) => ({ workerId: l.workerId, previousKes: prev.get(l.workerId) ?? 0, currentKes: l.netKes }));
}

/** Worker SMS under 160 characters, English or Swahili. */
export function wageSms(locale: 'en' | 'sw', days: number, netKes: number, payDay: string): string {
  const kes = netKes.toLocaleString('en-KE');
  return locale === 'sw'
    ? `MSINGI: Siku ${days} za kazi wiki hii. KES ${kes} zitalipwa ${payDay}. Kosa? Mwambie msimamizi.`
    : `MSINGI: ${days} days worked this week. KES ${kes} due ${payDay}. Wrong? Tell your foreman.`;
}
