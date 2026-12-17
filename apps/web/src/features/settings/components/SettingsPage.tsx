import { useQuery } from '@tanstack/react-query';
import {
  fromSpringRole,
  fromSpringUser,
  roleHas,
  ROLES,
  toSpringNewUser,
  toSpringRole,
  type Permission,
} from '@msingi/shared';
import { Button } from '@msingi/ui';
import { useState, type FormEvent } from 'react';
import { api, del, patch, post, put } from '../../../lib/api';
import { useProjects } from '../../../lib/scope';
import { TwoStepSetup } from '../../auth';
import { useMyRole } from '../../shell/components/nav';
import {
  Card,
  Dialog,
  ErrorNote,
  Field,
  inputCls,
  PageHeader,
  Skeleton,
  Table,
  Tabs,
  useAction,
} from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

interface Org {
  id: string;
  name: string;
  plan?: string;
  status?: string;
}
type User = ReturnType<typeof fromSpringUser>;
interface Setting {
  notificationType: string;
  roles: string[];
}
const roleLabel = (r: string) => r.replace(/_/g, ' ');
const values = (e: FormEvent<HTMLFormElement>) =>
  Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;

type Tab = 'org' | 'users' | 'notifications' | 'security';

const TABS: [Tab, string, Permission | null][] = [
  ['users', 'People', 'users.read'],
  ['org', 'Organisation', null],
  ['notifications', 'Notifications', 'users.read'],
  ['security', 'Two-step sign-in', null],
];

export function SettingsPage() {
  const role = useMyRole();
  // People and notification rules are for the owner and project managers; everyone else gets the rest.
  const tabs = TABS.filter(([, , perm]) => !perm || role === null || (!!role && roleHas(role, perm))).map(
    ([k, label]) => [k, label] as [Tab, string],
  );
  const [picked, setTab] = useState<Tab | null>(null);
  const tab = picked && tabs.some(([k]) => k === picked) ? picked : (tabs[0]?.[0] ?? 'org');
  return (
    <div>
      <PageHeader title="Settings" />
      <Tabs<Tab> tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'org' && <OrgTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'notifications' && <NotificationsTab />}
      {tab === 'security' && (
        <Card>
          <TwoStepSetup />
        </Card>
      )}
    </div>
  );
}

/** Spring keeps only the name here; approval limits and alert hours are server settings (docs/SPRING_REQUESTS.md). */
function OrgTab() {
  const can = useCan();
  const q = useQuery({ queryKey: ['org'], queryFn: () => api<Org>('/org') });
  const save = useAction((b: { name: string }) => patch('/org', b), [['org']]);
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton />;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    save.mutate({ name: values(e).name ?? '' });
  };
  return (
    <Card>
      <form className="grid max-w-xl gap-3" onSubmit={submit}>
        <Field label="Company name">
          <input
            name="name"
            required
            maxLength={200}
            defaultValue={q.data.name}
            readOnly={!can('org.update')}
            className={inputCls}
          />
        </Field>
        {q.data.plan && <p className="text-sm text-fg-muted">Plan: {q.data.plan.toLowerCase()}</p>}
        {can('org.update') && (
          <div>
            <ErrorNote error={save.error} />
            {save.isSuccess && (
              <p role="status" className="text-sm">
                Saved.
              </p>
            )}
            <Button type="submit" loading={save.isPending}>
              Save
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

function UsersTab() {
  const can = useCan();
  const q = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api<Record<string, unknown>[]>('/users')).map(fromSpringUser),
  });
  const projects = useProjects();
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const projectNames = (ids: string[]) =>
    ids
      .map((id) => projects.data?.find((p) => p.id === id)?.name ?? '')
      .filter(Boolean)
      .join(', ');
  return (
    <>
      {can('users.manage') && (
        <Button className="mb-3" onClick={() => setEditing('new')}>
          Add person
        </Button>
      )}
      {q.isPending ? (
        <Skeleton />
      ) : (
        <Table
          rows={q.data ?? []}
          onRowClick={can('users.manage') ? setEditing : undefined}
          columns={[
            {
              key: 'name',
              label: 'Name',
              render: (u) => (
                <>
                  <b className={u.active ? '' : 'line-through'}>{u.name}</b>
                  <div className="text-xs text-fg-muted">{u.email ?? u.phone}</div>
                </>
              ),
            },
            { key: 'role', label: 'Role', render: (u) => roleLabel(u.role) },
            {
              key: 'project_ids',
              label: 'Projects',
              render: (u) => (u.role === 'owner' ? 'All' : projectNames(u.project_ids) || '—'),
            },
            { key: 'mfa_enabled', label: 'Two-step sign-in', render: (u) => (u.mfa_enabled ? 'On' : '—') },
          ]}
        />
      )}
      {editing && <UserDialog user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Create (or change role and status), then add the ticked projects one membership at a time. */
async function saveSpringUser(user: User | null, b: Record<string, unknown>) {
  const projectIds = (b.projectIds as string[] | undefined) ?? [];
  const id = user
    ? (
        await patch<{ id: string }>(`/users/${user.id}`, {
          role: toSpringRole(String(b.role)),
          status: b.active ? 'ACTIVE' : 'DISABLED',
        })
      ).id
    : (
        await post<{ id: string }>(
          '/users',
          toSpringNewUser({
            name: String(b.name),
            role: String(b.role),
            contact: String(b.contact),
            secret: String(b.secret),
          }),
        )
      ).id;
  // ponytail: Spring can add a project member but not remove one, so unticking a project does nothing there.
  for (const projectId of projectIds) await post(`/projects/${projectId}/members`, { userId: id });
}

function UserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const projects = useProjects();
  const save = useAction((b: Record<string, unknown>) => saveSpringUser(user, b), [['users']]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const projectIds = f.getAll('projectIds').map(String);
    const base = { name: String(f.get('name')), role: String(f.get('role')), projectIds };
    const contact = String(f.get('contact') ?? '').trim();
    const body = user
      ? { ...base, active: f.get('active') === 'on' }
      : { ...base, contact, secret: String(f.get('secret') ?? '') };
    save.mutate(body, { onSuccess: onClose });
  };
  return (
    <Dialog open onClose={onClose} title={user ? user.name : 'Add person'}>
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Name">
          <input name="name" required defaultValue={user?.name} className={inputCls} />
        </Field>
        {!user && (
          <Field label="Phone (site staff) or email (office staff)">
            <input name="contact" required className={inputCls} />
          </Field>
        )}
        {!user && (
          <Field
            label="Password (office staff, 10+ characters) or first PIN (site staff, optional)"
            hint="Site staff without a PIN get an SMS code on first sign-in and choose their own."
          >
            <input name="secret" type="password" autoComplete="new-password" className={inputCls} />
          </Field>
        )}
        <Field label="Role">
          <select name="role" defaultValue={user?.role ?? 'foreman'} className={inputCls}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {roleLabel(r)}
              </option>
            ))}
          </select>
        </Field>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Projects</legend>
          {projects.data?.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="projectIds"
                value={p.id}
                defaultChecked={user?.project_ids.includes(p.id)}
              />{' '}
              {p.name}
            </label>
          ))}
        </fieldset>
        {user && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={user.active} /> Active (untick to remove
            access)
          </label>
        )}
        {user?.mfa_enabled && <ResetTwoStep userId={user.id} />}
        <ErrorNote error={save.error} />
        <Button type="submit" loading={save.isPending}>
          Save
        </Button>
      </form>
    </Dialog>
  );
}

