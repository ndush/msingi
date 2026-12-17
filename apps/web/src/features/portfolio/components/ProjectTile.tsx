import {
  CloudRain,
  ClipboardCheck,
  ClipboardX,
  OctagonAlert,
  ShieldAlert,
  TimerOff,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ProjectCard } from '../api/portfolio';
import { day, FlagBadge, kes, num, ProgressRing, todayIso, workLight } from '../../../lib/ui';

export type Flag = 'blocked' | 'delayed' | 'at_risk' | 'not_started' | 'on_track';
/** Nothing planned or done yet is grey "Not started", not a green "On track" (blueprint 18.1). */
export const flagOf = (p: ProjectCard): Flag => {
  const gap = p.plannedPct - p.actualPct;
  return p.blocked
    ? 'blocked'
    : gap > 15
      ? 'delayed'
      : gap >= 5
        ? 'at_risk'
        : p.actualPct === 0 && p.plannedPct === 0
          ? 'not_started'
          : 'on_track';
};
export const TONE: Record<Flag, string> = {
  on_track: 'var(--color-ok)',
  at_risk: 'var(--color-warn)',
  delayed: 'var(--color-danger)',
  blocked: 'var(--color-danger)',
  not_started: 'var(--color-idle)',
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '—';
const daysTo = (iso: string) =>
  Math.round(
    (new Date(`${iso}T00:00:00`).getTime() - new Date(`${todayIso()}T00:00:00`).getTime()) / 86_400_000,
  );

/** One instrument cell: lit edge and colour only when the figure is something to act on. */
function Cell({
  icon: Icon,
  label,
  value,
  to,
  tone,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  to: string;
  tone?: 'bad' | 'warn' | 'ok';
  hint?: string;
}) {
  const colour =
    tone === 'bad'
      ? 'var(--color-danger)'
      : tone === 'warn'
        ? 'var(--color-warn)'
        : tone === 'ok'
          ? 'var(--color-ok)'
          : undefined;
  return (
    <Link
      to={to}
      title={hint}
      className="group/cell relative z-[1] flex min-w-0 flex-col gap-2 overflow-hidden rounded-md border border-line bg-surface-sunken/70 px-3 py-2.5 hover:border-line-strong hover:bg-hover"
    >
      <span className="flex items-center justify-between gap-2">
        <span
          className="font-heading text-[1.375rem] leading-none font-bold tabular"
          style={{ color: colour }}
        >
          {value}
        </span>
        <Icon
          size={14}
          aria-hidden="true"
          className="shrink-0 text-fg-faint group-hover/cell:text-fg-muted"
        />
      </span>
      <span className="truncate text-[11.5px] leading-tight text-fg-muted">
        {label}
        {hint && <span className="sr-only">. {hint}</span>}
      </span>
    </Link>
  );
}

export function ProjectTile({ p, rank }: { p: ProjectCard; rank: number }) {
  const flag = flagOf(p);
  const tone = TONE[flag];
  const gap = p.plannedPct - p.actualPct;
  const left = p.endDate ? daysTo(p.endDate) : null;
  const pace =
    p.actualPct === 0 && p.plannedPct === 0
      ? 'Work has not started'
      : gap > 0
        ? 'behind plan'
        : gap < 0
          ? 'ahead of plan'
          : 'on plan';
  const budget = p.budgetKes ?? 0;
  const spentPct = budget && p.spentKes !== null ? (p.spentKes / budget) * 100 : 0;
  const committedPct = budget && p.committedKes !== null ? (p.committedKes / budget) * 100 : 0;
  const over = spentPct + committedPct > 100;
  return (
    <article
      onPointerMove={workLight}
      className={`panel group relative min-w-0 overflow-hidden rounded-lg border border-line shadow-[var(--shadow-1)] transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-2)]`}
    >
      {/* The tile's state as a lit top edge. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, transparent, ${tone} 30%, ${tone} 70%, transparent)`,
          boxShadow: `0 0 14px ${tone}`,
        }}
      />
      {flag === 'blocked' && (
        <div aria-hidden="true" className="blocked-edge hazard-march absolute inset-y-0 left-0 w-1" />
      )}

      <header className="flex items-start gap-3.5 px-5 pt-5">
        {/* Site placard: the project's initials on charcoal, its state in the corner. */}
        <span
          aria-hidden="true"
          className="relative grid size-12 shrink-0 place-items-center rounded-md border border-rail-line bg-[linear-gradient(145deg,var(--color-charcoal-700),var(--color-charcoal-950))] font-heading text-lg font-bold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]"
        >
          {initials(p.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="label-mono text-[10px] text-fg-muted">
            <span className="text-fg-faint">#{rank}</span>
            {p.endDate && <> · Due {day(p.endDate)}</>}
          </p>
          <h3 className="mt-1 truncate font-heading text-xl leading-tight font-semibold">
            <Link
              to={`/projects/${p.id}`}
              className="outline-none after:absolute after:inset-0 after:content-[''] group-hover:text-accent-text focus-visible:underline"
            >
              {p.name}
            </Link>
          </h3>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <FlagBadge flag={flag} />
          {left !== null && (
            <span
              className={`value-mono text-[11px] ${left < 0 ? 'font-semibold text-danger-text' : left <= 30 ? 'text-warn-text' : 'text-fg-muted'}`}
            >
              {left < 0 ? `${-left} days overdue` : left === 0 ? 'Due today' : `${left} days left`}
            </span>
          )}
        </div>
      </header>

      <div className="flex items-center gap-5 px-5 pt-4">
        <ProgressRing actual={p.actualPct} planned={p.plannedPct} tone={tone} />
        <div className="min-w-0 flex-1">
          {p.actualPct === 0 && p.plannedPct === 0 ? (
            <p className="font-heading text-lg font-semibold text-fg-muted">{pace}</p>
          ) : (
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span
                className="font-heading text-[2rem] leading-none font-bold tabular"
                style={{ color: gap >= 5 ? tone : undefined }}
              >
                {gap > 0 ? '−' : gap < 0 ? '+' : '±'}
                {num(Math.abs(gap))}
              </span>
              <span className="value-mono text-xs text-fg-faint">pts {pace}</span>
            </p>
          )}
          <p className="mt-1.5 text-xs text-fg-muted">
            Plan says <span className="value-mono font-semibold text-fg">{num(p.plannedPct)}%</span> by today
          </p>
        </div>
      </div>

      {/* Sized by the tile, not the screen: two tiles side by side are narrow even on a wide screen. */}
      <div className="@container px-5 pt-5">
        <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-6">
          <Cell
            icon={TimerOff}
            label="Delayed activities"
            value={p.delayed}
            to={`/planning?project=${p.id}`}
            tone={p.delayed ? 'bad' : undefined}
          />
          <Cell
            icon={TriangleAlert}
            label="At risk"
            value={p.atRisk}
            to={`/planning?project=${p.id}`}
            tone={p.atRisk ? 'warn' : undefined}
          />
          <Cell
            icon={ShieldAlert}
            label="Open incidents"
            value={p.openIncidents}
            to="/safety"
            tone={p.openIncidents ? 'bad' : undefined}
          />
          <Cell
            icon={OctagonAlert}
            label="High issues"
            value={p.criticalIssues ?? '—'}
            to="/issues"
            tone={p.criticalIssues ? 'bad' : undefined}
            hint={p.criticalIssues === null ? 'Your role cannot see issues' : undefined}
          />
          <Cell
            icon={CloudRain}
            label="Lost days (30d)"
            value={p.lostDays30d}
            to="/weather"
            tone={p.lostDays30d ? 'warn' : undefined}
          />
          {p.missingLogsToday ? (
            <Cell
              icon={ClipboardX}
              label="Sites without a log today"
              value={p.missingLogsToday}
              to="/logs"
              tone="warn"
            />
          ) : (
            <Cell icon={ClipboardCheck} label="All logs in today" value="✓" to="/logs" tone="ok" />
          )}
        </div>
      </div>

      {p.budgetKes !== null ? (
        <footer className="mt-5 border-t border-line bg-surface-sunken/40 px-5 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="label-mono text-[10px] text-fg-muted">Budget burn</span>
            {p.spentKes === null ? (
              <span className="text-[13px] text-fg-muted">
                Budget <b className="value-mono font-semibold text-fg">{kes(p.budgetKes)}</b>
              </span>
            ) : (
              <span className="text-[13px] text-fg-muted">
                <b className="value-mono font-semibold text-fg">{kes(p.spentKes)}</b> of{' '}
                <span className="value-mono">{kes(p.budgetKes)}</span>
                <span className={`value-mono ml-2 font-semibold ${over ? 'text-danger-text' : 'text-fg'}`}>
                  {num(spentPct, 0)}%
                </span>
              </span>
            )}
          </div>
          {p.spentKes !== null && (
            <>
              <div
                aria-hidden="true"
                className="relative mt-2.5 flex h-2 overflow-hidden rounded-full bg-grid"
              >
                <div
                  className="h-full origin-left animate-grow-x"
                  style={{
                    width: `${Math.min(100, spentPct)}%`,
                    background: over ? 'var(--color-danger)' : 'var(--color-chart-ink)',
                  }}
                />
                <div
                  className="hatch-committed h-full"
                  style={{ width: `${Math.min(100 - Math.min(100, spentPct), committedPct)}%` }}
                />
                {[25, 50, 75].map((m) => (
                  <span key={m} className="absolute inset-y-0 w-px bg-surface/70" style={{ left: `${m}%` }} />
                ))}
              </div>
              <p className="value-mono mt-1.5 text-[11px] text-fg-faint">
                + {kes(p.committedKes)} committed, not yet paid
              </p>
            </>
          )}
        </footer>
      ) : (
        <div className="h-5" />
      )}
    </article>
  );
}
