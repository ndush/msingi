import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSeen } from '../../../lib/ui';

type Item = { kind: string; label: string; count: number; link: string };

// One colour per kind of waiting work, from the status roles; anything new falls back to idle.
const COLOUR: Record<string, string> = {
  logs: 'var(--color-info)',
  incidents: 'var(--color-danger)',
  issues: 'var(--color-warn)',
};
const colour = (kind: string) => COLOUR[kind] ?? 'var(--color-idle)';
const CELLS = 12;

/**
 * What is waiting for me: one glowing ring per queue (its share of everything waiting), the total in the middle,
 * and each queue a link with a cell meter, one lit cell per item.
 */
export function AttentionDonut({ items }: { items: Item[] }) {
  const [ref, seen] = useSeen<SVGSVGElement>();
  const total = items.reduce((t, a) => t + a.count, 0);
  const rings = items.slice(0, 4);
  return (
    <div className="grid gap-5">
      <div className="relative mx-auto">
        <div
          aria-hidden="true"
          className="absolute inset-6 rounded-full opacity-20 blur-2xl"
          style={{
            background: `conic-gradient(${rings.map((a) => colour(a.kind)).join(', ')}, ${colour(rings[0]?.kind ?? '')})`,
          }}
        />
        <svg
          ref={ref}
          viewBox="0 0 180 180"
          className="relative size-44 -rotate-90"
          role="img"
          aria-label={`${total} items need your attention`}
        >
          {rings.map((a, i) => {
            const r = 78 - i * 15;
            const c = 2 * Math.PI * r;
            const share = total ? a.count / total : 0;
            return (
              <g key={a.kind}>
                <circle cx="90" cy="90" r={r} fill="none" stroke="var(--color-grid)" strokeWidth="9" />
                <circle
                  cx="90"
                  cy="90"
                  r={r}
                  fill="none"
                  stroke={colour(a.kind)}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={seen ? c * (1 - Math.max(share, 0.02)) : c}
                  className="gauge-arc"
                  style={{
                    filter: `drop-shadow(0 0 5px ${colour(a.kind)})`,
                    transitionDelay: `${i * 120}ms`,
                  }}
                />
              </g>
            );
          })}
          <g className="rotate-90" style={{ transformOrigin: '90px 90px' }}>
            <text x="90" y="96" textAnchor="middle" className="fill-fg font-heading text-[38px] font-bold">
              {total}
            </text>
            <text
              x="90"
              y="112"
              textAnchor="middle"
              className="fill-fg-muted font-mono text-[7.5px] tracking-[0.16em] uppercase"
            >
              waiting
            </text>
          </g>
        </svg>
      </div>
      <ul className="grid gap-2">
        {items.map((a) => {
          const pct = total ? Math.round((a.count / total) * 100) : 0;
          return (
            <li key={a.kind}>
              <Link
                to={a.link}
                className="group block rounded-md border border-line bg-surface-sunken/50 px-3 py-2.5 hover:border-line-strong hover:bg-hover"
              >
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: colour(a.kind), boxShadow: `0 0 8px ${colour(a.kind)}` }}
                  />
                  <span className="flex-1 text-[13px] font-medium">{a.label}</span>
                  <span className="value-mono text-lg leading-none font-semibold">{a.count}</span>
                  <ChevronRight
                    size={15}
                    aria-hidden="true"
                    className="text-fg-faint transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                  />
                </div>
                {/* One cell per waiting item, up to twelve; the rest is counted. */}
                <div aria-hidden="true" className="mt-2 flex items-center gap-[3px] pl-5">
                  {Array.from({ length: CELLS }, (_, i) => (
                    <span
                      key={i}
                      className="h-1.5 flex-1 rounded-[1px]"
                      style={{
                        background: i < a.count ? colour(a.kind) : 'var(--color-grid)',
                        opacity: i < a.count ? 1 - i * 0.04 : 1,
                      }}
                    />
                  ))}
                  <span className="value-mono ml-1.5 w-12 text-right text-[10.5px] text-fg-faint">
                    {a.count > CELLS ? `+${a.count - CELLS}` : `${pct}%`}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
