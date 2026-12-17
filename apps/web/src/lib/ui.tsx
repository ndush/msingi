/** Small office-app building blocks. Brand tokens come from @msingi/ui; nothing here hard-codes colours. */
import { StatusBadge, type StatusTone } from '@msingi/ui';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronsUpDown, RotateCw, X, type LucideIcon } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link } from 'react-router-dom';
import { ApiRequestError } from './api';

export const kes = (n: number | string | null | undefined): string =>
  n === null || n === undefined ? '—' : `KES ${Number(n).toLocaleString('en-KE')}`;
export const num = (n: number | string | null | undefined, digits = 1): string =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString('en-KE', { maximumFractionDigits: digits });
export const day = (d: string | null | undefined): string =>
  d
    ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-KE', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—';
export const todayIso = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
export const daysAgo = (n: number): string =>
  new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
/** "850K", "1.2M": for axes and tiles where the full figure is one hover away. */
export const compact = new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: 1 });

/** `eyebrow`: a short mono line above the title that says something true about the page (a count, a scope). */
export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {eyebrow && (
          <p className="label-mono mb-2.5 flex items-center gap-2 text-fg-muted">
            <span aria-hidden="true" className="h-3 w-[3px] -skew-x-[32deg] bg-signal" />
            {eyebrow}
          </p>
        )}
        <h1 className="text-[clamp(1.75rem,2.4vw,2.25rem)] leading-none tracking-[-0.01em]">{title}</h1>
        {subtitle && <div className="mt-2 max-w-3xl text-[0.9375rem] text-fg-secondary">{subtitle}</div>}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div>}
    </header>
  );
}

/** Writes the pointer position to CSS variables (never React state) for the panel's work light. Mouse only. */
export const workLight = (e: PointerEvent<HTMLElement>) => {
  if (e.pointerType !== 'mouse') return;
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--px', `${e.clientX - r.left}px`);
  el.style.setProperty('--py', `${e.clientY - r.top}px`);
};

