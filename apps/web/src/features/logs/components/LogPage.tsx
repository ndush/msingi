import { useQuery } from '@tanstack/react-query';
import { Check, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { MessageKey } from '@msingi/shared';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '@msingi/ui';
import { api, myUserId, post } from '../../../lib/api';
import { fetchLog, type LogDetail } from '../api/logs';
import { useT } from '../../../lib/i18n';
import { Card, day, ErrorNote, num, PageHeader, StateBadge, useAction } from '../../../lib/ui';

/** Side-by-side review: the log on the left, its photo evidence on the right. A = approve, R = return. */
export function LogPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const t = useT();
  const q = useQuery({ queryKey: ['log', id], queryFn: () => fetchLog(id) });
  const me = useQuery({ queryKey: ['me'], queryFn: myUserId, staleTime: Infinity });
  const [returning, setReturning] = useState(false);
  const [comment, setComment] = useState('');
  const approve = useAction(() => post(`/logs/${id}/approve`), [['log', id], ['logs'], ['portfolio']]);
  const ret = useAction(() => post(`/logs/${id}/return`, { comment }), [['log', id], ['logs']]);
  // The server refuses an author's own approval; hiding the buttons just saves them the round trip.
  const isAuthor = !!me.data && me.data === q.data?.authorId;
  const canDecide = q.data?.status === 'submitted' && !isAuthor;
  const [approved, setApproved] = useState(false);
  const backToQueue = useCallback(() => nav('/logs?status=submitted'), [nav]);
  const { mutate: approveMutate, isPending: approving } = approve;
  const label = q.data ? `${q.data.siteName} · ${day(q.data.logDate)}` : '';
  const doApprove = useCallback(() => {
    if (approving || approved) return;
    approveMutate(undefined, {
      onSuccess: () => setApproved(true),
    });
  }, [approving, approved, approveMutate]);

  // Let the tick draw, then hand over to the queue, which names what was just approved.
  useEffect(() => {
    if (!approved) return;
    const timer = setTimeout(() => nav('/logs?status=submitted', { state: { approved: label } }), 450);
    return () => clearTimeout(timer);
  }, [approved, nav, label]);

  useEffect(() => {
    if (!canDecide) return;
    const onKey = (e: KeyboardEvent) => {
      // Plain A / R only: Cmd+A (select all) or Ctrl+R (reload) must never approve or return a log.
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target.tagName))
      )
        return;
      if (e.key === 'a') doApprove();
      if (e.key === 'r') setReturning(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canDecide, doApprove]);

  if (q.isPending) return <LogSkeleton />;
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  const l = q.data;
  const cond = (c: string) => t(`cond.${c}` as MessageKey) ?? words(c);
  return (
    <div>
      <PageHeader
        title={`${l.siteName} · ${day(l.logDate)}`}
        subtitle={
          <>
            By {l.authorName} {l.approverName && <>· approved by {l.approverName}</>} ·{' '}
            <StateBadge state={l.status} />
          </>
        }
        actions={
          approved ? (
            <span
              role="status"
              className="inline-flex min-h-10 items-center gap-2 font-semibold text-ok-text"
            >
              <Check size={20} className="draw-stroke" aria-hidden="true" /> Approved
            </span>
          ) : (
            canDecide && (
              <>
                <Button icon={<Check size={16} />} loading={approving} onClick={doApprove}>
                  Approve (A)
                </Button>
                <Button variant="secondary" icon={<Undo2 size={16} />} onClick={() => setReturning(true)}>
                  Return (R)
                </Button>
              </>
            )
          )
        }
      />
      <ErrorNote error={approve.error ?? ret.error} />
      {returning && (
        <Card className="mb-4" title="Return to the foreman with a comment">
          <textarea
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the reviewer just pressed Return; typing the reason is the only next step
            autoFocus
            aria-label="Comment"
            aria-describedby="return-hint"
            className="min-h-20 w-full rounded-md border border-line bg-surface p-2"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <p id="return-hint" className="mt-1 text-xs text-fg-muted">
            Say what to fix, so the foreman can correct it on site. The foreman sees this in the field app.
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              icon={<Undo2 size={16} />}
              disabled={comment.trim().length < 3}
              loading={ret.isPending}
              onClick={() => ret.mutate(undefined, { onSuccess: backToQueue })}
            >
              Send back
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setReturning(false);
                setComment('');
              }}
            >
              Cancel
            </Button>
          </div>
        </Card>
      )}
      {l.warnings.length > 0 && (
        <div role="note" className="mb-4 rounded-md border border-warn bg-warn/15 p-3 text-sm">
          <b>Check before approving:</b>
          <ul className="list-disc pl-5">
            {l.warnings.map((w) => (
              <li key={w.message}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}
      {l.returnedComment && <p className="mb-3 text-sm">Returned: “{l.returnedComment}”</p>}
      {l.amendmentReason && <p className="mb-3 text-sm">Amendment: “{l.amendmentReason}”</p>}
      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <div className="space-y-4">
          <Card title="Weather" className={l.weather.workStopped !== 'none' ? 'blocked-edge' : ''}>
            <p>
              Morning {cond(l.weather.morning)} · midday {cond(l.weather.midday)} · afternoon{' '}
              {cond(l.weather.afternoon)} · rain {num(l.weather.rainHours)} h ·{' '}
              {STOPPED[l.weather.workStopped] ?? words(l.weather.workStopped)}
              {l.weather.hoursLost > 0 && (
                <>
                  {' '}
                  · <b>{num(l.weather.hoursLost)} h lost</b>
                </>
              )}
            </p>
            {l.weather.stoppageReason && <p className="text-sm text-fg-muted">{l.weather.stoppageReason}</p>}
            {l.noWorkReason && <p className="text-sm">No work: {l.noWorkReason}</p>}
          </Card>
          <Card title={`Attendance (${l.attendance.filter((a) => a.status !== 'absent').length} present)`}>
            <ul className="grid gap-1 text-sm sm:grid-cols-2">
              {l.attendance.map((a) => (
                <li key={a.id} className="flex justify-between border-b border-line/50 py-1">
                  <span>
                    {a.workerName} <span className="text-fg-muted">· {words(a.trade)}</span>
                  </span>
                  <span className="tabular">
                    {a.status === 'absent'
                      ? 'absent'
                      : `${num(a.hours)} h${a.overtimeHours ? ` +${num(a.overtimeHours)} OT` : ''}`}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Work done">
            <ul className="text-sm">
              {l.activities.map((a) => (
                <li key={a.id} className="flex justify-between border-b border-line/50 py-1">
                  <span>{a.activityName}</span>
                  <span className="tabular">
                    {a.qtyDone !== null
                      ? `${num(a.qtyDone, 2)} ${a.qtyUnit ?? ''} of ${num(a.plannedQty)}`
                      : a.pctStep !== null
                        ? `${a.pctStep}%`
                        : '—'}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          {(l.materials.length > 0 || l.equipment.length > 0) && (
            <Card title="Materials and equipment">
              <ul className="text-sm">
                {l.materials.map((m) => (
                  <li key={m.id}>
                    {m.materialName}:{' '}
                    <span className="tabular">
                      {num(m.qtyUsed, 2)} {m.unit}
                    </span>
                  </li>
                ))}
                {l.equipment.map((e) => (
                  <li key={e.id}>
                    {e.equipmentName}: {num(e.hoursUsed)} h used, {num(e.idleHours)} h idle
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {(l.incidents.length > 0 || l.issues.length > 0) && (
            <Card title="Incidents and issues">
              <ul className="text-sm">
                {l.incidents.map((i) => (
                  <li key={i.id}>
                    Incident: {words(i.type)} <StateBadge state={i.status} />
                  </li>
                ))}
                {l.issues.map((i) => (
                  <li key={i.id}>
                    Issue: {i.title} <StateBadge state={i.status} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {l.notes && (
            <Card title="Notes">
              <p className="whitespace-pre-wrap text-sm">{l.notes}</p>
            </Card>
          )}
        </div>
        <Card title={`Photos (${l.photos.length})`} className="self-start xl:sticky xl:top-4">
          {l.photos.length === 0 ? (
            <p className="text-sm text-fg-muted">No photos attached.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {l.photos.map((p) => (
                <Photo key={p.id} p={p} />
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

const words = (code: string) => code.replaceAll('_', ' ');
const STOPPED: Record<string, string> = {
  none: 'no stoppage',
  partial: 'work partly stopped',
  full: 'work fully stopped',
};

/** Same two-column shape as the loaded page, so the photos column does not jump in. */
function LogSkeleton() {
  const block = 'animate-pulse rounded-md bg-surface-sunken motion-reduce:animate-none';
  return (
    <div role="status" aria-label="Loading the log">
      <div className={`${block} mb-5 h-12 w-2/3`} />
      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <div className="space-y-4">
          <div className={`${block} h-20`} />
          <div className={`${block} h-48`} />
          <div className={`${block} h-32`} />
        </div>
        <div className={`${block} h-80`} />
      </div>
    </div>
  );
}

function Photo({ p }: { p: LogDetail['photos'][number] }) {
  const url = useQuery({
    queryKey: ['photo-url', p.id],
    enabled: p.uploadStatus === 'uploaded',
    staleTime: 4 * 60_000,
    queryFn: () => api<{ url: string }>(`/photos/${p.id}/url`),
  });
  return (
    <figure className="text-xs">
      {url.data ? (
        // Opens full size in a new tab: the thumbnail is too small to judge the work.
        <a
          href={url.data.url}
          target="_blank"
          rel="noreferrer"
          className="block rounded-md focus-visible:outline-2"
        >
          <img
            src={url.data.url}
            alt={`${words(p.purpose)} photo, open full size`}
            className="aspect-square w-full rounded-md object-cover"
            loading="lazy"
          />
        </a>
      ) : (
        <div className="grid aspect-square place-items-center rounded-md bg-surface-sunken p-2 text-center">
          {p.uploadStatus !== 'uploaded'
            ? 'Still uploading from the phone'
            : url.error
              ? 'Could not load this photo. Reload the page to try again.'
              : 'Loading…'}
        </div>
      )}
      <figcaption className="mt-1 text-fg-muted">
        {new Date(p.takenAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })} ·{' '}
        {p.lat !== null ? `${num(p.lat, 4)}, ${num(p.lng, 4)}` : 'no GPS'}
      </figcaption>
    </figure>
  );
}
