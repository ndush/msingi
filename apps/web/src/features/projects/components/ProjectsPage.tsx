import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@msingi/ui';
import { post } from '../../../lib/api';
import { useProjects, type Project } from '../../../lib/scope';
import { fetchTree } from '../api/projects';
import { day, Dialog, ErrorNote, Field, inputCls, kes, PageHeader, Skeleton, StateBadge, Table, useAction } from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

export function ProjectsPage() {
  const can = useCan();
  const projects = useProjects();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader title="Projects" subtitle="Projects, sites, blocks and units" actions={can('project.manage') && <Button icon={<Plus size={16} />} onClick={() => setOpen(true)}>New project</Button>} />
      {projects.isPending ? (
        <Skeleton />
      ) : (
        <Table<Project>
          rows={projects.data ?? []}
          onRowClick={(p) => nav(`/projects/${p.id}`)}
          columns={[
            { key: 'name', label: 'Project', render: (p) => <Link to={`/projects/${p.id}`} className="font-semibold hover:underline">{p.name}</Link> },
            { key: 'location', label: 'Location' },
            { key: 'status', label: 'Status', render: (p) => <StateBadge state={p.status} /> },
            { key: 'startDate', label: 'Start', render: (p) => day(p.startDate) },
            { key: 'endDate', label: 'Finish', render: (p) => day(p.endDate) },
            { key: 'budgetKes', label: 'Budget', align: 'right', render: (p) => kes(p.budgetKes), sortValue: (p) => p.budgetKes ?? 0 },
          ]}
        />
      )}
      <NewProject open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

/** Spring's CreateProject: no location or status on create. */
const projectBody = (f: FormData) => ({ name: f.get('name'), startDate: f.get('startDate') || undefined, endDate: f.get('endDate') || undefined, ...(f.get('budgetKes') ? { budgetKes: Number(f.get('budgetKes')) } : {}) });

function NewProject({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  // Remembers the project once created, so a retry after a failed first site never makes a second project.
  const made = useRef<string | null>(null);
  const create = useAction(async (f: FormData) => {
    made.current ??= (await post<{ id: string }>('/projects', projectBody(f))).id;
    const site = String(f.get('site') || '');
    if (site) await post(`/projects/${made.current}/sites`, { name: site });
    return { id: made.current };
  }, [['projects'], ['sites']]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const p = await create.mutateAsync(new FormData(e.currentTarget));
    onClose();
    nav(`/projects/${p.id}`);
  };
  return (
    <Dialog open={open} onClose={onClose} title="New project">
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <Field label="Name"><input name="name" required minLength={2} className={inputCls} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start"><input type="date" name="startDate" className={inputCls} /></Field>
          <Field label="Finish"><input type="date" name="endDate" className={inputCls} /></Field>
        </div>
        <Field label="Budget (KES)"><input type="number" min={0} step={1} name="budgetKes" className={inputCls} /></Field>
        <Field label="First site name" hint="You can add more sites later."><input name="site" className={inputCls} /></Field>
        <ErrorNote error={create.error} />
        <Button type="submit" loading={create.isPending}>Create project</Button>
      </form>
    </Dialog>
  );
}

export function useProjectTree(id: string) {
  return useQuery({ queryKey: ['tree', id], enabled: !!id, queryFn: () => fetchTree(id) });
}
