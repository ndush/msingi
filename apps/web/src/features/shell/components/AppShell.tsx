import { Button, Logo } from '@msingi/ui';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useT } from '../../../lib/i18n';
import { useSession } from '../../auth';
import { ErrorBoundary } from './ErrorBoundary';
import { useNav } from './nav';
import { NotificationBell } from './NotificationBell';
import { SearchPalette } from './SearchPalette';
import { SiteBackdrop } from './SiteBackdrop';
import { UserBadge } from './UserBadge';


function useDarkMode(): [boolean, () => void] {
  const [dark, setDark] = useState(() => localStorage.getItem('msingi-theme') === 'dark');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('msingi-theme', dark ? 'dark' : 'light');
  }, [dark]);
  return [dark, () => setDark((d) => !d)];
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const nav = useNav();
  return (
    <ul className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
      {nav.map(({ to, key, Icon }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors ${isActive ? 'bg-charcoal-800 font-semibold text-white shadow-[inset_3px_0_0_var(--color-orange-500)]' : 'text-charcoal-200 hover:bg-charcoal-800/70 hover:text-white'}`
            }
          >
            <Icon size={18} aria-hidden="true" />
            {t(key)}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

export function AppShell() {
  const { pathname } = useLocation();
  const signOut = useSession((s) => s.signOut);
  const qc = useQueryClient();
  const [dark, toggleDark] = useDarkMode();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [pathname]);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    closeRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [menuOpen]);
  return (
    <div className="site-canvas flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-surface focus:p-2">
        Skip to content
      </a>
      <SiteBackdrop />
      <nav aria-label="Main" className="sidebar-glow sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-charcoal-900 text-charcoal-100 lg:flex">
        <UserBadge inSidebar />
        <div aria-hidden="true" className="beam-rule mx-5 mb-3" />
        <NavList />
      </nav>
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-charcoal-950/50" onClick={() => setMenuOpen(false)} />
          <nav aria-label="Main" className="sidebar-glow drawer-in relative flex h-full w-72 max-w-[85vw] flex-col bg-charcoal-900 text-charcoal-100 shadow-xl">
            <div className="flex items-center justify-between pr-3">
              <UserBadge inSidebar />
              <button type="button" ref={closeRef} aria-label="Close menu" onClick={() => setMenuOpen(false)} className="grid size-10 place-items-center rounded-md hover:bg-charcoal-800">
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div aria-hidden="true" className="beam-rule mx-5 mb-3" />
            <NavList onNavigate={() => setMenuOpen(false)} />
          </nav>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-surface/90 px-3 backdrop-blur sm:px-6">
          <button type="button" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className="grid size-10 place-items-center rounded-md hover:bg-surface-sunken lg:hidden">
            <Menu size={20} aria-hidden="true" />
          </button>
          {/* On wide screens the mark sits in the sidebar circle; here only when the sidebar is hidden. */}
          <Logo variant="mark" tone={dark ? 'onDark' : 'onLight'} className="h-7 lg:hidden" />
          <div className="ml-auto flex items-center gap-1">
            <SearchPalette />
            <NotificationBell />
            <Button variant="ghost" onClick={toggleDark} aria-label={dark ? 'Light theme' : 'Dark theme'} icon={dark ? <Sun size={18} /> : <Moon size={18} />}>
              <span className="hidden whitespace-nowrap xl:inline">{dark ? 'Light' : 'Dark'}</span>
            </Button>
            {/* Phones: who is signed in shows at the top of the menu instead; the header has no room. */}
            <span className="hidden sm:block lg:hidden"><UserBadge /></span>
            {/* Drop the cache: the next person in this tab must not see the last one's role or data. */}
            <Button variant="ghost" onClick={() => void signOut().then(() => qc.clear())} aria-label="Sign out" icon={<LogOut size={18} />}>
              <span className="hidden whitespace-nowrap md:inline">Sign out</span>
            </Button>
          </div>
        </header>
        <main id="main" className="relative z-[1] mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 sm:py-6">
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
