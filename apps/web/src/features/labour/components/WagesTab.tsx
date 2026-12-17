import { useQuery } from '@tanstack/react-query';
import { Button } from '@msingi/ui';
import { Banknote, Check, Cog, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../../lib/api';
import {
  cancelPayout,
  cancelPeriod,
  fetchPeriods,
  resolvePayout,
  fetchSheet,
  openPeriod,
  payCash,
  sheetAction,
  updatePeriodDates,
  type Period,
  type Sheet,
} from '../api/wages';
import { useScope } from '../../../lib/scope';
import {
  Card,
  day,
  Dialog,
  ErrorNote,
  Field,
  inputCls,
  kes,
  num,
  Skeleton,
  StateBadge,
  Table,
  useAction,
} from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

/** Wage sheets: generated from approved attendance, approved by someone else, paid by M-Pesa. */
export function WagesTab() {
  const can = useCan();
  const siteId = useScope((s) => s.siteId);
  const [selected, setSelected] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const periods = useQuery({
    queryKey: ['wage-periods', siteId],
    enabled: !!siteId,
    queryFn: () => fetchPeriods(siteId ?? ''),
  });
  if (selected) return <SheetView id={selected} onBack={() => setSelected(null)} />;
  return (
    <div>
      {can('wages.generate') && (
        <div className="mb-3">
          <Button onClick={() => setOpening(true)}>Open a wage period</Button>
        </div>
      )}
      {/* isLoading, not isPending: with no site chosen the query is off and would show a skeleton forever. */}
      {periods.isLoading ? (
        <Skeleton />
      ) : periods.error ? (
        <ErrorNote error={periods.error} />
      ) : (
        <Table<Period>
          rows={periods.data ?? []}
          onRowClick={(p) => setSelected(p.id)}
          columns={[
            {
              key: 'periodStart',
              label: 'Period',
              render: (p) => `${day(p.periodStart)} – ${day(p.periodEnd)}`,
            },
            { key: 'siteName', label: 'Site' },
            { key: 'status', label: 'Status', render: (p) => <StateBadge state={p.status} /> },
            { key: 'workers', label: 'Workers', align: 'right' },
            { key: 'paid', label: 'Paid', align: 'right' },
            { key: 'totalKes', label: 'Total', align: 'right', render: (p) => kes(p.totalKes) },
          ]}
        />
      )}
      {opening && siteId && <OpenPeriod siteId={siteId} onClose={() => setOpening(false)} />}
    </div>
  );
}

function OpenPeriod({ siteId, onClose }: { siteId: string; onClose: () => void }) {
  const open = useAction(
    (b: { start: string; end: string }) => openPeriod(siteId, b.start, b.end),
    [['wage-periods']],
  );
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await open.mutateAsync({ start: String(f.get('start')), end: String(f.get('end')) });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Open a wage period">
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <Field label="From">
          <input type="date" name="start" required className={inputCls} />
        </Field>
        <Field label="To">
          <input type="date" name="end" required className={inputCls} />
        </Field>
        <ErrorNote error={open.error} />
        <Button type="submit" loading={open.isPending}>
          Open
        </Button>
      </form>
    </Dialog>
  );
}

