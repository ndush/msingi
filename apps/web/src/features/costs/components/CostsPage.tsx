import { useQuery } from '@tanstack/react-query';
import { Button } from '@msingi/ui';
import type { FormEvent } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, del, post } from '../../../lib/api';
import { ScopePicker, useScope } from '../../../lib/scope';
import { Card, Empty, ErrorNote, Field, inputCls, kes, PageHeader, Skeleton, Stat, Table, useAction } from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

interface Line { category: string; budgetKes: number; committedKes: number; spentKes: number }
interface BudgetLine { id: string; category: string; amountKes: number; description?: string }
const CATEGORIES = ['LABOUR', 'MATERIALS', 'EQUIPMENT', 'SUBCONTRACTORS', 'OVERHEADS'];

/** Budget against committed (orders placed) and spent (deliveries, paid wages), per category (GET /projects/{id}/costs). */
export function CostsPage() {
  const projectId = useScope((s) => s.projectId);
  const q = useQuery({
    queryKey: ['costs', projectId],
    enabled: !!projectId,
    queryFn: async () => (await api<{ categories?: Line[] }>(`/projects/${projectId}/costs`)).categories?.map((c) => ({ ...c, category: c.category.toLowerCase() })) ?? [],
  });
  const rows = q.data ?? [];
  const sum = (k: keyof Omit<Line, 'category'>) => rows.reduce((n, r) => n + Number(r[k] ?? 0), 0);
  const budget = sum('budgetKes');
  const exposure = sum('committedKes') + sum('spentKes');
  return (
    <div>
      <PageHeader title="Costs" subtitle="Committed is ordered but not yet received; spent is delivered or paid" actions={<ScopePicker />} />
      {!projectId ? <Empty title="Choose a project." /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : q.isPending ? <Skeleton /> : (
        <>
          <div className="mb-4 grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 md:grid-cols-4">
            <Stat label="Budget" value={kes(budget)} />
            <Stat label="Committed" value={kes(sum('committedKes'))} />
            <Stat label="Spent" value={kes(sum('spentKes'))} />
            <Stat label="Left after commitments" value={kes(budget - exposure)} tone={exposure > budget ? 'bad' : exposure > budget * 0.9 ? 'warn' : undefined} />
          </div>
          <Card title="By category">
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={rows.map((r) => ({ ...r, budgetKes: Number(r.budgetKes), committedKes: Number(r.committedKes), spentKes: Number(r.spentKes) }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="category" />
                  <YAxis tickFormatter={(v: number) => `${Math.round(v / 1_000_000)}M`} />
                  <Tooltip formatter={(v) => kes(Number(v))} />
                  <Legend />
                  <Bar dataKey="budgetKes" name="Budget" fill="var(--color-charcoal-300)" />
                  <Bar dataKey="committedKes" name="Committed" fill="var(--color-charcoal-600)" />
                  <Bar dataKey="spentKes" name="Spent" fill="var(--color-orange-500)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Table rows={rows} rowKey={(r) => r.category} columns={[
              { key: 'category', label: 'Category' },
              { key: 'budgetKes', label: 'Budget', align: 'right', render: (r) => kes(r.budgetKes) },
              { key: 'committedKes', label: 'Committed', align: 'right', render: (r) => kes(r.committedKes) },
              { key: 'spentKes', label: 'Spent', align: 'right', render: (r) => kes(r.spentKes) },
              { key: 'left', label: 'Left', align: 'right', render: (r) => { const left = Number(r.budgetKes) - Number(r.committedKes) - Number(r.spentKes); return <span className={left < 0 ? 'font-bold text-status-delayed' : ''}>{kes(left)}</span>; } },
            ]} />
          </Card>
          <BudgetLines projectId={projectId} />
        </>
      )}
    </div>
  );
}

/** The budget the categories are measured against. Committed and spent come from orders, deliveries and wages. */
function BudgetLines({ projectId }: { projectId: string }) {
  const can = useCan();
  const q = useQuery({ queryKey: ['budget-lines', projectId], queryFn: () => api<BudgetLine[]>(`/projects/${projectId}/budget-lines`) });
  const add = useAction((b: object) => post(`/projects/${projectId}/budget-lines`, b), [['budget-lines', projectId], ['costs', projectId]]);
  const remove = useAction((id: string) => del(`/budget-lines/${id}`), [['budget-lines', projectId], ['costs', projectId]]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    add.mutate({ category: v.category, amountKes: Math.round(Number(v.amountKes)), ...(v.description ? { description: v.description } : {}) }, { onSuccess: () => form.reset() });
  };
  return (
    <Card title="Budget lines" className="mt-4">
      {can('budget.manage') && <form className="mb-3 flex flex-wrap items-end gap-2" onSubmit={submit}>
        <Field label="Category"><select name="category" className={inputCls}>{CATEGORIES.map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}</select></Field>
        <Field label="Amount (KES)"><input name="amountKes" type="number" min={0} step={1} required className={inputCls} /></Field>
        <Field label="Description"><input name="description" maxLength={500} className={inputCls} /></Field>
        <Button type="submit" variant="secondary" loading={add.isPending}>Add</Button>
      </form>}
      <ErrorNote error={add.error ?? remove.error ?? q.error} />
      <Table rows={q.data ?? []} empty={<Empty title="No budget set yet." />} columns={[
        { key: 'category', label: 'Category', render: (b) => b.category.toLowerCase() },
        { key: 'description', label: 'Description' },
        { key: 'amountKes', label: 'Amount', align: 'right', render: (b) => kes(b.amountKes) },
        { key: 'id', label: '', align: 'right', render: (b) => can('budget.manage') && <Button variant="ghost" onClick={() => remove.mutate(b.id)}>Remove</Button> },
      ]} />
    </Card>
  );
}
