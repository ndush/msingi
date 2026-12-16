import { springPortfolio, springPortfolioCard } from '@msingi/shared';
import { api } from '../../../lib/api';
import { daysAgo, todayIso } from '../../../lib/ui';

type Row = Record<string, unknown>;
/** A figure the caller's role may not read (403) is null, shown as a dash, never zero. */
export type ProjectCard = Omit<ReturnType<typeof springPortfolioCard>, 'criticalIssues' | 'spentKes' | 'committedKes'> & { criticalIssues: number | null; spentKes: number | null; committedKes: number | null };
type Money = { category: string; budgetKes: number; committedKes: number; spentKes: number };
export interface Portfolio {
  projects: ProjectCard[];
  attention: { kind: string; label: string; count: number; link: string }[];
  money: Money[] | null;
}

const orNull = <T,>(p: Promise<T>) => p.catch(() => null);

/**
 * One project's card from its own rows. Spring's GET /dashboard/portfolio has the counts but no planned % or
 * per-site log check, which the card needs.
 * ponytail: several requests per project and site; ask Spring for plannedPct and missingLogsToday on ProjectSummary.
 */
async function springProject(project: Row, today: string) {
  const id = String(project.id);
  const [progress, activities, sites, lost, issues, costs] = await Promise.all([
    api<Row>(`/projects/${id}/progress`),
    api<Row[]>(`/projects/${id}/activities`),
    api<Row[]>(`/projects/${id}/sites`),
    api<Row>(`/projects/${id}/lost-days?from=${daysAgo(30)}&to=${today}`),
    orNull(api<Row[]>(`/issues?projectId=${id}`)),
    orNull(api<{ committedKes?: number; spentKes?: number; categories?: Money[] }>(`/projects/${id}/costs`)),
  ]);
  const siteIds = sites.map((s) => String(s.id));
  const perSite = await Promise.all(
    siteIds.map(async (siteId) => {
      const [logs, incidents] = await Promise.all([api<Row[]>(`/sites/${siteId}/logs`), api<Row[]>(`/sites/${siteId}/incidents`)]);
      return { logs: logs.map((l) => ({ ...l, siteId })), incidents };
    }),
  );
  const open = (issues ?? []).filter((i) => !['RESOLVED', 'CLOSED'].includes(String(i.status)));
  const card = springPortfolioCard({
    project,
    progressPct: Number(progress.progressPct ?? 0),
    activities,
    siteIds,
    logs: perSite.flatMap((s) => s.logs),
    incidents: perSite.flatMap((s) => s.incidents),
    lostDays30d: Number(lost.lostDays ?? 0),
    today,
    highIssues: open.filter((i) => ['HIGH', 'CRITICAL'].includes(String(i.severity))).length,
    costs: costs ?? {},
  });
  return { card: { ...card, ...(issues ? {} : { criticalIssues: null }), ...(costs ? {} : { spentKes: null, committedKes: null }) } as ProjectCard, money: costs?.categories ?? [] };
}

export async function fetchPortfolio(): Promise<Portfolio> {
  const today = todayIso();
  const projects = (await api<Row[]>('/projects')).filter((p) => !['CLOSED', 'CANCELLED'].includes(String(p.status)));
  const rows = await Promise.all(projects.map((p) => springProject(p, today)));
  const portfolio = springPortfolio(rows.map((r) => r.card) as ReturnType<typeof springPortfolioCard>[]);
  // Money by category, summed over the projects whose costs this role may read.
  const money = new Map<string, Money>();
  for (const m of rows.flatMap((r) => r.money)) {
    const t = money.get(m.category) ?? { category: m.category.toLowerCase(), budgetKes: 0, committedKes: 0, spentKes: 0 };
    money.set(m.category, { ...t, budgetKes: t.budgetKes + Number(m.budgetKes ?? 0), committedKes: t.committedKes + Number(m.committedKes ?? 0), spentKes: t.spentKes + Number(m.spentKes ?? 0) });
  }
  const highIssues = rows.reduce((n, r) => n + (r.card.criticalIssues ?? 0), 0);
  return {
    ...portfolio,
    attention: [...portfolio.attention, ...(highIssues ? [{ kind: 'issues', label: 'High or critical issues open', count: highIssues, link: '/issues' }] : [])],
    money: money.size ? [...money.values()] : null,
  };
}
