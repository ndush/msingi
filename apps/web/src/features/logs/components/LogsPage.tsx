import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchLogs, type LogSummary } from '../api/logs';
import { ScopePicker, useScope } from '../../../lib/scope';
import { day, Empty, ErrorNote, inputCls, PageHeader, Skeleton, StateBadge, Table } from '../../../lib/ui';


const STATUS_LABEL: Record<string, string> = { submitted: 'waiting for approval', returned: 'returned', approved: 'approved', draft: 'draft' };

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
  return (
    <div>
      <PageHeader
        title="Daily logs"
        subtitle="Approve or return in two clicks. Approved logs feed progress, stock and wages."
        actions={
          <>
            <ScopePicker withSite allSites />
            <select aria-label="Status" className={`${inputCls} sm:w-48`} value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
              <option value="">All statuses</option>
              <option value="submitted">Waiting for approval</option>
              <option value="returned">Returned</option>
              <option value="approved">Approved</option>
              <option value="draft">Draft</option>
            </select>
          </>
        }
      />
      {justApproved && (
        <p role="status" className="mb-3 animate-fade-out rounded-md border border-line bg-surface-raised p-3 text-sm">
          <b>Approved:</b> {justApproved}. {status === 'submitted' ? 'The rest of the queue is below.' : ''}
        </p>
      )}
      {q.isPending ? <Skeleton rows={8} /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : (
        <Table<LogSummary>
          rows={q.data}
          onRowClick={(l) => nav(`/logs/${l.id}`)}
          empty={
            status ? (
              <Empty
                title={status === 'submitted' ? 'Nothing is waiting for approval.' : `No ${STATUS_LABEL[status] ?? status} logs here.`}
                next={<button type="button" className="underline" onClick={() => setParams({})}>Show all statuses</button>}
              />
            ) : (
              <Empty title="No logs yet." next="Foremen write daily logs in the field app; they appear here as soon as the phone syncs." />
            )
          }
          columns={[
            { key: 'logDate', label: 'Date', render: (l) => day(l.logDate), sortValue: (l) => l.logDate },
            { key: 'siteName', label: 'Site' },
            { key: 'authorName', label: 'Foreman' },
            { key: 'status', label: 'Status', render: (l) => <span className="flex gap-1"><StateBadge state={l.status} />{l.amendsLogId && <StateBadge state="amendment" />}</span> },
            { key: 'headcount', label: 'Workers', align: 'right', render: (l) => l.headcount ?? '—' },
            { key: 'photoCount', label: 'Photos', align: 'right', render: (l) => l.photoCount ?? '—' },
            { key: 'warningCount', label: 'Warnings', align: 'right', render: (l) => (l.warningCount === null ? '—' : l.warningCount ? <b className="text-status-delayed">{l.warningCount}</b> : '0') },
          ]}
        />
      )}
    </div>
  );
}
