import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchPortfolio, type Portfolio, type ProjectCard } from '../api/portfolio';
import { Card, day, Empty, ErrorNote, FlagBadge, kes, num, PageHeader, Stat } from '../../../lib/ui';
import { AttentionDonut } from './AttentionDonut';

/** Owner portfolio: projects ranked by what needs attention; every number links to its records. */
export function PortfolioPage() {
  const q = useQuery({ queryKey: ['portfolio'], queryFn: fetchPortfolio });
  const header = (
    <PageHeader
      title="Portfolio"
      subtitle="Every active project, the one that needs you most first."
      actions={
        q.isFetching && !q.isPending ? (
          <span role="status" className="text-sm text-fg-muted">
            Updating…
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
    <div className="space-y-6">
      {header}
      <Card title="Needs my attention">
        {attention.length === 0 ? (
          <p className="text-sm text-fg-muted">
            Nothing is waiting for you. Approvals, overdue issues and safety actions appear here.
          </p>
        ) : (
          <AttentionDonut items={attention} />
        )}
      </Card>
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
        <div className="grid gap-4 lg:grid-cols-2">
          {projects.map((p) => (
            <ProjectTile key={p.id} p={p} />
          ))}
        </div>
      )}
      {money && money.length > 0 && (
        <Card title="Money: budget, committed and spent">
          <MoneySummary money={money} />
          <div className="h-64" aria-hidden="true">
            <ResponsiveContainer>
              <BarChart data={money.map((m) => ({ ...m, category: m.category.replace('_', ' ') }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                <XAxis dataKey="category" stroke="var(--color-fg-muted)" />
                <YAxis
                  tickFormatter={(v: number) => compact.format(v)}
                  stroke="var(--color-fg-muted)"
                  width={48}
                />
                <Tooltip formatter={(v) => kes(Number(v))} />
                <Legend />
                <Bar dataKey="budgetKes" name="Budget" fill="var(--color-charcoal-300)" />
                <Bar dataKey="committedKes" name="Committed" fill="var(--color-charcoal-600)" />
                <Bar dataKey="spentKes" name="Spent" fill="var(--color-orange-500)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <MoneyTable money={money} />
        </Card>
      )}
    </div>
  );
}

// Axis ticks: "850K", "1.2M", so small budgets do not all read "0M".
const compact = new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: 1 });
type Money = NonNullable<Portfolio['money']>;

/** The sentence an owner reads first; the chart is the detail. */
function MoneySummary({ money }: { money: Money }) {
  const sum = (k: 'budgetKes' | 'committedKes' | 'spentKes') => money.reduce((t, m) => t + m[k], 0);
  const budget = sum('budgetKes');
  const spent = sum('spentKes');
  const committed = sum('committedKes');
  return (
    <p className="mb-3 text-sm text-fg-muted">
      <b className="tabular text-fg">{kes(spent)}</b> spent
      {budget > 0 && (
        <>
          {' '}
          of a <span className="tabular">{kes(budget)}</span> budget ({num((spent / budget) * 100, 0)}%)
        </>
      )}
      , and <span className="tabular">{kes(committed)}</span> more committed on orders not yet paid. Spent and
      committed come from cost entries, not typed totals.
    </p>
  );
}

/** Screen readers get the figures as a table instead of the chart. */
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
  const block = 'animate-pulse rounded-md bg-surface-sunken motion-reduce:animate-none';
  return (
    <div role="status" aria-label="Loading the portfolio" className="space-y-6">
      <div className={`${block} h-28`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`${block} h-56`} />
        <div className={`${block} h-56`} />
      </div>
      <div className={`${block} h-72`} />
    </div>
  );
}

function ProjectTile({ p }: { p: ProjectCard }) {
  const gap = p.plannedPct - p.actualPct;
  const pace =
    p.actualPct === 0 && p.plannedPct === 0
      ? 'Work has not started'
      : gap > 0
        ? `${num(gap)} points behind plan`
        : gap < 0
          ? `${num(-gap)} points ahead of plan`
          : 'On plan';
  // Nothing planned or done yet is grey "Not started", not a green "On track" (blueprint 18.1).
  const flag = p.blocked
    ? 'blocked'
    : gap > 15
      ? 'delayed'
      : gap >= 5
        ? 'at_risk'
        : p.actualPct === 0 && p.plannedPct === 0
          ? 'not_started'
          : 'on_track';
  return (
    <Card
      title={
        <Link to={`/projects/${p.id}`} className="hover:underline">
          {p.name}
        </Link>
      }
      actions={<FlagBadge flag={flag} />}
      className={flag === 'blocked' ? 'blocked-edge' : ''}
    >
      <div className="mb-3">
        <div className="flex justify-between text-sm">
          <span>
            Actual <b className="tabular">{num(p.actualPct)}%</b>
          </span>
          <span className="text-fg-muted">
            Planned <span className="tabular">{num(p.plannedPct)}%</span>
          </span>
        </div>
        <p className="mt-0.5 text-xs text-fg-muted">
          {pace}
          {p.endDate && <> · due {day(p.endDate)}</>}
        </p>
        <div
          className="relative mt-1 h-3 rounded-sm bg-surface-sunken"
          role="progressbar"
          aria-valuenow={p.actualPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Actual progress"
        >
          <div
            className="h-3 origin-left animate-grow-x rounded-sm bg-charcoal-700 dark:bg-charcoal-300"
            style={{ width: `${Math.min(100, p.actualPct)}%` }}
          />
          <div
            className="absolute inset-y-[-3px] w-0.5 animate-settle bg-orange-500"
            style={{ left: `${Math.min(100, p.plannedPct)}%` }}
            title="Planned today"
          />
        </div>
      </div>
      {/* Sized by the card, not the screen: two cards side by side are narrow even on a wide screen. */}
      <div className="@container">
        <div className="grid grid-cols-3 gap-1 @xl:grid-cols-6">
          <Stat
            label="Delayed"
            value={p.delayed}
            to={`/planning?project=${p.id}`}
            tone={p.delayed ? 'bad' : undefined}
          />
          <Stat label="At risk" value={p.atRisk} to={`/planning?project=${p.id}`} />
          <Stat
            label="Open incidents"
            value={p.openIncidents}
            to="/safety"
            tone={p.openIncidents ? 'bad' : undefined}
          />
          <Stat
            label="High issues"
            value={p.criticalIssues ?? '—'}
            to="/issues"
            tone={p.criticalIssues ? 'bad' : undefined}
            hint={p.criticalIssues === null ? 'Your role cannot see issues' : undefined}
          />
          <Stat label="Lost days (30d)" value={p.lostDays30d} to="/weather" />
          <Stat
            label={p.missingLogsToday ? 'Sites without a log today' : 'All logs in today'}
            value={p.missingLogsToday || '✓'}
            to="/logs"
          />
        </div>
      </div>
      {p.budgetKes !== null && (
        <p className="mt-3 border-t border-line pt-2 text-sm text-fg-muted">
          {p.spentKes === null ? (
            <>
              Budget <b className="tabular text-fg">{kes(p.budgetKes)}</b>
            </>
          ) : (
            <>
              Spent <b className="tabular text-fg">{kes(p.spentKes)}</b> of {kes(p.budgetKes)} · committed{' '}
              {kes(p.committedKes)}
            </>
          )}
        </p>
      )}
    </Card>
  );
}
