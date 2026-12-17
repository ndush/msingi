import { Logo } from '@msingi/ui';
import { ChevronRight, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useT } from '../../../lib/i18n';
import { useSession } from '../../auth';
import { ErrorBoundary } from './ErrorBoundary';
import { NAV, useNav } from './nav';
import { NotificationBell } from './NotificationBell';
import { SearchPalette } from './SearchPalette';
import { UserBadge } from './UserBadge';

function useDarkMode(): [boolean, () => void] {
  // main.tsx already applied the stored choice, or the device's, before the first paint.
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () =>
    setDark((d) => {
      document.documentElement.classList.toggle('dark', !d);
      localStorage.setItem('msingi-theme', d ? 'light' : 'dark');
      return !d;
    });
  return [dark, toggle];
}

/** The nav entry a path belongs to: its own page, or the list a detail page sits under (/logs/123 → Daily logs). */
const entryFor = (path: string) =>
  NAV.find((n) => (n.to === '/' ? path === '/' : path === n.to || path.startsWith(`${n.to}/`)));

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const nav = useNav();
  const groups = [...new Set(nav.map((n) => n.group))].filter((g) => g !== null);
  const link = ({ to, key, Icon }: (typeof nav)[number]) => (
    <li key={to}>
      <NavLink
        to={to}
        end={to === '/'}
        onClick={onNavigate}
        className={({ isActive }) =>
          `group relative flex min-h-9 items-center gap-3 rounded-md px-3 text-[13.5px] ${isActive ? 'bg-rail-active font-semibold text-rail-fg' : 'text-rail-muted hover:bg-rail-hover hover:text-rail-fg'}`
        }
      >
        {({ isActive }) => (
          <>
            {/* The active page carries the beam: a short orange slash at the rail edge. */}
            <span
              aria-hidden="true"
              className={`absolute top-2 bottom-2 -left-3 w-[3px] -skew-x-[20deg] rounded-[1px] bg-signal transition-opacity ${isActive ? 'opacity-100' : 'opacity-0'}`}
            />
            <Icon
              size={17}
              strokeWidth={isActive ? 2.2 : 1.8}
              aria-hidden="true"
              className={isActive ? 'text-signal' : ''}
            />
            {t(key)}
          </>
        )}
      </NavLink>
    </li>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3">
      {groups.map((g) => (
        <Fragment key={g}>
          <p className="label-mono px-3 pt-5 pb-2 text-[10px] text-rail-muted/80">{t(g)}</p>
          <ul className="space-y-0.5">{nav.filter((n) => n.group === g).map(link)}</ul>
        </Fragment>
      ))}
      <ul className="mt-auto space-y-0.5 pt-5">{nav.filter((n) => n.group === null).map(link)}</ul>
    </div>
  );
}

function Rail({ onNavigate, closeButton }: { onNavigate?: () => void; closeButton?: ReactNode }) {
  const signOut = useSession((s) => s.signOut);
  const qc = useQueryClient();
  return (
    <>
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-rail-line px-5">
        <span className="flex items-center gap-3">
          <Logo variant="mark" tone="onDark" className="h-7" />
          <Logo variant="wordmark" tone="onDark" className="h-3.5" />
        </span>
        {closeButton}
      </div>
      <NavList onNavigate={onNavigate} />
      <div className="flex shrink-0 items-center gap-2 border-t border-rail-line p-3 pl-4">
        <UserBadge inSidebar />
        {/* Drop the cache: the next person in this tab must not see the last one's role or data. */}
        <button
          type="button"
          onClick={() => void signOut().then(() => qc.clear())}
          aria-label="Sign out"
          title="Sign out"
          className="grid size-9 shrink-0 place-items-center rounded-md text-rail-muted hover:bg-rail-hover hover:text-rail-fg"
        >
          <LogOut size={17} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

export function AppShell() {
  const { pathname } = useLocation();
  const t = useT();
  const [dark, toggleDark] = useDarkMode();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [pathname]);
  const closeRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);
  // A route change moves focus to the new page, so keyboard and screen-reader users start at its top.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    closeRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [menuOpen]);
  const here = entryFor(pathname);
  const isDetail = !!here && pathname !== here.to;
  return (
    <div className="flex min-h-screen bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-[var(--shadow-2)]"
      >
        Skip to content
      </a>
      <nav
        aria-label="Main"
        className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-rail-line bg-rail lg:flex"
      >
        <Rail />
      </nav>
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-[var(--msingi-overlay)]"
            onClick={() => setMenuOpen(false)}
          />
          <nav
            aria-label="Main"
            className="drawer-in relative flex h-full w-72 max-w-[85vw] flex-col bg-rail shadow-[var(--shadow-3)]"
          >
            <Rail
              onNavigate={() => setMenuOpen(false)}
              closeButton={
                <button
                  type="button"
                  ref={closeRef}
                  aria-label="Close menu"
                  onClick={() => setMenuOpen(false)}
                  className="grid size-9 place-items-center rounded-md text-rail-muted hover:bg-rail-hover hover:text-rail-fg"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              }
            />
          </nav>
        </div>
      )}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div aria-hidden="true" className="ambient" />
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-canvas/85 px-3 backdrop-blur-md sm:px-6">
          <button
            type="button"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
            className="grid size-10 place-items-center rounded-md text-fg-secondary hover:bg-hover lg:hidden"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <Logo variant="mark" tone={dark ? 'onDark' : 'onLight'} className="h-6 sm:hidden" />
          {/* Where am I: the rail group, then the page, then "Detail" under a list. */}
          {here && (
            <ol aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
              {here.group && (
                <li className="label-mono flex items-center gap-1.5 text-fg-muted">
                  {t(here.group)}
                  <ChevronRight size={13} aria-hidden="true" className="text-fg-faint" />
                </li>
              )}
              <li
                className={`truncate font-semibold ${isDetail ? 'text-fg-secondary' : ''}`}
                aria-current={isDetail ? undefined : 'page'}
              >
                {t(here.key)}
              </li>
              {isDetail && (
                <li className="flex items-center gap-1.5 font-semibold" aria-current="page">
                  <ChevronRight size={13} aria-hidden="true" className="text-fg-faint" />
                  Detail
                </li>
              )}
            </ol>
          )}
          <div className="ml-auto flex items-center gap-1">
            <SearchPalette />
            <NotificationBell />
            <button
              type="button"
              onClick={toggleDark}
              aria-label={dark ? 'Light theme' : 'Dark theme'}
              title={dark ? 'Light theme' : 'Dark theme'}
              className="grid size-10 place-items-center rounded-md text-fg-secondary hover:bg-hover hover:text-fg"
            >
              {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>
            {/* Below the rail breakpoint, who is signed in shows in the header; the rail footer has it on wide screens. */}
            <span className="hidden border-l border-line pl-2 sm:block lg:hidden">
              <UserBadge />
            </span>
          </div>
        </header>
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="relative z-[1] mx-auto w-full max-w-[1480px] flex-1 px-4 py-6 outline-none sm:px-8 sm:py-8"
        >
          <ErrorBoundary key={pathname}>
            {/* Keyed by the path above, so every page change replays the entrance. */}
            <div className="page-enter">
              <Outlet />
            </div>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