function SheetView({ id, onBack }: { id: string; onBack: () => void }) {
  const can = useCan();
  const key = ['wage-sheet', id];
  const sheet = useQuery({
    queryKey: key,
    queryFn: () => fetchSheet(id),
    refetchInterval: (q) => (q.state.data?.lines.some((l) => l.payStatus === 'sent') ? 3000 : false),
  });
  const useSheetAction = (path: string) =>
    useAction((override?: boolean) => sheetAction(id, path, override), [key, ['wage-periods']]);
  const generate = useSheetAction('generate');
  const submit = useSheetAction('submit');
  const approve = useSheetAction('approve');
  const giveBack = useSheetAction('return');
  const pay = useSheetAction('pay');
  const [cash, setCash] = useState(false);
  const [editing, setEditing] = useState(false);
  const [settling, setSettling] = useState<Sheet['lines'][number] | null>(null);
  const cancel = useAction(() => cancelPeriod(id), [key, ['wage-periods']]);
  if (sheet.isPending) return <Skeleton rows={8} />;
  if (sheet.error) return <ErrorNote error={sheet.error} />;
  const s = sheet.data;
  // Never offer cash for a line whose M-Pesa payment is in flight (Spring: "pending"), or it could be paid twice.
  const cashLines = s.lines.filter((l) => ['unpaid', 'failed'].includes(l.payStatus) && l.netKes > 0);
  const err = generate.error ?? submit.error ?? approve.error ?? giveBack.error ?? pay.error ?? cancel.error;
  // Spring lets the owner approve a sheet they prepared, if they say so; it is recorded in the audit trail.
  const canOverride =
    approve.error instanceof ApiRequestError && approve.error.code === 'author_cannot_approve';
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm underline">
        ← All wage periods
      </button>
      <Card
        title={
          <>
            Wages {day(s.periodStart)} – {day(s.periodEnd)} <StateBadge state={s.status} />
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {['open', 'generated'].includes(s.status) && can('wages.generate') && (
              <>
                <Button variant="ghost" onClick={() => setEditing(true)}>
                  Change dates
                </Button>
                <Button
                  variant="ghost"
                  loading={cancel.isPending}
                  onClick={() => {
                    if (window.confirm('Cancel this wage period? Its dates become free for a new one.'))
                      cancel.mutate(undefined);
                  }}
                >
                  Cancel period
                </Button>
              </>
            )}
            {['open', 'generated'].includes(s.status) && can('wages.generate') && (
              <Button
                variant="secondary"
                icon={<Cog size={16} />}
                loading={generate.isPending}
                onClick={() => generate.mutate(undefined)}
              >
                Generate from attendance
              </Button>
            )}
            {s.status === 'generated' && can('wages.submit') && (
              <Button
                icon={<Send size={16} />}
                loading={submit.isPending}
                onClick={() => submit.mutate(undefined)}
              >
                Submit for approval
              </Button>
            )}
            {s.status === 'submitted' && can('wages.approve') && (
              <>
                <Button
                  icon={<Check size={16} />}
                  loading={approve.isPending}
                  onClick={() => approve.mutate(false)}
                >
                  Approve
                </Button>
                {canOverride && (
                  <Button
                    variant="secondary"
                    loading={approve.isPending}
                    onClick={() => approve.mutate(true)}
                  >
                    Approve anyway (recorded as owner override)
                  </Button>
                )}
                <Button
                  variant="secondary"
                  loading={giveBack.isPending}
                  onClick={() => giveBack.mutate(undefined)}
                >
                  Return
                </Button>
              </>
            )}
            {['approved', 'partially_paid'].includes(s.status) && can('wages.pay') && (
              <Button
                icon={<Banknote size={16} />}
                loading={pay.isPending}
                onClick={() => pay.mutate(undefined)}
              >
                Pay by M-Pesa
              </Button>
            )}
            {/* Spring moves a sheet to "paying" and leaves workers without an M-Pesa number as cash lines to settle. */}
            {['approved', 'partially_paid', 'paying'].includes(s.status) &&
              cashLines.length > 0 &&
              can('wages.pay') && (
                <Button variant="secondary" onClick={() => setCash(true)}>
                  Record cash payment
                </Button>
              )}
          </div>
        }
      >
        <p className="tabular text-2xl font-semibold">{kes(s.totalKes)}</p>
        <ErrorNote error={err} />
        {generate.data?.missingRates && generate.data.missingRates.length > 0 && (
          <p role="alert" className="text-sm text-danger-text">
            {generate.data.missingRates.length} workers have no rate for these dates; set their rates and
            generate again.
          </p>
        )}
        {pay.data?.cash !== undefined && (
          <p role="status" className="text-sm">
            {pay.data.queued ?? 0} sent to M-Pesa, {pay.data.rejected ?? 0} refused, {pay.data.cash} to pay in
            cash (no M-Pesa number).
          </p>
        )}
        {pay.data?.skippedNoPhone && pay.data.skippedNoPhone.length > 0 && (
          <p role="alert" className="text-sm">
            No M-Pesa number: {pay.data.skippedNoPhone.join(', ')}
          </p>
        )}
        {s.bigChanges.length > 0 && (
          <p className="text-sm text-danger-text">
            {s.bigChanges.length} workers changed by more than 20% from the previous sheet; check before
            approving.
          </p>
        )}
      </Card>
      <Table<Sheet['lines'][number]>
        rows={s.lines}
        columns={[
          {
            key: 'workerName',
            label: 'Worker',
            render: (l) => (
              <>
                {l.workerName}
                {l.adjustmentOf && <span className="ml-1 text-xs">(adjustment)</span>}
              </>
            ),
          },
          { key: 'days', label: 'Days', align: 'right', render: (l) => num(l.days) },
          { key: 'overtimeHours', label: 'OT h', align: 'right', render: (l) => num(l.overtimeHours) },
          { key: 'grossKes', label: 'Gross', align: 'right', render: (l) => kes(l.grossKes) },
          { key: 'deductionsKes', label: 'Deductions', align: 'right', render: (l) => kes(l.deductionsKes) },
          { key: 'netKes', label: 'Net', align: 'right', render: (l) => <b>{kes(l.netKes)}</b> },
          {
            key: 'payStatus',
            label: 'Payment',
            render: (l) => (
              <span title={l.failureReason ?? undefined}>
                <StateBadge state={l.payStatus} /> {l.mpesaReceipt}
                {l.payoutId && !l.payStatus.startsWith('paid') && can('wages.pay') && (
                  <button type="button" className="ml-2 text-xs underline" onClick={() => setSettling(l)}>
                    Settle
                  </button>
                )}
              </span>
            ),
          },
        ]}
      />
      {editing && (
        <EditDates id={id} start={s.periodStart} end={s.periodEnd} onClose={() => setEditing(false)} />
      )}
      {settling?.payoutId && <SettlePayout sheetId={id} line={settling} onClose={() => setSettling(null)} />}
      {cash && <CashPayment id={id} lines={cashLines} onClose={() => setCash(false)} />}
    </div>
  );
}

