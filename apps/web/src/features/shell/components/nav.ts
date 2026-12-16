import { ROLES, roleHas, type MessageKey, type Permission, type Role } from '@msingi/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { mySpringRole } from '../../../lib/api';
import {
  BarChart3, Boxes, CalendarRange, CheckSquare, ClipboardList, CloudRain, FileText, FolderKanban, HardHat,
  LayoutDashboard, Settings, ShieldAlert, TriangleAlert, Wallet, type LucideIcon,
} from 'lucide-react';

/** Office navigation, in blueprint 18.3 order. `perm`: who sees it (blueprint section 4); none = everyone. */
export const NAV: { to: string; key: MessageKey; Icon: LucideIcon; perm?: Permission }[] = [
  { to: '/', key: 'nav.portfolio', Icon: LayoutDashboard },
  { to: '/projects', key: 'nav.projects', Icon: FolderKanban },
  { to: '/planning', key: 'nav.planning', Icon: CalendarRange },
  { to: '/logs', key: 'nav.dailyLogs', Icon: ClipboardList, perm: 'log.read' },
  { to: '/labour', key: 'nav.labour', Icon: HardHat, perm: 'worker.read' },
  { to: '/materials', key: 'nav.materials', Icon: Boxes, perm: 'stock.read' },
  { to: '/weather', key: 'nav.weather', Icon: CloudRain },
  { to: '/safety', key: 'nav.safety', Icon: ShieldAlert, perm: 'safety.read' },
  { to: '/issues', key: 'nav.issues', Icon: TriangleAlert, perm: 'issue.read' },
  { to: '/quality', key: 'nav.quality', Icon: CheckSquare, perm: 'log.read' },
  { to: '/costs', key: 'nav.costs', Icon: Wallet, perm: 'costs.read' },
  { to: '/documents', key: 'nav.documents', Icon: FileText, perm: 'documents.read' },
  { to: '/reports', key: 'nav.reports', Icon: BarChart3, perm: 'report.read' },
  { to: '/settings', key: 'nav.settings', Icon: Settings },
];


/** The signed-in user's role (once per session); undefined while loading, null for a role we do not know. */
export function useMyRole(): Role | null | undefined {
  const q = useQuery({ queryKey: ['my-role'], staleTime: Infinity, queryFn: mySpringRole });
  if (q.isPending) return undefined;
  return (ROLES as readonly string[]).includes(q.data ?? '') ? (q.data as Role) : null;
}

/** The menu for a role. Still loading: only the pages everyone has, so nothing flashes and then disappears.
 *  Unknown role: everything shows; the server still refuses what is not allowed. */
export const navFor = (role: Role | null | undefined) => NAV.filter((n) => !n.perm || role === null || (role !== undefined && roleHas(role, n.perm)));

export function useNav() {
  const role = useMyRole();
  return useMemo(() => navFor(role), [role]);
}

/**
 * `can('x.y', ...)`: true when the signed-in role holds any of these permissions. Hides buttons and forms a role
 * cannot use; the server still refuses anything a role is not allowed to do. False while the role is loading.
 */
export function useCan() {
  const role = useMyRole();
  return (...perms: Permission[]) => !!role && perms.some((p) => roleHas(role, p));
}
