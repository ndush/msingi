import { useQuery } from '@tanstack/react-query';
import { Layers, MapPin, Pencil, Plus, Truck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@msingi/ui';
import {
  addBlock,
  addSite,
  addUnits,
  deleteProject,
  fetchProgress,
  fetchUnitTypes,
  updateProject,
} from '../api/projects';
import {
  Card,
  day,
  Dialog,
  ErrorNote,
  Field,
  inputCls,
  kes,
  num,
  PageHeader,
  ProgressRing,
  Skeleton,
  StateBadge,
  todayIso,
  useAction,
} from '../../../lib/ui';
import type { ProjectTree } from '../api/projects';
import { useProjectTree } from './ProjectsPage';
import { EquipmentDialog, NewUnitType } from './SiteSetup';
import { useCan } from '../../shell/components/nav';

export function ProjectPage() {
  const can = useCan();
  const { id = '' } = useParams();
  const tree = useProjectTree(id);
  const progress = useQuery({ queryKey: ['progress', id], queryFn: () => fetchProgress(id) });
  // ponytail: no S-curve, trend or cost cards until Spring has endpoints for them (docs/SPRING_API.md).
  const [dialog, setDialog] = useState<
    | null
    | { kind: 'edit' }
    | { kind: 'site' }
    | { kind: 'block'; siteId: string }
    | { kind: 'units'; blockId: string }
    | { kind: 'equipment'; siteId: string; siteName: string }
  >(null);

  if (tree.isPending) return <Skeleton rows={8} />;
  if (tree.error) return <ErrorNote error={tree.error} onRetry={() => void tree.refetch()} />;
  const { project, sites, blocks, units } = tree.data;
  return (
    <div className="space-y-5">
      <PageHeader
        title={project.name}
        subtitle={`${project.status ? `${String(project.status).charAt(0).toUpperCase()}${String(project.status).slice(1).toLowerCase()} · ` : ''}${project.location ? `${project.location} · ` : ''}${day(project.startDate)} to ${day(project.endDate)} · budget ${kes(project.budgetKes)}`}
        actions={
          <>
            <Link
              to={`/planning?project=${id}`}
              className="inline-flex min-h-10 items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-semibold hover:bg-hover"
            >
              Schedule
            </Link>
            {can('project.manage') && (
              <Button
                variant="secondary"
                icon={<Pencil size={16} />}
                onClick={() => setDialog({ kind: 'edit' })}
              >
                Edit
              </Button>
            )}
            {can('structure.manage') && (
              <Button
                variant="secondary"
                icon={<MapPin size={16} />}
                onClick={() => setDialog({ kind: 'site' })}
              >
                Add site
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Progress">
          <div className="flex items-center gap-5">
            <ProgressRing
              actual={Number(progress.data?.actual ?? 0)}
              planned={Number(progress.data?.planned ?? 0)}
            />
            <div>
              <p className="font-heading text-3xl leading-none font-bold tabular">
                {num(progress.data?.actual)}%
              </p>
              <p className="mt-1.5 text-sm text-fg-muted">
                {progress.data?.planned == null ? (
                  'No plan figure yet'
                ) : (
                  <>
                    Plan says{' '}
                    <span className="value-mono font-semibold text-fg">{num(progress.data.planned)}%</span> by
                    today
                  </>
                )}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-fg-muted">
            Weighted from approved logs. Unverified work counts at most 99%.
          </p>
        </Card>
      </div>

      {sites.length === 0 && (
        <Card title="No sites yet">
          <p className="text-sm text-fg-muted">Add a site, then its blocks and units.</p>
        </Card>
      )}
      {sites.map((s) => (
        <Card
          key={s.id}
          title={s.name}
          actions={
            <span className="flex gap-1">
              <Button
                variant="ghost"
                icon={<Truck size={16} />}
                onClick={() => setDialog({ kind: 'equipment', siteId: s.id, siteName: s.name })}
              >
                Equipment
              </Button>
              {can('structure.manage') && (
                <Button
                  variant="ghost"
                  icon={<Plus size={16} />}
                  onClick={() => setDialog({ kind: 'block', siteId: s.id })}
                >
                  Block
                </Button>
              )}
            </span>
          }
        >
          {s.lat === null && (
            <p className="mb-2 text-sm text-warn-text">
              No location, so no weather forecast for this site. Spring cannot add one to an existing site
              yet.
            </p>
          )}
          {blocks.filter((b) => b.siteId === s.id).length === 0 && (
            <p className="text-sm text-fg-muted">
              No blocks yet.
              {can('structure.manage') && ' Add a block, then create its units from a unit type.'}
            </p>
          )}
          {blocks
            .filter((b) => b.siteId === s.id)
            .map((b) => (
              <div key={b.id} className="mb-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-semibold">{b.name}</h3>
                  {can('structure.manage') && (
                    <Button
                      variant="ghost"
                      icon={<Layers size={16} />}
                      onClick={() => setDialog({ kind: 'units', blockId: b.id })}
                    >
                      Add units from template
                    </Button>
                  )}
                </div>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {units
                    .filter((u) => u.blockId === b.id)
                    .map((u) => (
                      <li key={u.id}>
                        <Link
                          to={`/quality?unit=${u.id}`}
                          className="block rounded-md border border-line bg-surface-sunken/50 p-2.5 hover:border-line-strong hover:bg-hover"
                        >
                          <div className="flex items-center justify-between">
                            <b>{u.name}</b>
                            <span className="value-mono text-xs">{num(u.progressPct, 0)}%</span>
                          </div>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-grid">
                            <div
                              className="h-1.5 origin-left animate-grow-x rounded-full bg-chart-ink"
                              style={{ width: `${u.progressPct}%` }}
                            />
                          </div>
                          <div className="mt-1">
                            <StateBadge state={u.status} />
                          </div>
                        </Link>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
        </Card>
      ))}

      {dialog?.kind === 'edit' && (
        <EditProject
          project={project}
          siteCount={tree.data?.sites.length ?? 0}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'site' && (
        <SimpleCreate
          title="Add site"
          save={(b) => addSite(id, b)}
          withCoords
          onClose={() => setDialog(null)}
          invalidate={['tree', id]}
        />
      )}
      {dialog?.kind === 'block' && (
        <SimpleCreate
          title="Add block"
          save={(b) => addBlock(dialog.siteId, b.name)}
          onClose={() => setDialog(null)}
          invalidate={['tree', id]}
        />
      )}
      {dialog?.kind === 'equipment' && (
        <EquipmentDialog siteId={dialog.siteId} siteName={dialog.siteName} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'units' && (
        <ApplyTemplate blockId={dialog.blockId} onClose={() => setDialog(null)} projectId={id} />
      )}
    </div>
  );
}

/** Spring's UpdateProject.status values. Closed and cancelled projects drop out of the lists. */
const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'closed', 'cancelled'];

function EditProject({
  project,
  siteCount,
  onClose,
}: {
  project: ProjectTree['project'];
  siteCount: number;
  onClose: () => void;
}) {
  const nav = useNavigate();
  const save = useAction(
    (b: Parameters<typeof updateProject>[1]) => updateProject(project.id, b),
    [['tree', project.id], ['projects'], ['portfolio']],
  );
  const remove = useAction(() => deleteProject(project.id), [['projects'], ['portfolio']]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '') || undefined;
    const status = f.get('status') ? { status: String(f.get('status')).toUpperCase() } : {};
    await save.mutateAsync({
      startDate: text('startDate'),
      endDate: text('endDate'),
      ...(f.get('budgetKes') ? { budgetKes: Number(f.get('budgetKes')) } : {}),
      ...status,
    });
    onClose();
    if (status.status === 'CLOSED' || status.status === 'CANCELLED') nav('/projects');
  };
  return (
    <Dialog open onClose={onClose} title={`Edit ${project.name}`}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start">
            <input type="date" name="startDate" defaultValue={project.startDate ?? ''} className={inputCls} />
          </Field>
          <Field label="Finish">
            <input type="date" name="endDate" defaultValue={project.endDate ?? ''} className={inputCls} />
          </Field>
        </div>
        <Field label="Budget (KES)">
          <input
            type="number"
            min={0}
            step={1}
            name="budgetKes"
            defaultValue={project.budgetKes ?? ''}
            className={inputCls}
          />
        </Field>
        <Field label="Status">
          <select
            name="status"
            defaultValue={String(project.status ?? '').toLowerCase()}
            className={inputCls}
          >
            {PROJECT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st.replace('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
        <ErrorNote error={save.error ?? remove.error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending}>
            Save
          </Button>
          {siteCount === 0 && (
            <Button
              type="button"
              variant="secondary"
              loading={remove.isPending}
              onClick={() => {
                if (window.confirm(`Delete ${project.name}? It has no sites. This cannot be undone.`))
                  remove.mutate(undefined, { onSuccess: () => nav('/projects') });
              }}
            >
              Delete project
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

/** Fill the form's lat/lng from the browser, rounded to about 10 m. */
function fillMyLocation(form: HTMLFormElement | null) {
  navigator.geolocation?.getCurrentPosition(({ coords }) => {
    for (const [k, v] of [
      ['lat', coords.latitude],
      ['lng', coords.longitude],
    ] as const) {
      const el = form?.elements.namedItem(k);
      if (el instanceof HTMLInputElement) el.value = v.toFixed(5);
    }
  });
}

function SimpleCreate({
  title,
  save,
  withCoords,
  onClose,
  invalidate,
}: {
  title: string;
  save: (b: { name: string; lat?: number; lng?: number }) => Promise<unknown>;
  withCoords?: boolean;
  onClose: () => void;
  invalidate: string[];
}) {
  const create = useAction(save, [invalidate]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const coords = withCoords && f.get('lat') ? { lat: Number(f.get('lat')), lng: Number(f.get('lng')) } : {};
    await create.mutateAsync({ name: String(f.get('name')), ...coords });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title={title}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <Field label="Name">
          <input name="name" required className={inputCls} />
        </Field>
        {withCoords && (
          <div className="grid grid-cols-2 gap-3">
            {/* Required: Spring cannot edit a site after it is created, and weather needs the location. */}
            <Field label="Latitude" hint="For the weather forecast">
              <input name="lat" type="number" step="any" min={-90} max={90} required className={inputCls} />
            </Field>
            <Field label="Longitude">
              <input name="lng" type="number" step="any" min={-180} max={180} required className={inputCls} />
            </Field>
            <div className="col-span-2 flex items-center justify-between gap-3 text-sm text-fg-muted">
              <span>The location cannot be changed after saving.</span>
              <Button
                type="button"
                variant="ghost"
                icon={<MapPin size={16} />}
                onClick={(e) => fillMyLocation(e.currentTarget.form)}
              >
                Use my location
              </Button>
            </div>
          </div>
        )}
        <ErrorNote error={create.error} />
        <Button type="submit" loading={create.isPending}>
          Save
        </Button>
      </form>
    </Dialog>
  );
}

function ApplyTemplate({
  blockId,
  onClose,
  projectId,
}: {
  blockId: string;
  onClose: () => void;
  projectId: string;
}) {
  const types = useQuery({ queryKey: ['unit-types'], queryFn: fetchUnitTypes });
  const apply = useAction(
    (body: Parameters<typeof addUnits>[1]) => addUnits(blockId, body),
    [['tree', projectId]],
  );
  const [creating, setCreating] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const prefix = String(f.get('prefix'));
    const count = Number(f.get('count'));
    const unitNames = Array.from({ length: count }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`);
    await apply.mutateAsync({
      unitTypeId: String(f.get('unitTypeId') ?? ''),
      unitNames,
      startDate: String(f.get('startDate')),
    });
  };
  if (creating) return <NewUnitType onClose={() => setCreating(false)} />;
  return (
    <Dialog open onClose={onClose} title="Add units from a unit type">
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <Field label="Unit type">
          <select name="unitTypeId" className={inputCls}>
            <option value="">None (units only, no activities)</option>
            {types.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Button type="button" variant="ghost" icon={<Plus size={16} />} onClick={() => setCreating(true)}>
          New unit type
        </Button>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name prefix" hint="C- gives C-01, C-02 …">
            <input name="prefix" defaultValue="C-" required className={inputCls} />
          </Field>
          <Field label="How many units">
            <input name="count" type="number" min={1} max={200} defaultValue={6} className={inputCls} />
          </Field>
          <Field label="First start date">
            <input name="startDate" type="date" required defaultValue={todayIso()} className={inputCls} />
          </Field>
        </div>
        <ErrorNote error={apply.error} />
        {apply.data && (
          <p role="status" className="text-sm">
            Created {apply.data.units} units and {apply.data.activities} activities.
            {apply.data.missingMaterialCodes.length > 0 &&
              ` Add these materials to link norms: ${apply.data.missingMaterialCodes.join(', ')}.`}
          </p>
        )}
        <Button type="submit" loading={apply.isPending}>
          Create units
        </Button>
      </form>
    </Dialog>
  );
}
