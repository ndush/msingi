import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, post } from '../../../lib/api';
import { day, useAction } from '../../../lib/ui';

interface SpringNote {
  id: string;
  notificationType: string;
  payload?: string;
  readAt?: string | null;
  createdAt: string;
}
interface Note {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** Spring NotificationView → what the list shows. `payload` is a string; when it holds JSON, its title, message
 *  and link are used. ponytail: payload has no schema in the spec, so other keys are ignored (docs/SPRING_REQUESTS.md). */
export function toNote(n: SpringNote): Note {
  let p: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(n.payload ?? '');
    if (parsed && typeof parsed === 'object') p = parsed as Record<string, unknown>;
  } catch {
    p = n.payload ? { message: n.payload } : {};
  }
  const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const link = text(p.link);
  return {
    id: n.id,
    title:
      text(p.title) ??
      n.notificationType
        .replace(/[._]/g, ' ')
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase()),
    body: text(p.message) ?? text(p.body),
    // Only links inside this app: a notification can never send someone to another site.
    link: link?.startsWith('/') && !link.startsWith('//') ? link : null,
    readAt: n.readAt ?? null,
    createdAt: n.createdAt,
  };
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api<SpringNote[]>('/notifications')).map(toNote),
    refetchInterval: 60_000,
  });
  const read = useAction(
    (ids: string[] | 'all') => post('/notifications/read', { ids }),
    [['notifications']],
  );
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);
  const unread = (q.data ?? []).filter((n) => !n.readAt).length;
  const go = (n: Note) => {
    if (!n.readAt) read.mutate([n.id]);
    setOpen(false);
    if (n.link) navigate(n.link);
  };
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Notifications, ${unread} unread`}
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-10 place-items-center rounded-md text-fg-secondary hover:bg-hover hover:text-fg"
      >
        <Bell size={18} aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="value-mono absolute top-1 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-action px-1 text-[10px] font-semibold text-on-action ring-2 ring-canvas"
          >
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-40 mt-2 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-lg border border-line-strong bg-surface-raised shadow-[var(--shadow-2)]"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="font-heading text-base font-semibold">
              Notifications <span className="label-mono ml-1 text-fg-muted">{unread} unread</span>
            </span>
            {unread > 0 && (
              <button
                type="button"
                className="text-[13px] font-semibold text-accent-text hover:underline"
                onClick={() => read.mutate('all')}
              >
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {(q.data ?? []).length === 0 && (
              <li className="px-4 py-8 text-center text-sm text-fg-muted">Nothing new.</li>
            )}
            {q.data?.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => go(n)}
                  className={`relative block w-full border-b border-line/70 py-3 pr-4 pl-8 text-left text-sm last:border-0 hover:bg-hover ${n.readAt ? 'text-fg-muted' : 'font-semibold'}`}
                >
                  {!n.readAt && (
                    <span
                      aria-hidden="true"
                      className="absolute top-[1.15rem] left-3.5 size-1.5 rounded-full bg-signal"
                    />
                  )}
                  {n.title}
                  {n.body && <span className="mt-0.5 block font-normal text-fg-secondary">{n.body}</span>}
                  <span className="value-mono mt-1 block text-[11px] font-normal text-fg-muted">
                    {day(n.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
