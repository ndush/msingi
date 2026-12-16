import { Link } from 'react-router-dom';

type Item = { kind: string; label: string; count: number; link: string };

// One colour per kind of waiting work; anything new falls back to charcoal.
const COLOUR: Record<string, string> = {
  logs: 'var(--color-orange-500)',
  incidents: 'var(--color-status-delayed)',
  issues: 'var(--color-status-at-risk)',
};
const colour = (kind: string) => COLOUR[kind] ?? 'var(--color-charcoal-500)';

/** What is waiting for me, as a ring split by kind, the total in the middle and each kind a link beside it. */
export function AttentionDonut({ items }: { items: Item[] }) {
  const total = items.reduce((t, a) => t + a.count, 0);
  const r = 52;
  const c = 2 * Math.PI * r;
  const gap = items.length > 1 ? 4 : 0; // a hairline between segments so equal counts still read as separate
  let offset = 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
      <svg viewBox="0 0 140 140" className="size-36 shrink-0 -rotate-90" role="img" aria-label={`${total} items need your attention`}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="currentColor" strokeWidth="16" className="text-surface-sunken" />
        {items.map((a) => {
          const len = (a.count / total) * c;
          const seg = (
            <circle
              key={a.kind}
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={colour(a.kind)}
              strokeWidth="16"
              strokeDasharray={`${Math.max(len - gap, 1)} ${c}`}
              strokeDashoffset={-offset}
              className="donut-seg"
            />
          );
          offset += len;
          return seg;
        })}
        <g className="rotate-90" style={{ transformOrigin: '70px 70px' }}>
          <text x="70" y="70" textAnchor="middle" className="fill-fg font-heading text-[34px] font-bold">{total}</text>
          <text x="70" y="90" textAnchor="middle" className="fill-fg-muted text-[11px]">need you</text>
        </g>
      </svg>
      <ul className="grid w-full gap-2">
        {items.map((a) => (
          <li key={a.kind}>
            <Link to={a.link} className="flex items-center gap-3 rounded-md border border-line p-3 hover:bg-surface-sunken">
              <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: colour(a.kind) }} />
              <span className="flex-1">{a.label}</span>
              <span className="tabular font-heading text-xl font-bold">{a.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
