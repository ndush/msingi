import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { LoginPage, MfaEnrolPage, useSession } from '../features/auth';
import { AppShell } from '../features/shell';

/** Every page is its own chunk so the first load on 3G stays small. */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

const PortfolioPage = page(() => import('../features/portfolio'), 'PortfolioPage');
const ProjectsPage = page(() => import('../features/projects'), 'ProjectsPage');
const ProjectPage = page(() => import('../features/projects'), 'ProjectPage');
const PlanningPage = page(() => import('../features/planning'), 'PlanningPage');
const LogsPage = page(() => import('../features/logs'), 'LogsPage');
const LogPage = page(() => import('../features/logs'), 'LogPage');
const LabourPage = page(() => import('../features/labour'), 'LabourPage');
const MaterialsPage = page(() => import('../features/materials'), 'MaterialsPage');
const WeatherPage = page(() => import('../features/weather'), 'WeatherPage');
const SafetyPage = page(() => import('../features/safety'), 'SafetyPage');
const IssuesPage = page(() => import('../features/issues'), 'IssuesPage');
const QualityPage = page(() => import('../features/quality'), 'QualityPage');
const CostsPage = page(() => import('../features/costs'), 'CostsPage');
const DocumentsPage = page(() => import('../features/documents'), 'DocumentsPage');
const ReportsPage = page(() => import('../features/reports'), 'ReportsPage');
const SettingsPage = page(() => import('../features/settings'), 'SettingsPage');

const ROUTES: [string, ComponentType][] = [
  ['projects', ProjectsPage],
  ['projects/:id', ProjectPage],
  ['planning', PlanningPage],
  ['logs', LogsPage],
  ['logs/:id', LogPage],
  ['labour', LabourPage],
  ['materials', MaterialsPage],
  ['weather', WeatherPage],
  ['safety', SafetyPage],
  ['issues', IssuesPage],
  ['quality', QualityPage],
  ['costs', CostsPage],
  ['documents', DocumentsPage],
  ['reports', ReportsPage],
  ['settings', SettingsPage],
];

export function App() {
  const { status, restore } = useSession();
  useEffect(() => {
    void restore();
  }, [restore]);

  if (status === 'unknown')
    return <div className="beam-loader fixed inset-x-0 top-0 z-50" role="progressbar" aria-label="Loading" />;
  if (status === 'signedOut') return <LoginPage />;
  if (status === 'mfaEnrol') return <MfaEnrolPage />;
  return (
    <BrowserRouter>
      <Suspense
        fallback={
          <div className="beam-loader fixed inset-x-0 top-0 z-50" role="progressbar" aria-label="Loading" />
        }
      >
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<PortfolioPage />} />
            {ROUTES.map(([path, Page]) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
            <Route
              path="*"
              element={
                <div className="panel relative mx-auto mt-16 max-w-lg overflow-hidden rounded-xl border border-line p-8 text-center shadow-[var(--shadow-2)]">
                  <div className="site-tape absolute inset-x-0 top-0" aria-hidden="true" />
                  <p className="font-heading text-6xl leading-none font-bold text-fg-faint">404</p>
                  <h1 className="mt-3 text-2xl">This page does not exist</h1>
                  <p className="mt-2 text-fg-muted">The link may be old, or the page was moved.</p>
                  <Link
                    to="/"
                    className="mt-6 inline-flex min-h-10 items-center rounded-md bg-action px-4 text-sm font-semibold text-on-action hover:bg-action-hover"
                  >
                    Go to portfolio
                  </Link>
                </div>
              }
            />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
