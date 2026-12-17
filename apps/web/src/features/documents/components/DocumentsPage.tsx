import { useQuery } from '@tanstack/react-query';
import { fromSpringUser } from '@msingi/shared';
import { Button } from '@msingi/ui';
import { useState, type FormEvent } from 'react';
import { api, upload } from '../../../lib/api';
import { ScopePicker, useScope } from '../../../lib/scope';
import {
  day,
  daysAgo,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  inputCls,
  PageHeader,
  Skeleton,
  Table,
  useAction,
} from '../../../lib/ui';
import { useCan } from '../../shell/components/nav';

interface SpringDoc {
  id: string;
  folder: string;
  name: string;
  version: number;
  status?: string;
  expiresOn?: string;
  pinnedOffline?: boolean;
  createdAt: string;
  uploadedBy?: string;
}

const FOLDERS = [
  'drawings',
  'permits',
  'contracts',
  'boq',
  'certificates',
  'delivery_notes',
  'minutes',
  'other',
] as const;
const MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

/** The file goes to Spring as multipart; the record's fields go in the query string. Same name = next version. */
function send(
  projectId: string,
  file: File,
  meta: { folder: string; expiresAt?: string; offlinePin: boolean },
) {
  const qs = new URLSearchParams({
    projectId,
    folder: meta.folder,
    name: file.name,
    pinnedOffline: String(meta.offlinePin),
    ...(meta.expiresAt ? { expiresOn: meta.expiresAt } : {}),
  });
  return upload(`/documents?${qs.toString()}`, file);
}

/** Permits and insurance expiring within 30 days are shown in red. */
const soon = (d: string | undefined) => !!d && d <= daysAgo(-30);

export function DocumentsPage() {
  const can = useCan();
  const projectId = useScope((s) => s.projectId);
  const [all, setAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const q = useQuery({
    queryKey: ['documents', projectId],
    enabled: !!projectId,
    queryFn: () => api<SpringDoc[]>(`/documents?projectId=${projectId}`),
  });
  const users = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api<Record<string, unknown>[]>('/users').catch(() => [])).map(fromSpringUser),
  });
  const names = new Map((users.data ?? []).map((u) => [u.id, u.name]));
  const rows = (q.data ?? [])
    .map((d) => ({
      ...d,
      folder: d.folder.toLowerCase(),
      status: String(d.status ?? '').toLowerCase(),
      expiresAt: d.expiresOn ?? null,
      offlinePin: !!d.pinnedOffline,
      expiring: soon(d.expiresOn),
      uploadedByName: names.get(String(d.uploadedBy)) ?? null,
    }))
    .filter((d) => all || d.status !== 'superseded');
  const open = useAction(async (id: string) =>
    window.open((await api<{ url: string }>(`/documents/${id}/url`)).url, '_blank', 'noopener'),
  );
  return (
    <div>
      <PageHeader
        title="Documents"
        subtitle="Uploading a file with the same name makes a new version; older versions stay on record"
        actions={
          <>
            <ScopePicker />
            {can('documents.manage') && (
              <Button onClick={() => setAdding(true)} disabled={!projectId}>
                Upload
              </Button>
            )}
          </>
        }
      />
      <label className="mb-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show older versions
      </label>
      <ErrorNote error={open.error} />
      {q.isPending ? (
        <Skeleton />
      ) : (
        <Table
          rows={rows}
          onRowClick={(d) => open.mutate(d.id)}
          empty={<Empty title="No documents yet." />}
          columns={[
            { key: 'folder', label: 'Folder', render: (d) => d.folder.replace('_', ' ') },
            {
              key: 'name',
              label: 'Name',
              render: (d) => (
                <>
                  <b>{d.name}</b>
                  {d.status === 'superseded' && <span className="text-fg-muted"> (old)</span>}
                  {d.offlinePin && <span className="text-fg-muted"> · on phones</span>}
                </>
              ),
            },
            { key: 'version', label: 'Version', align: 'right' },
            {
              key: 'expiresAt',
              label: 'Expires',
              render: (d) => (
                <span className={d.expiring ? 'font-bold text-danger-text' : ''}>{day(d.expiresAt)}</span>
              ),
            },
            { key: 'uploadedByName', label: 'By' },
            { key: 'createdAt', label: 'Added', render: (d) => day(d.createdAt) },
          ]}
        />
      )}
      {adding && projectId && <UploadDialog projectId={projectId} onClose={() => setAdding(false)} />}
    </div>
  );
}

function UploadDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const run = useAction(
    (m: { folder: string; expiresAt?: string; offlinePin: boolean }) =>
      file ? send(projectId, file, m) : Promise.reject(new Error('Choose a file.')),
    [['documents']],
  );
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = new FormData(e.currentTarget);
    run.mutate(
      {
        folder: String(v.get('folder')),
        expiresAt: String(v.get('expiresAt') ?? '') || undefined,
        offlinePin: v.get('offlinePin') === 'on',
      },
      { onSuccess: onClose },
    );
  };
  const badType = file && !MIME.includes(file.type);
  return (
    <Dialog open onClose={onClose} title="Upload document">
      <form className="space-y-2" onSubmit={submit}>
        <Field label="File" hint="PDF or image, up to 25 MB">
          <input
            type="file"
            accept={MIME.join(',')}
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
        {badType && <p className="text-sm text-danger-text">Only PDF and image files can be uploaded.</p>}
        <Field label="Folder">
          <select name="folder" className={inputCls}>
            {FOLDERS.map((f) => (
              <option key={f} value={f}>
                {f.replace('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Expires (permits, insurance)">
          <input type="date" name="expiresAt" className={inputCls} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="offlinePin" /> Keep on site phones for offline use
        </label>
        <ErrorNote error={run.error} />
        <Button type="submit" disabled={!file || !!badType} loading={run.isPending}>
          Upload
        </Button>
      </form>
    </Dialog>
  );
}
