import { Button } from '@msingi/ui';
import { useState, type FormEvent, type MouseEvent } from 'react';
import { download } from '../../../lib/api';
import { ScopePicker, useScope } from '../../../lib/scope';
import { useCan } from '../../shell/components/nav';
import {
  Card,
  daysAgo,
  ErrorNote,
  Field,
  inputCls,
  PageHeader,
  todayIso,
  useAction,
  workLight,
} from '../../../lib/ui';

// The six reports Spring lists (GET /reports). The spec gives no `type` values; these six were checked on the live
// server on 16 December 2026 (scripts/spring-e2e.mjs).
const REPORTS: [type: string, title: string, about: string][] = [
  ['daily', 'Daily site report', 'Approved logs: weather, people, work done, materials, issues'],
  ['weekly', 'Weekly progress', 'Planned against actual per activity, with flags'],
  ['labour', 'Labour and attendance', 'Days and hours per worker'],
  ['materials', 'Materials', 'Stock movements and usage against plan'],
  ['incidents', 'Incidents', 'Every incident with severity and actions'],
  ['issues', 'Issues', 'Open and closed issues with impact'],
];

/** Excel opens the CSV; the print version saves as PDF from the browser's print dialog. */
export function ReportsPage() {
  const projectId = useScope((s) => s.projectId);
  const can = useCan();
  // Spring gives the labour report (names and pay days) to finance roles only; the rest get 403.
  const reports = REPORTS.filter(([t]) => t !== 'labour' || can('wages.read'));
  const [type, setType] = useState('daily');
  const run = useAction(
    async ({ format, from, to }: { format: 'csv' | 'html'; from: string; to: string }) => {
      const qs = new URLSearchParams({ type, format, from, to, ...(projectId ? { projectId } : {}) });
      const url = URL.createObjectURL(await download(`/reports?${qs.toString()}`));
      if (format === 'html') window.open(url, '_blank', 'noopener');
      else
        Object.assign(document.createElement('a'), {
          href: url,
          download: `msingi-${type}-${from}-${to}.csv`,
        }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
  );
  const submit = (format: 'csv' | 'html') => (e: FormEvent<HTMLFormElement> | MouseEvent) => {
    e.preventDefault();
    const form = (e.currentTarget as HTMLElement).closest('form');
    if (!form) return;
    const v = new FormData(form);
    run.mutate({ format, from: String(v.get('from')), to: String(v.get('to')) });
  };
  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Every report is built from approved records. Downloads are logged."
        actions={<ScopePicker />}
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Report</legend>
          {reports.map(([t, title, about]) => (
            <label
              key={t}
              onPointerMove={workLight}
              className={`panel relative block cursor-pointer rounded-lg border p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus ${type === t ? 'border-signal shadow-[0_0_0_1px_var(--color-signal),0_0_24px_-8px_var(--color-signal)]' : 'border-line hover:border-line-strong'}`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-4 right-4 grid size-4 place-items-center rounded-full border ${type === t ? 'border-signal' : 'border-line-strong'}`}
              >
                {type === t && <span className="size-2 rounded-full bg-signal" />}
              </span>
              <input
                type="radio"
                name="report"
                value={t}
                checked={type === t}
                onChange={() => setType(t)}
                className="sr-only"
              />
              <span className="block pr-6 font-heading text-base font-semibold">{title}</span>
              <span className="mt-1 block text-sm text-fg-muted">{about}</span>
            </label>
          ))}
        </fieldset>
        <Card title="Period">
          <form className="space-y-3" onSubmit={submit('csv')}>
            <Field label="From">
              <input type="date" name="from" defaultValue={daysAgo(7)} required className={inputCls} />
            </Field>
            <Field label="To">
              <input type="date" name="to" defaultValue={todayIso()} required className={inputCls} />
            </Field>
            <ErrorNote error={run.error} />
            <div className="flex gap-2">
              <Button type="submit" loading={run.isPending}>
                Excel (CSV)
              </Button>
              <Button type="button" variant="secondary" onClick={submit('html')}>
                Print / PDF
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
