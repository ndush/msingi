import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchPortfolio, type Portfolio, type ProjectCard } from '../api/portfolio';
import {
  Card,
  compact,
  day,
  Empty,
  ErrorNote,
  kes,
  Kpi,
  KpiStrip,
  num,
  PageHeader,
  SkeletonBlock,
} from '../../../lib/ui';
import { AttentionDonut } from './AttentionDonut';
import { MoneyBars } from '../../../lib/money';
import { ProgrammeGauge } from './ProgrammeGauge';
import { flagOf, ProjectTile, TONE } from './ProjectTile';
import { Building2, ClipboardX, Gauge, Inbox, ShieldAlert, Wallet } from 'lucide-react';

/** Owner portfolio: projects ranked by what needs attention; every number links to its records. */
export function PortfolioPage() {
  const q = useQuery({ queryKey: ['portfolio'], queryFn: fetchPortfolio });
  const header = (
    <PageHeader
      eyebrow={
        q.data
          ? `${q.data.projects.length} active ${q.data.projects.length === 1 ? 'project' : 'projects'} · ${day(new Date().toISOString())}`
          : undefined
      }
      title="Portfolio"
      subtitle="Every active project, the one that needs you most first."
      actions={
        q.isFetching && !q.isPending ? (
          <span role="status" className="label-mono flex items-center gap-2 text-fg-muted">
            <span
              aria-hidden="true"
              className="size-1.5 animate-pulse rounded-full bg-signal motion-reduce:animate-none"
            />
            Updating
          </span>
        ) : undefined
      }
    />
  );
  if (q.isPending)
    return (
      <>
        {header}
        <PortfolioSkeleton />
      </>
    );
  if (q.error)
    return (
      <>
        {header}
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      </>
    );
  const { projects, attention, money } = q.data;
  return (
    <div>
      {header}
      {projects.length > 0 && <Headline projects={projects} attention={attention} />}
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        {projects.length > 0 && <ProgrammePanel projects={projects} />}
        <Card
          title="Needs my attention"
          meta={attention.length ? `${attention.length} queues` : undefined}
          tone={attention.some((a) => a.kind === 'incidents') ? 'alert' : undefined}
          className="xl:self-stretch"
        >
          {attention.length === 0 ? (
            <p className="text-sm text-fg-muted">
              Nothing is waiting for you. Approvals, overdue issues and safety actions appear here.
            </p>
          ) : (
            <AttentionDonut items={attention} />
          )}
        </Card>
      </div>
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-labelledby="projects-heading" className="min-w-0">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 id="projects-heading" className="font-heading text-lg font-semibold">
              Projects
            </h2>
            {projects.length > 1 && <span className="label-mono text-fg-muted">Ranked by attention</span>}
          </div>
          {projects.length === 0 ? (
            <Empty
              title="No active projects."
              next={
                <Link to="/projects" className="underline">
                  Create the first project
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 2xl:grid-cols-2">
              {projects.map((p, i) => (
                <ProjectTile key={p.id} p={p} rank={i + 1} />
              ))}
            </div>
          )}
        </section>
        {money && money.length > 0 && (
          <Card title="Money" meta="Budget · committed · spent" className="xl:sticky xl:top-24">
            <MoneySummary money={money} />
            <MoneyBars money={money} />
            <MoneyTable money={money} />
          </Card>
        )}
      </div>
    </div>
  );
}

type Money = NonNullable<Portfolio['money']>;
const sumOf = <T,>(rows: T[], pick: (r: T) => number | null) => rows.reduce((t, r) => t + (pick(r) ?? 0), 0);

/** The figures an owner reads first, each one computed from the cards below and linked to its records. */
function Headline({ projects, attention }: { projects: ProjectCard[]; attention: Portfolio['attention'] }) {
  const behind = projects.filter((p) => ['delayed', 'at_risk', 'blocked'].includes(flagOf(p))).length;
  const waiting = sumOf(attention, (a) => a.count);
  const incidents = sumOf(projects, (p) => p.openIncidents);
  const missing = sumOf(projects, (p) => p.missingLogsToday);
  const budget = sumOf(projects, (p) => p.budgetKes);
  const readable = projects.filter((p) => p.spentKes !== null);
  const spent = sumOf(readable, (p) => p.spentKes);
  const avg = (k: 'actualPct' | 'plannedPct') => sumOf(projects, (p) => p[k]) / projects.length;
  return (
    <KpiStrip className="xl:grid-cols-6">
      <Kpi
        icon={Building2}
        label="Active projects"
        value={projects.length}
        foot={
          behind ? <span className="font-semibold text-warn-text">{behind} behind plan</span> : 'All on plan'
        }
      />
      <Kpi
        icon={Gauge}
        label="Average progress"
        value={num(avg('actualPct'))}
        meter={{ value: avg('actualPct'), max: 100 }}
        unit="%"
        foot={
          <>
            Planned by today <span className="value-mono">{num(avg('plannedPct'))}%</span>
          </>
        }
      />
      <Kpi
        icon={Inbox}
        label="Waiting for you"
        value={waiting}
        to={attention[0]?.link}
        foot={waiting ? attention.map((a) => `${a.count} ${a.kind}`).join(' · ') : 'Nothing waiting'}
        tone={waiting ? 'warn' : undefined}
      />
      <Kpi
        icon={ShieldAlert}
        label="Open incidents"
        value={incidents}
        to="/safety"
        foot="Across every site"
        tone={incidents ? 'bad' : undefined}
      />
      <Kpi
        icon={ClipboardX}
        label="Missing logs"
        value={missing}
        to="/logs"
        foot={
          missing
            ? `${missing} ${missing === 1 ? 'site has' : 'sites have'} not logged today`
            : 'Every site has logged today'
        }
        tone={missing ? 'warn' : 'ok'}
      />
      {readable.length > 0 ? (
        <Kpi
          icon={Wallet}
          label="Spent"
          value={compact.format(spent)}
          meter={{ value: spent, max: budget }}
          unit="KES"
          foot={
            budget > 0 ? (
              <>
                of <span className="value-mono">{compact.format(budget)}</span> budget ·{' '}
                {num((spent / budget) * 100, 0)}%
              </>
            ) : (
              'No budget set'
            )
          }
          hint={kes(spent)}
        />
      ) : (
        <Kpi
          icon={Wallet}
          label="Budget"
          value={budget > 0 ? compact.format(budget) : '—'}
          unit={budget > 0 ? 'KES' : undefined}
          foot="Your role cannot see spending"
        />
      )}
    </KpiStrip>
  );
}

/** Programme today: the portfolio dial beside one level staff per project, worst first. */
function ProgrammePanel({ projects }: { projects: ProjectCard[] }) {
  const avg = (pick: (p: ProjectCard) => number) => sumOf(projects, pick) / projects.length;
  return (
    <Card title="Programme today" meta="Actual against plan">
      <div className="grid items-center gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
        <ProgrammeGauge
          gap={avg((p) => p.plannedPct - p.actualPct)}
          actual={avg((p) => p.actualPct)}
          planned={avg((p) => p.plannedPct)}
        />
        <ul className="grid gap-5">
          {projects.map((p) => {
            const flag = flagOf(p);
            const tone = TONE[flag];
            const gap = p.plannedPct - p.actualPct;
            const actual = Math.min(100, p.actualPct);
            const plan = Math.min(100, p.plannedPct);
            return (
              <li key={p.id}>
                <Link to={`/projects/${p.id}`} className="group block rounded-md">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold group-hover:text-accent-text">
                        {p.name}
                      </span>
                      <span className="label-mono text-[10px] text-fg-muted">
                        {p.endDate ? `Due ${day(p.endDate)}` : 'No end date'}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="value-mono text-[13px]">
                        <span className="font-semibold text-fg">{num(p.actualPct)}%</span>
                        <span className="text-fg-faint"> / {num(p.plannedPct)}%</span>
                      </span>
                      <span
                        className="value-mono rounded-sm border px-1.5 py-0.5 text-[10.5px] font-semibold"
                        style={{
                          color: tone,
                          borderColor: `color-mix(in oklab, ${tone} 45%, transparent)`,
                          background: `color-mix(in oklab, ${tone} 10%, transparent)`,
                        }}
                      >
                        {gap > 0 ? `−${num(gap)}` : gap < 0 ? `+${num(-gap)}` : '±0'} pts
                      </span>
                    </span>
                  </div>
                  <div className="relative h-2.5">
                    <div className="level-ticks absolute inset-0 overflow-hidden rounded-full bg-grid">
                      <div
                        className="h-full origin-left animate-grow-x rounded-full"
                        style={{
                          width: `${actual}%`,
                          background: `linear-gradient(90deg, color-mix(in oklab, ${tone} 25%, transparent), ${tone})`,
                          boxShadow: actual > 0 ? `0 0 12px -2px ${tone}` : undefined,
                        }}
                      />
                    </div>
                    {/* Plan flag: where the programme says this project should be today. */}
                    <div
                      className="absolute -top-1.5 -bottom-1.5 animate-settle"
                      style={{ left: `calc(${plan}% - 1px)` }}
                    >
                      <div className="h-full w-0.5 rounded-full bg-signal shadow-[0_0_8px_var(--color-signal)]" />
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="label-mono mt-6 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-[10px] text-fg-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-ok" />
          On plan &lt; 5 pts
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-warn" />
          At risk 5–15
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-danger" />
          Delayed &gt; 15 (redline)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-0.5 bg-signal" />
          Plan today
        </span>
      </p>
    </Card>
  );
}

/** The sentence an owner reads first; the bars are the detail. */
function MoneySummary({ money }: { money: Money }) {
  const budget = sumOf(money, (m) => m.budgetKes);
  const spent = sumOf(money, (m) => m.spentKes);
  const committed = sumOf(money, (m) => m.committedKes);
  return (
    <p className="mb-5 text-sm leading-relaxed text-fg-secondary">
      <b className="value-mono font-semibold text-fg">{kes(spent)}</b> spent
      {budget > 0 && (
        <>
          {' '}
          of a <span className="value-mono">{kes(budget)}</span> budget ({num((spent / budget) * 100, 0)}%)
        </>
      )}
      , and <span className="value-mono">{kes(committed)}</span> more committed on orders not yet paid.{' '}
      <span className="text-fg-muted">Spent and committed come from cost entries, not typed totals.</span>
    </p>
  );
}

/** Screen readers get the figures as a table instead of the bars. */
function MoneyTable({ money }: { money: Money }) {
  return (
    // The wrapper, not the table, is sr-only: a table ignores the 1px box and widens the page on phones.
    <div className="sr-only">
      <table>
        <caption>Budget, committed and spent by category</caption>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">Budget</th>
            <th scope="col">Committed</th>
            <th scope="col">Spent</th>
          </tr>
        </thead>
        <tbody>
          {money.map((m) => (
            <tr key={m.category}>
              <th scope="row">{m.category.replace('_', ' ')}</th>
              <td>{kes(m.budgetKes)}</td>
              <td>{kes(m.committedKes)}</td>
              <td>{kes(m.spentKes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Mirrors the loaded layout so nothing jumps when data arrives. */
function PortfolioSkeleton() {
  return (
    <div role="status" aria-label="Loading the portfolio">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonBlock key={i} className="h-[122px] rounded-lg" />
        ))}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <SkeletonBlock className="h-80 rounded-lg" />
        <SkeletonBlock className="h-80 rounded-lg" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid gap-4">
          <SkeletonBlock className="h-60 rounded-lg" />
          <SkeletonBlock className="h-60 rounded-lg" />
        </div>
        <div className="grid content-start gap-6">
          <SkeletonBlock className="h-56 rounded-lg" />
          <SkeletonBlock className="h-72 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
