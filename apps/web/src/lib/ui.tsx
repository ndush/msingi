/** Small office-app building blocks. Brand tokens come from @msingi/ui; nothing here hard-codes colours. */
import { StatusBadge, type StatusTone } from '@msingi/ui';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiRequestError } from './api';

export const kes = (n: number | string | null | undefined): string => (n === null || n === undefined ? '—' : `KES ${Number(n).toLocaleString('en-KE')}`);
export const num = (n: number | string | null | undefined, digits = 1): string => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-KE', { maximumFractionDigits: digits }));
export const day = (d: string | null | undefined): string => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const todayIso = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
export const daysAgo = (n: number): string => new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-fg-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div>}
    </header>
  );
}

export function Card({ title, children, actions, className = '' }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section data-card className={`rounded-lg border border-line bg-surface-raised p-4 shadow-[var(--shadow-1)] sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-lg">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** `hint` explains a dash or an odd value: shown on hover and read out by screen readers. */
export function Stat({ label, value, to, tone, hint }: { label: string; value: ReactNode; to?: string; tone?: 'bad' | 'warn'; hint?: string }) {
  const body = (
    <>
      <div className={`tabular text-[clamp(1.125rem,1.6vw,1.5rem)] font-semibold whitespace-nowrap ${tone === 'bad' ? 'text-status-delayed' : ''}`}>{value}</div>
      <div className="text-xs text-fg-muted">{label}{hint && <span className="sr-only">. {hint}</span>}</div>
    </>
  );
  return to ? (
    <Link to={to} title={hint} className="block rounded-md p-2 hover:bg-surface-sunken">
      {body}
    </Link>
  ) : (
    <div title={hint} className="p-2">{body}</div>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-label="Loading" role="status" className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-8 animate-pulse rounded-sm bg-surface-sunken" />
      ))}
    </div>
  );
}

/** Empty states always say what to do next. */
export function Empty({ title, next }: { title: string; next?: ReactNode }) {
  return (
    <div className="py-10 text-center">
      <div className="site-tape mx-auto mb-4 w-24" aria-hidden="true" />
      <p className="font-semibold">{title}</p>
      {next && <div className="mt-2 text-sm text-fg-muted">{next}</div>}
    </div>
  );
}

/** Pass `onRetry` (usually `query.refetch`) so a failed load offers an inline Retry instead of a dead end. */
export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  const e = error instanceof ApiRequestError ? error : null;
  const fields = e?.body.fieldErrors ? Object.values(e.body.fieldErrors).flat() : [];
  return (
    <div role="alert" className="rounded-md border border-status-delayed/40 bg-status-delayed/10 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{e?.message ?? 'Could not reach the MSINGI server. Check the connection and try again.'}</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="min-h-10 rounded-md border border-line bg-surface-raised px-3 font-semibold hover:bg-surface-sunken">
            ↻ Retry
          </button>
        )}
      </div>
      {fields.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {fields.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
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
export function Table<T extends object>({ rows, columns, empty, onRowClick, rowKey }: { rows: T[]; columns: Column<T>[]; empty?: ReactNode; onRowClick?: (row: T) => void; rowKey?: (row: T) => string }) {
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
    <div className="table-frame overflow-x-auto rounded-lg border border-line bg-surface-raised shadow-[var(--shadow-1)]">
      <table className="rtable w-full border-collapse text-sm">
        <thead className="sticky top-0 bg-surface-sunken/60">
          <tr className="border-b border-line text-left">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`whitespace-nowrap px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-fg-muted ${c.align === 'right' ? 'text-right' : ''}`} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                <button type="button" className="hover:underline" onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 1 ? -1 : 1 }))}>
                  {c.label}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr
              key={rowKey ? rowKey(r) : ((r as { id?: string }).id ?? i)}
              className={`border-b border-line/60 last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-surface-sunken' : ''}`}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(r) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
            >
              {columns.map((c) => (
                <td key={c.key} data-label={c.label} className={`whitespace-nowrap px-3 py-2.5 align-top sm:whitespace-normal ${c.align === 'right' ? 'tabular text-right sm:whitespace-nowrap' : ''}`}>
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
  approved: 'onTrack', paid: 'onTrack', paid_cash: 'onTrack', paying: 'atRisk', unpaid: 'notStarted', closed: 'onTrack', resolved: 'onTrack', verified: 'onTrack', received: 'onTrack', done: 'onTrack', pass: 'onTrack', handed_over: 'onTrack', achieved: 'onTrack', active: 'onTrack',
  submitted: 'info', open: 'info', generated: 'info', in_progress: 'info', triaged: 'info', investigating: 'atRisk', actions: 'atRisk', fixed: 'info',
  returned: 'atRisk', partially_paid: 'atRisk', partially_received: 'atRisk', awaiting_owner: 'atRisk', escalated: 'delayed', pending: 'notStarted', on_leave: 'notStarted', blocked: 'delayed', left: 'notStarted',
  failed: 'delayed', fail: 'delayed', rejected: 'delayed', reported: 'delayed', reopened: 'delayed', late: 'delayed', draft: 'notStarted',
};
export function StateBadge({ state }: { state: string }) {
  return <StatusBadge tone={STATE_TONE[state] ?? 'notStarted'} label={state.replace(/_/g, ' ')} />;
}

export const inputCls = 'min-h-10 w-full rounded-md border border-line bg-surface px-3 text-sm';

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-fg-muted">{hint}</span>}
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
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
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
      className="m-auto w-full max-w-lg rounded-lg border border-line bg-surface-raised p-5 text-fg shadow-[var(--shadow-3)] backdrop:bg-charcoal-950/60"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl">{title}</h2>
        <button type="button" onClick={onClose} className="rounded-md px-2 py-1 hover:bg-surface-sunken" aria-label="Close">
          ✕
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]">
      {tabs.map(([k, label]) => (
        <button key={k} role="tab" type="button" aria-selected={value === k} onClick={() => onChange(k)} className={`min-h-10 shrink-0 px-4 text-sm font-semibold whitespace-nowrap ${value === k ? 'border-b-3 border-orange-500' : 'text-fg-muted hover:text-fg'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