/** For a person who lost their phone: they set two-step sign-in up again at their next sign-in. */
function ResetTwoStep({ userId }: { userId: string }) {
  const reset = useAction(() => del(`/users/${userId}/totp`), [['users']]);
  return (
    <div className="text-sm">
      <Button
        type="button"
        variant="secondary"
        loading={reset.isPending}
        disabled={reset.isSuccess}
        onClick={() => reset.mutate()}
      >
        Reset two-step sign-in
      </Button>
      {reset.isSuccess && (
        <span role="status" className="ml-2">
          Done. They set it up again with a new code.
        </span>
      )}
      <ErrorNote error={reset.error} />
    </div>
  );
}

/** Which roles hear about each event (organisation-wide; the owner changes it). */
function NotificationsTab() {
  const q = useQuery({
    queryKey: ['note-settings'],
    queryFn: () => api<Setting[]>('/notifications/settings'),
  });
  const save = useAction((b: Setting[]) => put('/notifications/settings', b), [['note-settings']]);
  const [empty, setEmpty] = useState<string | null>(null);
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton />;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = q.data.map((st) => ({
      notificationType: st.notificationType,
      roles: f.getAll(st.notificationType).map(String),
    }));
    const none = next.find((st) => st.roles.length === 0);
    setEmpty(none ? none.notificationType : null);
    if (!none) save.mutate(next);
  };
  const label = (t: string) => t.replace(/[._]/g, ' ').toLowerCase();
  return (
    <Card>
      <form onSubmit={submit}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th scope="col" className="text-left">
                  Event
                </th>
                {ROLES.map((r) => (
                  <th key={r} scope="col" className="px-1 font-normal">
                    {roleLabel(r)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.map((st) => (
                <tr key={st.notificationType} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-semibold">
                    {label(st.notificationType)}
                  </th>
                  {ROLES.map((r) => (
                    <td key={r} className="text-center">
                      <input
                        type="checkbox"
                        aria-label={`${label(st.notificationType)}: ${roleLabel(r)}`}
                        name={st.notificationType}
                        value={toSpringRole(r)}
                        defaultChecked={st.roles.some((x) => fromSpringRole(x) === r)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {empty && (
          <p role="alert" className="mt-2 text-sm text-danger-text">
            Tick at least one role for "{label(empty)}".
          </p>
        )}
        <ErrorNote error={save.error} />
        {save.isSuccess && (
          <p role="status" className="text-sm">
            Saved.
          </p>
        )}
        <Button type="submit" className="mt-3" loading={save.isPending}>
          Save
        </Button>
      </form>
    </Card>
  );
}
