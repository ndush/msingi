import { INCIDENT_TYPES, ISSUE_CATEGORIES } from '@msingi/shared';
import { useState } from 'react';
import { newId, useData } from '../data';
import { useT } from '../i18n';
import { capturePhoto } from '../photos';
import { Badge, Body, Button, Chips, Field, Screen, useLabel } from '../ui';

export type ReportKind = 'incident' | 'issue';
const SEVERITY = ['low', 'medium', 'high', 'critical'] as const;

/** Incident or a problem stopping work, reported offline. Saved first, sent when there is network. */
/** `logId`: opened from the log wizard. Spring only accepts a log that reports an incident once an incident points at it. */
export function ReportScreen({ siteId, logId, kind: initialKind = 'incident', onSaved }: { siteId: string | null; logId?: string; kind?: ReportKind; onSaved?: () => void }) {
  const t = useT();
  const label = useLabel();
  const { save, store } = useData();
  const [id, setId] = useState(newId);
  const [kind, setKind] = useState<ReportKind>(initialKind);
  const [type, setType] = useState<string | undefined>();
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<string | undefined>();
  const [text, setText] = useState('');
  const [extra, setExtra] = useState('');
  const [photos, setPhotos] = useState(0);
  const [done, setDone] = useState(false);

  if (!siteId) return <Screen title={t('nav.report')}><Body muted>{t('today.noSite')}</Body></Screen>;
  const isIssue = kind === 'issue';
  const ready = !!type && (isIssue ? title.trim().length > 2 && !!severity : text.trim().length > 2);

  const send = async () => {
    if (!ready || !type) return;
    if (isIssue) await save('issue', { id, siteId, title: title.trim(), category: type, severity, ...(text.trim() ? { description: text.trim() } : {}) });
    else await save('incident', { id, siteId, type, occurredAt: new Date().toISOString(), description: text.trim(), ...(extra.trim() ? { immediateAction: extra.trim() } : {}), ...(logId ? { logId } : {}) });
    setDone(true);
    onSaved?.();
  };
  const reset = () => {
    setType(undefined); setTitle(''); setSeverity(undefined); setText(''); setExtra(''); setPhotos(0); setDone(false); setId(newId());
  };
  if (done) return <Screen title={t('nav.report')}><Badge tone="onTrack" label={t('report.saved')} /><Button kind="secondary" label={t('log.back')} onPress={reset} /></Screen>;

  return (
    <Screen title={t('nav.report')} footer={<Button icon="send" label={t('report.send')} disabled={!ready} onPress={() => void send()} />}>
      <Chips label={t('nav.report')} value={kind} onChange={(k) => { setKind(k); setType(undefined); }} options={[['incident', t('report.incident')], ['issue', t('report.issue')]]} />
      {isIssue ? (
        <>
          <Field label={t('report.title')} value={title} onChangeText={setTitle} maxLength={200} />
          <Chips label={t('report.type')} value={type} onChange={setType} options={ISSUE_CATEGORIES.map((x) => [x, label(`category.${x}`)] as [string, string])} />
          <Chips label={t('report.severity')} value={severity} onChange={setSeverity} options={SEVERITY.map((x) => [x, label(`severity.${x}`)] as [string, string])} />
          <Field label={t('report.what')} multiline value={text} onChangeText={setText} />
        </>
      ) : (
        <>
          <Chips label={t('report.type')} value={type} onChange={setType} options={INCIDENT_TYPES.map((x) => [x, label(`incident.${x}`)] as [string, string])} />
          <Field label={t('report.what')} multiline value={text} onChangeText={setText} />
          <Field label={t('report.immediate')} multiline value={extra} onChangeText={setExtra} />
        </>
      )}
      <Button kind="secondary" icon="camera" label={t('log.takePhoto')} onPress={() => void capturePhoto(store, { siteId, refId: id, purpose: kind }).then((p) => p && setPhotos((n) => n + 1))} />
      {photos > 0 ? <Body muted>{photos} {t('log.photos')}</Body> : null}
    </Screen>
  );
}
