import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../../../lib/i18n';
import { useProjects } from '../../../lib/scope';
import { fetchWorkers } from '../../labour/api/workers';
import { useMaterials } from '../../materials';
import { useNav } from './nav';

interface Hit {
  id: string;
  kind: string;
  label: string;
  sub?: string;
  to: string;
}

/** Search across pages, projects, workers and materials (blueprint 18.5). Ctrl+K or ⌘K from anywhere. */
export function SearchPalette() {
  const t = useT();
  const navigate = useNavigate();
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);

  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', ''); // jsdom
    }
    if (!open && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open'); // jsdom
    }
    if (open) input.current?.focus();
  }, [open]);

  // Lists load only once the palette is opened, then come from the cache.
  const projects = useProjects();
  const workers = useQuery({
    queryKey: ['search', 'workers'],
    enabled: open,
    staleTime: 60_000,
    queryFn: () => fetchWorkers(null, ''),
  });
  const materials = useMaterials();
  const nav = useNav();

  const hits = useMemo<Hit[]>(() => {
    const needle = q.trim().toLowerCase();
    const has = (...s: (string | null | undefined)[]) => s.some((x) => x?.toLowerCase().includes(needle));
    const pages = nav
      .filter((n) => has(t(n.key)))
      .map((n) => ({ id: n.to, kind: 'Page', label: t(n.key), to: n.to }));
    if (!needle) return pages;
    // ponytail: filters the first page of each list on the client; move to a server search endpoint past a few hundred rows.
    return [
      ...pages,
      ...(projects.data ?? [])
        .filter((p) => has(p.name))
        .map((p) => ({ id: p.id, kind: 'Project', label: p.name, to: `/projects/${p.id}` })),
      ...(workers.data ?? [])
        .filter((w) => has(w.name, w.trade))
        .map((w) => ({
          id: w.id,
          kind: 'Worker',
          label: w.name,
          sub: w.trade.replace(/_/g, ' '),
          to: `/labour?q=${encodeURIComponent(w.name)}`,
        })),
      ...(materials.data ?? [])
        .filter((m) => has(m.name, m.code))
        .map((m) => ({ id: m.id, kind: 'Material', label: m.name, sub: m.code, to: '/materials' })),
    ].slice(0, 30);
  }, [q, t, nav, projects.data, workers.data, materials.data]);

  const close = () => {
    setOpen(false);
    setQ('');
    setAt(0);
  };
  const go = (h: Hit | undefined) => {
    if (!h) return;
    close();
    navigate(h.to);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAt((i) => Math.min(i + 1, hits.length - 1));
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((i) => Math.max(i - 1, 0));
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      go(hits[at]);
    }
  };
  const loading = open && q.trim() && (workers.isFetching || materials.isFetching);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        className="flex h-10 items-center gap-2.5 rounded-md px-2.5 text-sm text-fg-muted hover:bg-hover hover:text-fg md:mr-2 md:w-72 md:border md:border-line md:bg-surface md:shadow-[var(--shadow-1)] md:hover:border-line-strong md:hover:bg-surface"
      >
        <Search size={17} aria-hidden="true" />
        <span className="hidden flex-1 text-left md:inline">Search projects, workers…</span>
        <kbd className="value-mono hidden rounded-sm border border-line bg-surface-sunken px-1.5 py-0.5 text-[10.5px] text-fg-muted md:inline">
          Ctrl K
        </kbd>
      </button>
      <dialog
        ref={ref}
        aria-label="Search"
        onClose={close}
        className="mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-line-strong bg-surface-raised p-0 text-fg shadow-[var(--shadow-3)]"
      >
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search size={18} aria-hidden="true" className="text-signal" />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={hits[at] ? `hit-${hits[at].kind}-${hits[at].id}` : undefined}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            onKeyDown={onKey}
            placeholder="Projects, workers, materials, pages…"
            className="h-14 flex-1 bg-transparent text-[0.9375rem] outline-none"
          />
          {loading ? (
            <span role="status" className="text-xs text-fg-muted">
              Loading…
            </span>
          ) : null}
          <button
            type="button"
            onClick={close}
            className="value-mono rounded-sm border border-line px-1.5 py-0.5 text-[10.5px] text-fg-muted hover:bg-hover"
            aria-label="Close search"
          >
            Esc
          </button>
        </div>
        {hits.length === 0 && <p className="p-5 text-sm text-fg-muted">Nothing matches “{q}”.</p>}
        <div
          id="search-results"
          role="listbox"
          aria-label="Results"
          className="max-h-[60vh] overflow-y-auto p-2"
        >
          {hits.map((h, i) => (
            <div
              key={`${h.kind}-${h.id}`}
              id={`hit-${h.kind}-${h.id}`}
              role="option"
              aria-selected={i === at}
              onMouseEnter={() => setAt(i)}
              onClick={() => go(h)}
              onKeyDown={onKey}
              tabIndex={-1}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2.5 text-sm ${i === at ? 'bg-hover shadow-[inset_2px_0_0_var(--color-signal)]' : ''}`}
            >
              <span>
                {h.label}
                {h.sub && <span className="ml-2 text-sm text-fg-muted">{h.sub}</span>}
              </span>
              <span className="label-mono text-fg-muted">{h.kind}</span>
            </div>
          ))}
        </div>
      </dialog>
    </>
  );
}
