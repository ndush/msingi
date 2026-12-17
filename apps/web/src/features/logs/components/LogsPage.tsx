import { useQuery } from '@tanstack/react-query';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchLogs, type LogSummary } from '../api/logs';
import { ScopePicker, useScope } from '../../../lib/scope';
import { day, Empty, ErrorNote, PageHeader, Skeleton, StateBadge, Table } from '../../../lib/ui';

const STATUS_LABEL: Record<string, string> = {
  submitted: 'waiting for approval',
  returned: 'returned',
  approved: 'approved',
  draft: 'draft',
};
const FILTERS: [string, string][] = [
  ['', 'All'],
  ['submitted', 'Waiting for approval'],
  ['returned', 'Returned'],
  ['approved', 'Approved'],
  ['draft', 'Draft'],
];

/** Calendar list and approval queue (`?status=submitted`). */
export function LogsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const siteId = useScope((s) => s.siteId);
  const nav = useNavigate();
  const justApproved = (useLocation().state as { approved?: string } | null)?.approved;
  const q = useQuery({
    queryKey: ['logs', status, siteId],
    queryFn: () => fetchLogs(status, siteId),
  });
  const count = q.data?.length;
  return (
    <div>
      <PageHeader
        eyebrow={
          count === undefined
            ? undefined
            : status
              ? `${count} ${STATUS_LABEL[status] ?? status}`
              : `${count} ${count === 1 ? 'log' : 'logs'}`
        }
        title="Daily logs"
        subtitle="Approve or return in two clicks. Approved logs feed progress, stock and wages."
      />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <ScopePicker withSite allSites />
        {/* The status filter: one press, and the choice stays in the address so it can be shared. */}
        <div
          role="group"
          aria-label="Status"
          className="flex overflow-x-auto rounded-md border border-line bg-surface-sunken p-0.5 [scrollbar-width:none]"
        >
          {FILTERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => setParams(value ? { status: value } : {})}
              className={`min-h-9 shrink-0 rounded-[6px] px-3 text-[13px] font-semibold whitespace-nowrap ${status === value ? 'bg-surface text-fg shadow-[var(--shadow-1)] ring-1 ring-line' : 'text-fg-muted hover:text-fg'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {justApproved && (
        <p
          role="status"
          className="mb-4 flex animate-fade-out items-center gap-3 rounded-lg border border-ok/35 bg-ok/8 px-4 py-3 text-sm"
        >
          <CircleCheck size={18} aria-hidden="true" className="shrink-0 text-ok-text" />
          <span>
            <b>Approved:</b> {justApproved}. {status === 'submitted' ? 'The rest of the queue is below.' : ''}
          </span>
        </p>
      )}
      {q.isPending ? (
        <Skeleton rows={8} />
      ) : q.error ? (
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Table<LogSummary>
          rows={q.data}
          onRowClick={(l) => nav(`/logs/${l.id}`)}
          empty={
            status ? (
              <Empty
                title={
                  status === 'submitted'
                    ? 'Nothing is waiting for approval.'
                    : `No ${STATUS_LABEL[status] ?? status} logs here.`
                }
                next={
                  <button type="button" className="underline" onClick={() => setParams({})}>
                    Show all statuses
                  </button>
                }
              />
            ) : (
              <Empty
                title="No logs yet."
                next="Foremen write daily logs in the field app; they appear here as soon as the phone syncs."
              />
            )
          }
          columns={[
            {
              key: 'logDate',
              label: 'Date',
              render: (l) => <span className="value-mono">{day(l.logDate)}</span>,
              sortValue: (l) => l.logDate,
            },
            {
              key: 'siteName',
              label: 'Site',
              render: (l) => <span className="font-medium text-fg">{l.siteName || '—'}</span>,
            },
            { key: 'authorName', label: 'Foreman' },
            {
              key: 'status',
              label: 'Status',
              render: (l) => (
                <span className="flex flex-wrap gap-1.5">
                  <StateBadge state={l.status} />
                  {l.amendsLogId && <StateBadge state="amendment" />}
                </span>
              ),
            },
            { key: 'headcount', label: 'Workers', align: 'right', render: (l) => l.headcount ?? '—' },
            { key: 'photoCount', label: 'Photos', align: 'right', render: (l) => l.photoCount ?? '—' },
            {
              key: 'warningCount',
              label: 'Warnings',
              align: 'right',
              render: (l) =>
                l.warningCount === null ? (
                  '—'
                ) : l.warningCount ? (
                  <b className="inline-flex items-center gap-1.5 font-semibold text-warn-text">
                    <TriangleAlert size={13} aria-hidden="true" />
                    {l.warningCount}
                  </b>
                ) : (
                  <span className="text-fg-faint">0</span>
                ),
            },
          ]}
        />
      )}
    </div>
  );
}