function CashPayment({ id, lines, onClose }: { id: string; lines: Sheet['lines']; onClose: () => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [photoId, setPhotoId] = useState('');
  const save = useAction(() => payCash(chosen, photoId), [['wage-sheet', id]]);
  return (
    <Dialog open onClose={onClose} title="Record cash payment">
      <p className="mb-2 text-sm text-fg-muted">
        Give a reference for the cash payment, for example the pay sheet number.
      </p>
      <ul className="max-h-60 overflow-y-auto text-sm">
        {lines.map((l) => (
          <li key={l.id}>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={chosen.includes(l.id)}
                onChange={(e) =>
                  setChosen((c) => (e.target.checked ? [...c, l.id] : c.filter((x) => x !== l.id)))
                }
              />
              {l.workerName} · {kes(l.netKes)}
            </label>
          </li>
        ))}
      </ul>
      <Field label="Reference">
        <input className={inputCls} value={photoId} onChange={(e) => setPhotoId(e.target.value.trim())} />
      </Field>
      <ErrorNote error={save.error} />
      <Button
        className="mt-3"
        disabled={!chosen.length || !photoId}
        loading={save.isPending}
        onClick={() => save.mutate(undefined, { onSuccess: onClose })}
      >
        Mark paid in cash
      </Button>
    </Dialog>
  );
}

/** For a payout M-Pesa never confirmed: check the M-Pesa statement, then record what happened. */
function SettlePayout({
  sheetId,
  line,
  onClose,
}: {
  sheetId: string;
  line: Sheet['lines'][number];
  onClose: () => void;
}) {
  const [receipt, setReceipt] = useState('');
  const [reason, setReason] = useState('');
  const keys = [['wage-sheet', sheetId]];
  const pid = line.payoutId ?? '';
  const paid = useAction(() => resolvePayout(pid, { outcome: 'PAID', mpesaReceipt: receipt }), keys);
  const failed = useAction(() => resolvePayout(pid, { outcome: 'FAILED', reason }), keys);
  const cancel = useAction(() => cancelPayout(pid), keys);
  const done = { onSuccess: onClose };
  return (
    <Dialog open onClose={onClose} title={`Settle payment to ${line.workerName} · ${kes(line.netKes)}`}>
      <p className="mb-2 text-sm text-fg-muted">
        Check the M-Pesa statement first. Status now: {line.payoutStatus ?? line.payStatus}.
      </p>
      <Field label="M-Pesa receipt (if it was paid)">
        <input
          className={inputCls}
          value={receipt}
          onChange={(e) => setReceipt(e.target.value.trim().toUpperCase())}
        />
      </Field>
      <Button
        className="mt-2"
        disabled={!receipt}
        loading={paid.isPending}
        onClick={() => paid.mutate(undefined, done)}
      >
        Mark paid
      </Button>
      <Field label="Reason (if it was not paid)">
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="mt-2 flex gap-2">
        <Button
          variant="secondary"
          disabled={!reason}
          loading={failed.isPending}
          onClick={() => failed.mutate(undefined, done)}
        >
          Mark failed
        </Button>
        <Button
          variant="ghost"
          loading={cancel.isPending}
          onClick={() => {
            if (window.confirm('Cancel this M-Pesa payment? The line can then be paid again or in cash.'))
              cancel.mutate(undefined, done);
          }}
        >
          Cancel payment
        </Button>
      </div>
      <ErrorNote error={paid.error ?? failed.error ?? cancel.error} />
    </Dialog>
  );
}

function EditDates({
  id,
  start,
  end,
  onClose,
}: {
  id: string;
  start: string;
  end: string;
  onClose: () => void;
}) {
  const save = useAction(
    (b: { start: string; end: string }) => updatePeriodDates(id, b.start, b.end),
    [['wage-sheet', id], ['wage-periods']],
  );
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await save.mutateAsync({ start: String(f.get('start')), end: String(f.get('end')) });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Change the period's dates">
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <p className="text-sm text-fg-muted">
          A generated sheet goes back to open: generate it again after saving.
        </p>
        <Field label="From">
          <input type="date" name="start" required defaultValue={start} className={inputCls} />
        </Field>
        <Field label="To">
          <input type="date" name="end" required defaultValue={end} className={inputCls} />
        </Field>
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>
          Save dates
        </Button>
      </form>
    </Dialog>
  );
}
