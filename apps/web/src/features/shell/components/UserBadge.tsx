import { fromSpringUser, roleHas } from '@msingi/shared';
import { Logo } from '@msingi/ui';
import { useQuery } from '@tanstack/react-query';
import { api, myLogin, myUserId } from '../../../lib/api';
import { useMyRole } from './nav';

const label = (role: string) => role.replace(/_/g, ' ').replace(/^qs /, 'QS / ').replace(/^\w/, (c) => c.toUpperCase());

/** Who is signed in: name (when this role may read the user list) or the phone/email they signed in with, and the role. */
export function UserBadge({ inSidebar = false }: { inSidebar?: boolean }) {
  const role = useMyRole();
  const id = useQuery({ queryKey: ['me'], queryFn: myUserId, staleTime: Infinity });
  const users = useQuery({
    queryKey: ['users'],
    enabled: !!role && roleHas(role, 'users.read'),
    queryFn: async () => (await api<Record<string, unknown>[]>('/users')).map(fromSpringUser),
  });
  const name = users.data?.find((u) => u.id === id.data)?.name || myLogin() || '';
  if (!role) return null;
  // A phone has no letters: fall back to the role's initials (Site Engineer → SE).
  const initialsOf = (text: string) => text.split(/[\s_]+/).map((w) => w.match(/[A-Za-z]/)?.[0] ?? '').join('').slice(0, 2).toUpperCase();
  const initials = initialsOf(name) || initialsOf(role);
  if (inSidebar)
    return (
      <div className="flex min-w-0 items-center gap-3 px-5 pt-6 pb-5" title={`Signed in as ${name} (${label(role)})`}>
        {/* The brand mark in a lit circle, the role beside it. */}
        <span aria-hidden="true" className="brand-tile grid size-11 shrink-0 place-items-center rounded-full">
          <Logo variant="mark" tone="onDark" className="h-5" />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate font-heading text-lg font-bold text-white">{label(role)}</span>
          <span className="truncate text-xs text-charcoal-300">{name}</span>
        </span>
      </div>
    );
  return (
    <div className="flex items-center gap-2 px-2" title={`Signed in as ${name} (${label(role)})`}>
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-charcoal-800 text-xs font-semibold text-white dark:bg-charcoal-200 dark:text-charcoal-900">{initials}</span>
      <span className="hidden flex-col leading-tight md:flex">
        <span className="max-w-44 truncate text-sm font-semibold">{name}</span>
        <span className="text-xs text-fg-muted">{label(role)}</span>
      </span>
      <span className="sr-only md:hidden">Signed in as {name}, {label(role)}</span>
    </div>
  );
}