/** True once the element has been on screen: for entrance effects that should play when seen, not on mount. */
export function useSeen<T extends Element>(): [RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setSeen(true);
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (setSeen(true), io.disconnect()), {
      threshold: 0.2,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen];
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
/** A figure that rolls in digit by digit, once, when first seen. The final text is laid out from the start. */
export function Odometer({ text }: { text: string }) {
  const [ref, seen] = useSeen<HTMLSpanElement>();
  let order = 0;
  return (
    <span ref={ref} className="odo" aria-label={text} role="img">
      {Array.from(text).map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={i} className="odo-d" aria-hidden="true">
            <span
              className="odo-col"
              style={{ '--n': seen ? Number(ch) : 0, '--i': order++ } as CSSProperties}
            >
              {DIGITS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        ) : (
          <span key={i} aria-hidden="true">
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

/** A panel: one surface, a hairline frame, a title row. `meta` is a short mono note beside the title. */
export function Card({
  title,
  children,
  actions,
  className = '',
  meta,
  tone,
}: {
  title?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
  meta?: ReactNode;
  tone?: 'alert' | 'warn';
}) {
  return (
    <section
      data-card
      onPointerMove={workLight}
      className={`panel min-w-0 rounded-lg border border-line p-4 shadow-[var(--shadow-1)] sm:p-5 ${tone === 'alert' ? 'panel-alert' : tone === 'warn' ? 'panel-warn' : ''} ${className}`}
    >
      {(title || actions || meta) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-3">
            {title && (
              <h2 className="truncate font-heading text-[1.0625rem] font-semibold tracking-[0.005em]">
                {title}
              </h2>
            )}
            {meta && <span className="label-mono shrink-0 text-fg-muted">{meta}</span>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** `hint` explains a dash or an odd value: shown on hover and read out by screen readers. */
export function Stat({
  label,
  value,
  to,
  tone,
  hint,
}: {
  label: string;
  value: ReactNode;
  to?: string;
  tone?: 'bad' | 'warn';
  hint?: string;
}) {
  const body = (
    <>
      <div
        className={`font-heading text-[clamp(1.25rem,1.6vw,1.5rem)] leading-tight font-bold tabular whitespace-nowrap ${tone === 'bad' ? 'text-danger-text' : tone === 'warn' ? 'text-warn-text' : 'text-fg'}`}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs leading-snug text-fg-muted">
        {label}
        {hint && <span className="sr-only">. {hint}</span>}
      </div>
    </>
  );
  return to ? (
    <Link to={to} title={hint} className="block rounded-md px-2.5 py-2 hover:bg-hover">
      {body}
    </Link>
  ) : (
    <div title={hint} className="px-2.5 py-2">
      {body}
    </div>
  );
}

/**
 * A headline figure: mono label, display number, faint unit, one line of context. Only for figures the page
 * actually has; a dash means "not available", never zero.
 */
export function Kpi({
  label,
  value,
  unit,
  foot,
  to,
  tone,
  hint,
  icon: Icon,
  meter,
}: {
  label: string;
  value: string | number;
  unit?: string;
  foot?: ReactNode;
  to?: string;
  tone?: 'bad' | 'warn' | 'ok';
  hint?: string;
  icon?: LucideIcon;
  meter?: { value: number; max: number };
}) {
  const toneText =
    tone === 'bad'
      ? 'text-danger-text'
      : tone === 'warn'
        ? 'text-warn-text'
        : tone === 'ok'
          ? 'text-ok-text'
          : 'text-fg';
  const iconTile =
    tone === 'bad'
      ? 'border-danger/40 bg-danger/12 text-danger-text'
      : tone === 'warn'
        ? 'border-warn/40 bg-warn/10 text-warn-text'
        : 'border-line bg-hover text-fg-muted';
  const text = String(value);
  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="label-mono line-clamp-2 min-w-0 text-[10px] tracking-[0.1em] text-fg-muted">
          {label}
        </span>
        {Icon && (
          <span
            aria-hidden="true"
            className={`grid size-7 shrink-0 place-items-center rounded-md border transition-transform duration-300 group-hover:scale-110 ${iconTile}`}
          >
            <Icon size={15} />
          </span>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span
          className={`font-heading text-[2.125rem] leading-none font-bold tracking-[-0.01em] ${toneText}`}
        >
          {text === '—' ? text : <Odometer text={text} />}
        </span>
        {unit && text !== '—' && <span className="value-mono text-xs text-fg-faint">{unit}</span>}
      </div>
      {meter && meter.max > 0 && <Meter value={meter.value} max={meter.max} tone={tone} />}
      {foot && <div className="mt-2.5 text-xs leading-snug text-fg-secondary">{foot}</div>}
      {hint && <span className="sr-only">. {hint}</span>}
      <span aria-hidden="true" className="kpi-rule" />
    </>
  );
  const cls = `panel group block min-w-0 rounded-lg border border-line px-4 py-4 2xl:px-5 shadow-[var(--shadow-1)] ${tone === 'bad' ? 'panel-alert' : tone === 'warn' ? 'panel-warn' : ''}`;
  return to ? (
    <Link to={to} title={hint} onPointerMove={workLight} className={cls}>
      {body}
    </Link>
  ) : (
    <div title={hint} onPointerMove={workLight} className={cls}>
      {body}
    </div>
  );
}

/** Twenty lit cells: how much of a whole the figure is. Lights in sequence when first seen. */
function Meter({ value, max, tone }: { value: number; max: number; tone?: 'bad' | 'warn' | 'ok' }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const lit = Math.round(Math.min(1, Math.max(0, value / max)) * 20);
  const colour =
    tone === 'bad'
      ? 'var(--color-danger)'
      : tone === 'warn'
        ? 'var(--color-warn)'
        : tone === 'ok'
          ? 'var(--color-ok)'
          : 'var(--color-signal)';
  return (
    <div ref={ref} aria-hidden="true" className="mt-3 flex gap-[3px]">
      {Array.from({ length: 20 }, (_, i) => {
        const on = i < lit;
        return (
          <span
            key={i}
            className="dial-seg h-2 flex-1 rounded-[1px]"
            style={{
              background: on ? colour : 'var(--color-grid)',
              opacity: on && !seen ? 0.15 : on ? 0.55 + (0.45 * (i + 1)) / Math.max(1, lit) : 1,
              boxShadow: on && i === lit - 1 ? `0 0 8px ${colour}` : undefined,
              transitionDelay: `${i * 30}ms`,
            }}
          />
        );
      })}
    </div>
  );
}

/** A row of Kpi panels. */
export function KpiStrip({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div data-card className={`grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 ${className}`}>
      {children}
    </div>
  );
}

const shimmer = 'animate-pulse rounded-md bg-surface-sunken motion-reduce:animate-none';
/** One block of a layout-shaped skeleton. */
export const SkeletonBlock = ({ className = '' }: { className?: string }) => (
  <div className={`${shimmer} ${className}`} />
);

/** Table-shaped loading state. */
export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      aria-label="Loading"
      role="status"
      className="overflow-hidden rounded-lg border border-line bg-surface"
    >
      <div className="h-10 border-b border-line bg-surface-sunken" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-6 border-b border-line/70 px-4 py-3.5 last:border-0">
          <div className={`${shimmer} h-3 w-24`} />
          <div className={`${shimmer} h-3 flex-1`} style={{ maxWidth: `${30 + ((i * 37) % 35)}%` }} />
          <div className={`${shimmer} ml-auto h-3 w-12`} />
        </div>
      ))}
    </div>
  );
}

/** Empty states always say what to do next. */
export function Empty({ title, next }: { title: string; next?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-12 text-center">
      <div className="site-tape mx-auto mb-5 w-16" aria-hidden="true" />
      <p className="font-heading text-lg font-semibold">{title}</p>
      {next && (
        <div className="mx-auto mt-2 max-w-md text-sm text-fg-muted [&_a]:font-semibold [&_a]:text-accent-text [&_button]:font-semibold [&_button]:text-accent-text">
          {next}
        </div>
      )}
    </div>
  );
}

/** Pass `onRetry` (usually `query.refetch`) so a failed load offers an inline Retry instead of a dead end. */
export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  const e = error instanceof ApiRequestError ? error : null;
  const fields = e?.body.fieldErrors ? Object.values(e.body.fieldErrors).flat() : [];
  return (
    <div role="alert" className="mb-4 flex gap-3 rounded-lg border border-danger/40 bg-danger/8 p-4 text-sm">
      <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-danger" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold text-fg">
            {e?.message ?? 'Could not reach the MSINGI server. Check the connection and try again.'}
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-9 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 font-semibold hover:bg-hover"
            >
              <RotateCw size={14} aria-hidden="true" /> Retry
            </button>
          )}
        </div>
        {fields.length > 0 && (
          <ul className="mt-1.5 list-disc pl-5 text-fg-secondary">
            {fields.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export interface Column<T> {
  key: string;
  label: string;
  render?: (row: T) => ReactNode;
  align?: 'right';
  sortValue?: (row: T) => string | number;
}

/** Sortable table. Lists are capped server-side (≤500 rows), so no virtualisation is needed. */
export function Table<T extends object>({
  rows,
  columns,
  empty,
  onRowClick,
  rowKey,
}: {
  rows: T[];
  columns: Column<T>[];
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  rowKey?: (row: T) => string;
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const col = sort ? columns.find((c) => c.key === sort.key) : undefined;
  const sorted = col
    ? [...rows].sort((a, b) => {
        const va = col.sortValue ? col.sortValue(a) : String((a as Record<string, unknown>)[col.key] ?? '');
        const vb = col.sortValue ? col.sortValue(b) : String((b as Record<string, unknown>)[col.key] ?? '');
        return (va < vb ? -1 : va > vb ? 1 : 0) * (sort?.dir ?? 1);
      })
    : rows;
  if (rows.length === 0) return <>{empty ?? <Empty title="Nothing here yet." />}</>;
  return (
    <div className="table-frame overflow-x-auto rounded-lg border border-line bg-surface shadow-[var(--shadow-1)]">
      <table className="rtable w-full border-collapse text-[13.5px]">
        <thead className="sticky top-0 z-[1] bg-surface-sunken">
          <tr className="border-b border-line text-left">
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const Arrow = !active ? ChevronsUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
              return (
                <th
                  key={c.key}
                  scope="col"
                  className={`label-mono h-10 px-4 whitespace-nowrap text-fg-muted ${c.align === 'right' ? 'text-right' : ''}`}
                  aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                >
                  <button
                    type="button"
                    className={`group inline-flex items-center gap-1.5 uppercase hover:text-fg ${active ? 'text-fg' : ''} ${c.align === 'right' ? 'flex-row-reverse' : ''}`}
                    onClick={() =>
                      setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 1 ? -1 : 1 }))
                    }
                  >
                    {c.label}
                    <Arrow
                      size={12}
                      aria-hidden="true"
                      className={
                        active ? 'text-signal' : 'opacity-0 transition-opacity group-hover:opacity-60'
                      }
                    />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr
              key={rowKey ? rowKey(r) : ((r as { id?: string }).id ?? i)}
              className={`border-b border-line/70 last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-hover focus-visible:bg-hover focus-visible:outline-offset-[-2px]' : ''}`}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(r) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
            >
              {columns.map((c, ci) => (
                <td
                  key={c.key}
                  data-label={c.label}
                  className={`px-4 py-3 align-middle whitespace-nowrap sm:whitespace-normal ${ci === 0 ? 'font-medium text-fg' : 'text-fg-secondary'} ${c.align === 'right' ? 'value-mono text-right sm:whitespace-nowrap' : ''}`}
                >
                  {c.render ? c.render(r) : String((r as Record<string, unknown>)[c.key] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FLAG_TONE: Record<string, [StatusTone, string]> = {
  on_track: ['onTrack', 'On track'],
  at_risk: ['atRisk', 'At risk'],
  delayed: ['delayed', 'Delayed'],
  blocked: ['delayed', 'Blocked'],
  not_started: ['notStarted', 'Not started'],
};
export function FlagBadge({ flag }: { flag: string | null | undefined }) {
  const [tone, label] = FLAG_TONE[flag ?? 'not_started'] ?? ['notStarted', 'Not started'];
  return <StatusBadge tone={tone} label={label} />;
}

const STATE_TONE: Record<string, StatusTone> = {
  approved: 'onTrack',
  paid: 'onTrack',
  paid_cash: 'onTrack',
  paying: 'atRisk',
  unpaid: 'notStarted',
  closed: 'onTrack',
  resolved: 'onTrack',
  verified: 'onTrack',
  received: 'onTrack',
  done: 'onTrack',
  pass: 'onTrack',
  handed_over: 'onTrack',
  achieved: 'onTrack',
  active: 'onTrack',
  submitted: 'info',
  open: 'info',
  generated: 'info',
  in_progress: 'info',
  triaged: 'info',
  investigating: 'atRisk',
  actions: 'atRisk',
  fixed: 'info',
  returned: 'atRisk',
  partially_paid: 'atRisk',
  partially_received: 'atRisk',
  awaiting_owner: 'atRisk',
  escalated: 'delayed',
  pending: 'notStarted',
  on_leave: 'notStarted',
  blocked: 'delayed',
  left: 'notStarted',
  failed: 'delayed',
  fail: 'delayed',
  rejected: 'delayed',
  reported: 'delayed',
  reopened: 'delayed',
  late: 'delayed',
  draft: 'notStarted',
};
export function StateBadge({ state }: { state: string }) {
  return <StatusBadge tone={STATE_TONE[state] ?? 'notStarted'} label={state.replace(/_/g, ' ')} />;
}

export const inputCls =
  'min-h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm shadow-[inset_0_1px_1px_rgb(0_0_0/0.04)] hover:border-fg-faint focus-visible:border-signal focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-signal/20 disabled:opacity-50';

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="label-mono mb-1.5 block text-fg-muted">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-fg-muted">{hint}</span>}
    </label>
  );
}

/** Mutation that refreshes the given queries afterwards. */
export function useAction<TIn, TOut>(fn: (input: TIn) => Promise<TOut>, invalidate: QueryKey[] = []) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
    },
  });
}

/** Native modal <dialog>: the browser traps focus, handles Escape and restores focus on close. */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', ''); // jsdom
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-line-strong bg-surface-raised p-0 text-fg shadow-[var(--shadow-3)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="font-heading text-xl font-semibold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="grid size-9 place-items-center rounded-md text-fg-muted hover:bg-hover hover:text-fg"
          aria-label="Close"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: [T, string][];
  value: T;
  onChange: (t: T) => void;
}) {
  return (
    <div
      role="tablist"
      className="mb-5 flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]"
    >
      {tabs.map(([k, label]) => (
        <button
          key={k}
          role="tab"
          type="button"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={`-mb-px min-h-10 shrink-0 border-b-2 px-3.5 text-sm font-semibold whitespace-nowrap ${value === k ? 'border-signal text-fg' : 'border-transparent text-fg-muted hover:text-fg'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Actual progress as a ring, the orange tick where the plan says it should be today. */
export function ProgressRing({
  actual,
  planned,
  tone = 'var(--color-chart-ink)',
}: {
  actual: number;
  planned: number;
  tone?: string;
}) {
  const [ref, seen] = useSeen<SVGSVGElement>();
  const r = 44;
  const c = 2 * Math.PI * r;
  const a = Math.min(100, Math.max(0, actual || 0));
  const tick = ((Math.min(100, planned || 0) / 100) * 360 - 90) * (Math.PI / 180);
  return (
    <svg ref={ref} viewBox="0 0 112 112" className="size-28 shrink-0" aria-hidden="true">
      <circle cx="56" cy="56" r={r} fill="none" stroke="var(--color-grid)" strokeWidth="9" />
      <circle
        cx="56"
        cy="56"
        r={r}
        fill="none"
        stroke={tone}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={seen ? c * (1 - a / 100) : c}
        transform="rotate(-90 56 56)"
        className="gauge-arc"
      />
      <line
        x1={56 + 33 * Math.cos(tick)}
        y1={56 + 33 * Math.sin(tick)}
        x2={56 + 55 * Math.cos(tick)}
        y2={56 + 55 * Math.sin(tick)}
        stroke="var(--color-signal)"
        strokeWidth="3"
        strokeLinecap="round"
        style={{ filter: 'drop-shadow(0 0 4px var(--color-signal))' }}
      />
      <text x="56" y="60" textAnchor="middle" className="fill-fg font-heading text-[26px] font-bold">
        {num(actual, 0)}
        <tspan className="fill-fg-faint font-mono text-[11px] font-normal">%</tspan>
      </text>
      <text
        x="56"
        y="74"
        textAnchor="middle"
        className="fill-fg-muted font-mono text-[7px] tracking-[0.16em] uppercase"
      >
        actual
      </text>
    </svg>
  );
}
