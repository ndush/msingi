import type { CSSProperties } from 'react';
import { num, useSeen } from '../../../lib/ui';

/**
 * Programme dial: how far the portfolio sits behind its plan, in percentage points (planned − actual, averaged).
 * Zones are the thresholds the project flags use: under 5 points on plan, 5 to 15 at risk, over 15 delayed (redline).
 * The inner ring is the portfolio's average actual progress, with the orange tick at where the plan says it should be.
 */
const MAX = 30;
const N = 48;
const C = 150;
const SWEEP = 240;
const polar = (r: number, v: number, max = MAX) => {
  const a = ((210 - (SWEEP * v) / max) * Math.PI) / 180;
  return [C + r * Math.cos(a), C - r * Math.sin(a)] as const;
};
const arcPath = (r: number, from: number, to: number, max = MAX) => {
  const [x1, y1] = polar(r, from, max);
  const [x2, y2] = polar(r, to, max);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${((to - from) / max) * SWEEP > 180 ? 1 : 0} 1 ${x2} ${y2}`;
};
const zone = (v: number) =>
  v > 15 ? 'var(--color-danger)' : v >= 5 ? 'var(--color-warn)' : 'var(--color-ok)';

export function ProgrammeGauge(props: { gap: number; actual: number; planned: number }) {
  // A project with no plan figure must not put NaN into the drawing.
  const fin = (n: number) => (Number.isFinite(n) ? n : 0);
  const gap = fin(props.gap),
    actual = fin(props.actual),
    planned = fin(props.planned);
  const [ref, seen] = useSeen<SVGSVGElement>();
  const v = Math.max(0, Math.min(MAX, gap));
  const tone = zone(gap);
  const word = gap > 15 ? 'Delayed' : gap >= 5 ? 'At risk' : 'On plan';
  const lit = Math.round((v / MAX) * N);
  const innerLen = (Math.PI * 2 * 84 * SWEEP) / 360;
  return (
    <div className="relative mx-auto w-full max-w-[320px]">
      {/* A soft light behind the dial in the colour of the reading. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-6 top-6 aspect-square rounded-full opacity-25 blur-2xl"
        style={{ background: `radial-gradient(circle, ${tone}, transparent 65%)` }}
      />
      <svg
        ref={ref}
        viewBox="0 -14 300 264"
        className="relative w-full"
        role="img"
        aria-label={`Portfolio ${num(Math.abs(gap))} points ${gap >= 0 ? 'behind' : 'ahead of'} plan on average: ${word}. Average actual ${num(actual)}%, planned ${num(planned)}%.`}
      >
        {/* Redline: the delayed zone, outside the scale. */}
        <path
          d={arcPath(134, 15, MAX)}
          fill="none"
          stroke="var(--color-danger)"
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.9"
        />
        <path d={arcPath(134, 0, 15)} fill="none" stroke="var(--color-line-strong)" strokeWidth="1" />
        {/* Segments light up in order, each in its zone's colour. */}
        {Array.from({ length: N }, (_, i) => {
          const at = ((i + 0.5) / N) * MAX;
          const [x1, y1] = polar(103, at);
          const [x2, y2] = polar(124, at);
          const on = i < lit;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth="4.2"
              strokeLinecap="round"
              stroke={on ? zone(at) : 'var(--color-grid)'}
              className="dial-seg"
              style={
                {
                  opacity: on && !seen ? 0.15 : 1,
                  transitionDelay: `${i * 22}ms`,
                  filter: on && i === lit - 1 ? `drop-shadow(0 0 6px ${zone(at)})` : undefined,
                } as CSSProperties
              }
            />
          );
        })}
        {/* Scale. */}
        {[0, 5, 10, 15, 20, 25, 30].map((t) => {
          const [x, y] = polar(150, t);
          return (
            <text
              key={t}
              x={x}
              y={y + 3}
              textAnchor="middle"
              className={`font-mono text-[9px] ${t === 15 ? 'fill-danger-text' : 'fill-fg-faint'}`}
            >
              {t}
            </text>
          );
        })}
        {/* Inner ring: average actual progress, orange tick at planned. */}
        <path
          d={arcPath(84, 0, 100, 100)}
          fill="none"
          stroke="var(--color-grid)"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d={arcPath(84, 0, 100, 100)}
          fill="none"
          stroke="var(--color-chart-ink)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={innerLen}
          strokeDashoffset={seen ? innerLen * (1 - Math.min(100, actual) / 100) : innerLen}
          className="gauge-arc"
        />
        {(() => {
          const [x1, y1] = polar(76, Math.min(100, planned), 100);
          const [x2, y2] = polar(93, Math.min(100, planned), 100);
          return (
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="var(--color-signal)"
              strokeWidth="3"
              strokeLinecap="round"
              style={{ filter: 'drop-shadow(0 0 4px var(--color-signal))' }}
            />
          );
        })()}
        {/* Readout. */}
        <text
          x={C}
          y={C + 4}
          textAnchor="middle"
          className="font-heading text-[54px] font-bold"
          style={{ fill: tone, filter: `drop-shadow(0 0 14px ${tone})` }}
        >
          {num(Math.abs(gap))}
        </text>
        <text
          x={C}
          y={C + 24}
          textAnchor="middle"
          className="fill-fg-muted font-mono text-[8.5px] tracking-[0.16em] uppercase"
        >
          avg pts {gap >= 0 ? 'behind' : 'ahead'}
        </text>
        <g transform={`translate(${C} ${C + 50})`}>
          <rect x="-34" y="-11" width="68" height="20" rx="4" fill="none" stroke={tone} strokeOpacity="0.5" />
          <text
            y="3"
            textAnchor="middle"
            className="font-mono text-[9px] font-semibold tracking-[0.14em] uppercase"
            style={{ fill: tone }}
          >
            {word}
          </text>
        </g>
      </svg>
      <div className="-mt-3 grid grid-cols-2 divide-x divide-line rounded-md border border-line bg-surface-sunken/60 text-center">
        <div className="px-3 py-2">
          <p className="label-mono text-[10px] text-fg-muted">Actual</p>
          <p className="value-mono mt-0.5 text-base font-semibold">{num(actual)}%</p>
        </div>
        <div className="px-3 py-2">
          <p className="label-mono flex items-center justify-center gap-1.5 text-[10px] text-fg-muted">
            <span className="h-2.5 w-0.5 rounded-full bg-signal" />
            Planned
          </p>
          <p className="value-mono mt-0.5 text-base font-semibold">{num(planned)}%</p>
        </div>
      </div>
    </div>
  );
}
