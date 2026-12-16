import { useQuery } from '@tanstack/react-query';
import { Button } from '@msingi/ui';
import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, post } from '../../../lib/api';
import { day, useAction } from '../../../lib/ui';

interface SpringNote { id: string; notificationType: string; payload?: string; readAt?: string | null; createdAt: string }
interface Note { id: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }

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
    title: text(p.title) ?? n.notificationType.replace(/[._]/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()),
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
  const q = useQuery({ queryKey: ['notifications'], queryFn: async () => (await api<SpringNote[]>('/notifications')).map(toNote), refetchInterval: 60_000 });
  const read = useAction((ids: string[] | 'all') => post('/notifications/read', { ids }), [['notifications']]);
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
      <Button variant="ghost" aria-expanded={open} aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen((o) => !o)} icon={<Bell size={18} />}>
        {unread > 0 && <span className="rounded-full bg-orange-700 px-1.5 text-xs font-bold text-white tabular">{unread}</span>}
      </Button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 z-40 mt-1 w-96 rounded-md border border-line bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <span className="font-semibold">Notifications</span>
            {unread > 0 && <button type="button" className="text-sm underline" onClick={() => read.mutate('all')}>Mark all read</button>}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {(q.data ?? []).length === 0 && <li className="p-4 text-center text-sm text-fg-muted">Nothing new.</li>}
            {q.data?.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => go(n)} className={`block w-full border-b border-line/50 px-3 py-2 text-left text-sm hover:bg-charcoal-50 dark:hover:bg-charcoal-800 ${n.readAt ? 'text-fg-muted' : 'font-semibold'}`}>
                  {n.title}
                  {n.body && <span className="block font-normal">{n.body}</span>}
                  <span className="block text-xs font-normal text-fg-muted">{day(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
