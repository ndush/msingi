import { compact } from './ui';

type Money = { category: string; budgetKes: number; committedKes: number; spentKes: number }[];

/** One bar per category, scaled to its own budget: solid = spent, hatched = committed, the track = what is left. */
export function MoneyBars({ money }: { money: Money }) {
  return (
    <div aria-hidden="true">
      <ul className="space-y-4">
        {money.map((m) => {
          const base = m.budgetKes || m.spentKes + m.committedKes || 1;
          const spentPct = Math.min(100, (m.spentKes / base) * 100);
          const committedPct = Math.min(100 - spentPct, (m.committedKes / base) * 100);
          const over = m.budgetKes > 0 && m.spentKes + m.committedKes > m.budgetKes;
          return (
            <li key={m.category}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                <span className="font-medium capitalize">{m.category.replace('_', ' ')}</span>
                <span className="value-mono text-xs text-fg-muted">
                  <span className="text-fg">{compact.format(m.spentKes)}</span> /{' '}
                  {m.budgetKes ? compact.format(m.budgetKes) : '—'}
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-[2px] bg-grid">
                <div
                  className="h-full origin-left animate-grow-x bg-chart-ink"
                  style={{ width: `${spentPct}%` }}
                />
                <div className="hatch-committed h-full" style={{ width: `${committedPct}%` }} />
                {over && <div className="ml-auto h-full w-1 bg-danger" />}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="label-mono mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-fg-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[1px] bg-chart-ink" />
          Spent
        </span>
        <span className="flex items-center gap-1.5">
          <span className="hatch-committed size-2 rounded-[1px]" />
          Committed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[1px] bg-grid ring-1 ring-line-strong" />
          Budget left
        </span>
      </div>
    </div>
  );
}
