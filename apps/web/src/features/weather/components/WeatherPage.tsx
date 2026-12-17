import { fromSpringForecast } from '@msingi/shared';
import { useQuery } from '@tanstack/react-query';
import { CloudRain, Umbrella } from 'lucide-react';
import { api, post } from '../../../lib/api';
import { ScopePicker, useScope } from '../../../lib/scope';
import {
  Card,
  day,
  daysAgo,
  Empty,
  Kpi,
  KpiStrip,
  num,
  PageHeader,
  Skeleton,
  Table,
  todayIso,
} from '../../../lib/ui';

interface LostDays {
  total: number;
  days: {
    eventDate: string;
    siteName: string;
    rainHours: number | null;
    hoursLost: number | null;
    workStopped: boolean;
    reason: string | null;
  }[];
}

/** Spring's LostDays has `lostDays` and `events` (with a cause and a stoppage level) and no impact summary. */
async function fetchLostDays(path: string): Promise<LostDays> {
  const r = await api<{ lostDays?: number; events?: Record<string, unknown>[] }>(path);
  return {
    total: r.lostDays ?? 0,
    days: (r.events ?? []).map((e) => ({
      eventDate: String(e.eventDate),
      siteName: String(e.siteName ?? ''),
      rainHours: (e.rainHours as number | undefined) ?? null,
      hoursLost: (e.hoursLost as number | undefined) ?? null,
      workStopped: e.workStopped === 'FULL',
      reason: (e.cause as string | undefined) ?? null,
    })),
  };
}

/** Spring only fetches a forecast on its schedule; a site it has never fetched is asked for one now. */
async function fetchForecast(siteId: string) {
  const f = await api<{ fetchedAt?: string | null }>(`/sites/${siteId}/forecast`);
  const fresh = f.fetchedAt ? f : await post<unknown>(`/sites/${siteId}/forecast/refresh`, {}).catch(() => f);
  return fromSpringForecast(fresh);
}

export function WeatherPage() {
  const { projectId, siteId } = useScope();
  const from = daysAgo(90);
  const to = todayIso();
  const w = useQuery({
    queryKey: ['forecast', siteId],
    enabled: !!siteId,
    queryFn: () => fetchForecast(siteId ?? ''),
  });
  const atRisk = (w.data?.days ?? []).filter((d) => d.risk && d.sensitiveActivities.length);
  const lost = useQuery({
    queryKey: ['lost-days', projectId, from],
    enabled: !!projectId,
    queryFn: () => fetchLostDays(`/projects/${projectId}/lost-days?from=${from}&to=${to}`),
  });
  return (
    <div>
      <PageHeader
        title="Weather"
        subtitle="Forecast for the site, and days lost to weather as recorded in approved logs"
        actions={<ScopePicker withSite />}
      />
      <KpiStrip className="mb-6 sm:grid-cols-2">
        <Kpi
          icon={CloudRain}
          label="Lost days (90 days)"
          value={num(lost.data?.total, 0)}
          foot="From approved daily logs"
        />
        <Kpi
          icon={Umbrella}
          label="Wet days with sensitive work this week"
          value={atRisk.length}
          tone={atRisk.length ? 'warn' : undefined}
          foot={atRisk.length ? 'Plan around the rain below' : 'Nothing weather-sensitive on wet days'}
        />
      </KpiStrip>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="7-day forecast">
          {w.isPending ? (
            <Skeleton />
          ) : !w.data?.days.length ? (
            <Empty title="No forecast for this site. It needs a location, and the weather service has to answer." />
          ) : (
            <ul className="grid auto-cols-[minmax(4.75rem,1fr)] grid-flow-col gap-2 overflow-x-auto pb-1 text-center text-xs">
              {w.data.days.slice(0, 7).map((d) => (
                <li
                  key={d.date}
                  className={`relative overflow-hidden rounded-md border p-2.5 ${d.risk ? 'border-warn/50 bg-warn/10' : 'border-line bg-surface-sunken/60'}`}
                >
                  {/* Chance of rain fills the tile from the bottom. */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 bg-info/12"
                    style={{ height: `${d.rainChancePct ?? 0}%` }}
                  />
                  <div className="label-mono relative text-fg-secondary">
                    {new Date(`${d.date}T00:00:00`).toLocaleDateString('en-KE', { weekday: 'short' })}
                  </div>
                  <div className="relative mt-2 font-heading text-lg leading-none font-bold tabular">
                    {d.rainMm === null ? '—' : `${num(d.rainMm)} mm`}
                  </div>
                  <div className="value-mono relative mt-1.5 text-[11px] text-fg-muted">
                    {d.rainChancePct === null ? '' : `${d.rainChancePct}% · `}
                    {d.maxTempC === null ? '' : `${num(d.maxTempC, 0)}°`}
                  </div>
                  {d.risk && (
                    <div className="label-mono relative mt-1.5 text-[10px] text-warn-text">Rain risk</div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {w.data?.stale && w.data.days.length > 0 && (
            <p className="mt-2 text-xs text-fg-muted">
              Last known forecast{w.data.fetchedAt ? ` from ${day(w.data.fetchedAt)}` : ''}; the weather
              service did not answer.
            </p>
          )}
          {w.data?.warnings.map((m) => (
            <p key={m} className="mt-2 text-sm font-semibold">
              {m}
            </p>
          ))}
          {atRisk.length > 0 && (
            <div className="mt-3 text-sm">
              <p className="font-semibold">Plan around rain:</p>
              {atRisk.map((d) => (
                <p key={d.date}>
                  {day(d.date)}: {d.sensitiveActivities.join(', ')}
                </p>
              ))}
            </div>
          )}
        </Card>
        <Card title="Lost days">
          <Table
            rows={lost.data?.days ?? []}
            rowKey={(d) => `${d.eventDate}-${d.siteName}`}
            empty={<Empty title="No days lost to weather in the last 90 days." />}
            columns={[
              { key: 'eventDate', label: 'Date', render: (d) => day(d.eventDate) },
              { key: 'siteName', label: 'Site' },
              {
                key: 'hoursLost',
                label: 'Hours lost',
                align: 'right',
                render: (d) => (d.workStopped ? 'Whole day' : num(d.hoursLost)),
              },
              { key: 'reason', label: 'Reason' },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
