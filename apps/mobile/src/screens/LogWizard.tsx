import { CONDITIONS } from '@msingi/shared';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { ApiRequestError, post } from '../api';
import { newId, useData, useLocal } from '../data';
import { useT } from '../i18n';
import { findLog, LOG_STEPS, logChecks, siteActivities, siteWorkers, todayIn, type Activity, type Attendance, type Equipment, type Incident, type LogInput, type Material, type Site, type Store, type WorkEntry } from '../local';
import { capturePhoto } from '../photos';
import type { SqliteStore } from '../sync/sqlite';
import { theme } from '../theme';
import { Badge, Body, Button, Card, Chips, Field, H2, Icon, Picker, Screen, SearchBox, Sheet, Stepper, StepBar, useLabel } from '../ui';
import { ReportScreen } from './ReportScreen';

const STEPS = LOG_STEPS;
const step = (k: (typeof STEPS)[number]) => STEPS.indexOf(k);

const blank = (siteId: string, logDate: string): LogInput => ({
  id: newId(), siteId, logDate, incidentReported: false,
  weather: { morning: 'sunny', midday: 'sunny', afternoon: 'sunny', rainHours: 0, workStopped: 'none', hoursLost: 0 },
  attendance: [], activities: [], materials: [], equipment: [],
});

const photoCount = async (s: SqliteStore, logId: string) =>
  (await s.db.getFirstAsync<{ n: number }>(`SELECT count(*) AS n FROM photos WHERE json_extract(meta, '$.logId') = ?`, logId))?.n ?? 0;

/** An incident pointing at this log, sent or still on the phone: blueprint 5.3, and Spring refuses the submit (INCIDENT_REQUIRED) without one. */
async function incidentOpened(s: SqliteStore, logId: string) {
  const local = (await s.outboxIn(['queued', 'pushing', 'synced', 'rejected', 'conflict'])).filter((o) => o.entity === 'incident').map((o) => o.data);
  const pulled = await s.list<Incident>('incidents');
  return [...local, ...pulled].some((i) => (i as { logId?: unknown }).logId === logId);
}

/** Daily log in about five minutes: one task per screen, saved on the phone at every step. */
export function LogWizard({ siteId, onDone }: { siteId: string; onDone: () => void }) {
  const t = useT();
  const label = useLabel();
  const { save, store } = useData();
  const sites = useLocal((s) => s.list<Site>('sites'), [] as Site[]);
  const tz = sites.find((s) => s.id === siteId)?.timezone;
  const date = todayIn(tz);
  const [log, setLog] = useState<LogInput | null>(null);
  const [base, setBase] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const [at, setAt] = useState(0);
  const [confirm, setConfirm] = useState(false);
  // Stable across renders, so memoised attendance rows only re-render when their own worker changes.
  const edit = useCallback((fn: (l: LogInput) => Partial<LogInput>) => setLog((l) => (l ? { ...l, ...fn(l) } : l)), []);
  // What the phone knows (re-read after every save); the checks themselves follow every keystroke.
  const ctx = useLocal(async (s) => ({
    workers: (await siteWorkers(s, siteId, date)).length,
    photos: log ? await photoCount(s, log.id) : 0,
    incidentOpened: log ? await incidentOpened(s, log.id) : false,
  }), { workers: 0, photos: 0, incidentOpened: false });

  useEffect(() => {
    void findLog(store, siteId, date).then((found) => {
      setLog(found?.input ?? blank(siteId, date));
      setBase(found?.pulled?.rowVersion ?? null);
      setLocked(found?.pulled?.status === 'approved' || found?.pulled?.status === 'submitted');
    });
  }, [store, siteId, date]);

  if (!log) return null;
  if (locked) return <Screen title={t('nav.log')}><Body>{t('log.locked')}</Body><Button kind="secondary" label={t('log.back')} onPress={onDone} /></Screen>;

  const update = (patch: Partial<LogInput>) => setLog({ ...log, ...patch });
  const persist = (submit: boolean) => save('daily_log', { ...log, submit } as unknown as Record<string, unknown> & { id: string }, base);
  // Saving on every move keeps the draft safe and re-runs the review checks.
  const go = async (to: number) => {
    await persist(false);
    setAt(Math.max(0, Math.min(to, STEPS.length - 1)));
  };
  const checks = logChecks(log, ctx);
  const blocked = checks.some((c) => c.blocking);

  const footer = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <View style={{ flex: 1 }}><Button kind="secondary" icon="arrow-back" label={t('log.back')} onPress={() => (at === 0 ? void persist(false).then(onDone) : void go(at - 1))} /></View>
      <View style={{ flex: 2 }}>
        {at < STEPS.length - 1 ? <Button icon="arrow-forward" label={t('log.next')} onPress={() => void go(at + 1)} />
          : <Button icon="send" label={t('log.submit')} disabled={blocked} onPress={() => setConfirm(true)} />}
      </View>
    </View>
  );

  return (
    <Screen title={`${at + 1}/${STEPS.length} · ${t(STEPS[at] ?? 'log.review')}`} footer={footer} scroll={at !== step('log.attendance')}>
      <StepBar count={STEPS.length} at={at} label={t(STEPS[at] ?? 'log.review')} />
      {at === step('log.weather') && <WeatherStep log={log} update={update} />}
      {at === step('log.attendance') && <AttendanceStep log={log} edit={edit} date={date} />}
      {at === step('log.work') && <WorkStep log={log} update={update} date={date} />}
      {at === step('log.materials') && <MaterialsStep log={log} update={update} />}
      {at === step('log.equipment') && <EquipmentStep log={log} update={update} />}
      {at === step('log.problems') && <ProblemsStep log={log} update={update} persist={() => persist(false)} />}
      {at === step('log.photos') && <PhotosStep log={log} persist={() => persist(false)} />}
      {at === step('log.review') && <ReviewStep log={log} update={update} label={label} onSave={() => persist(false)} checks={checks} fix={(n) => void go(n)} />}
      <Sheet open={confirm} title={t('log.confirmTitle')} onClose={() => setConfirm(false)}>
        <View style={{ padding: 16, gap: 16 }}>
          <Body>{t('log.confirmBody')}</Body>
          <Button icon="send" label={t('log.submit')} onPress={() => { setConfirm(false); void persist(true).then(onDone); }} />
          <Button kind="secondary" label={t('log.back')} onPress={() => setConfirm(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

type StepProps = { log: LogInput; update: (p: Partial<LogInput>) => void };

function WeatherStep({ log, update }: StepProps) {
  const t = useT();
  const label = useLabel();
  const w = log.weather;
  const conds = CONDITIONS.map((c) => [c, label(`cond.${c}`)] as [string, string]);
  const set = (p: Partial<LogInput['weather']>) => update({ weather: { ...w, ...p } });
  return (
    <>
      {(['morning', 'midday', 'afternoon'] as const).map((part) => (
        <View key={part} style={{ gap: 6 }}><H2>{t(`log.${part}`)}</H2><Chips label={t(`log.${part}`)} options={conds} value={w[part]} onChange={(v) => set({ [part]: v })} /></View>
      ))}
      <Stepper label={t('log.rainHours')} value={w.rainHours} onChange={(v) => set({ rainHours: v })} step={0.5} max={24} />
      <H2>{t('log.stopped')}</H2>
      <Chips label={t('log.stopped')} value={w.workStopped} onChange={(v) => set({ workStopped: v, hoursLost: v === 'none' ? 0 : v === 'full' ? 8 : w.hoursLost })}
        options={[['none', t('log.stoppedNone')], ['partial', t('log.stoppedPartial')], ['full', t('log.stoppedFull')]]} />
      {w.workStopped !== 'none' && <Stepper label={t('log.hoursLost')} value={w.hoursLost} onChange={(v) => set({ hoursLost: v })} step={0.5} max={24} />}
    </>
  );
}

const freshAttendance = (workerId: string): Attendance => ({ id: newId(), workerId, status: 'present', hours: 8, overtimeHours: 0 });
const HOURS = { present: 8, half_day: 4, absent: 0 } as const;
/** One tap moves a worker on: not marked → present → half day → absent → present. */
const NEXT = { present: 'half_day', half_day: 'absent', absent: 'present' } as const;

type Row = { kind: 'trade'; trade: string } | { kind: 'worker'; worker: { id: string; name: string; trade: string } };

/** Up to a few hundred workers: a virtualised list grouped by trade, so a 2 GB phone only draws the rows on screen. */
function AttendanceStep({ log, edit, date }: { log: LogInput; edit: (fn: (l: LogInput) => Partial<LogInput>) => void; date: string }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [picking, setPicking] = useState<string | null>(null);
  const workers = useLocal((s) => siteWorkers(s, log.siteId, date), []);
  const acts = useLocal((s) => siteActivities(s, log.siteId, date), [] as Activity[]);
  const actName = useMemo(() => new Map(acts.map((a) => [a.id, a.name])), [acts]);
  const byWorker = useMemo(() => new Map(log.attendance.map((a) => [a.workerId, a])), [log.attendance]);
  const set = useCallback((workerId: string, p: Partial<Attendance>) => edit((l) => {
    const cur = l.attendance.find((a) => a.workerId === workerId) ?? freshAttendance(workerId);
    const merged = { ...cur, ...p, ...(p.status ? { hours: HOURS[p.status] } : {}) };
    return { attendance: [...l.attendance.filter((a) => a.workerId !== workerId), merged] };
  }), [edit]);
  const cycle = useCallback((workerId: string, cur: Attendance | undefined) => set(workerId, { status: cur ? NEXT[cur.status] : 'present' }), [set]);
  const allPresent = () => edit((l) => {
    const have = new Map(l.attendance.map((a) => [a.workerId, a]));
    return { attendance: workers.map((w) => have.get(w.id) ?? freshAttendance(w.id)) };
  });
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const shown = workers.filter((w) => !needle || `${w.name} ${w.trade}`.toLowerCase().includes(needle))
      .sort((a, b) => a.trade.localeCompare(b.trade) || a.name.localeCompare(b.name));
    const out: Row[] = [];
    for (const w of shown) {
      if (out.length === 0 || (out.at(-1)?.kind === 'worker' && (out.at(-1) as { worker: { trade: string } }).worker.trade !== w.trade)) out.push({ kind: 'trade', trade: w.trade });
      out.push({ kind: 'worker', worker: w });
    }
    return out;
  }, [workers, q]);
  const present = log.attendance.filter((a) => a.status !== 'absent').length;
  return (
    <>
      <FlatList
        data={rows}
        keyExtractor={(r) => (r.kind === 'trade' ? `t:${r.trade}` : r.worker.id)}
        renderItem={({ item }) => item.kind === 'trade'
          ? <H2>{item.trade.replace('_', ' ')}</H2>
          : <AttendanceRow worker={item.worker} a={byWorker.get(item.worker.id)} activity={actName.get(byWorker.get(item.worker.id)?.activityId ?? '')} set={set} cycle={cycle} pick={setPicking} />}
        ListHeaderComponent={(
          <View style={{ gap: 12 }}>
            <Body bold>{t('log.present')}: {present} / {workers.length}</Body>
            <SearchBox value={q} onChange={setQ} placeholder={t('log.search')} />
            <Button kind="secondary" icon="checkmark-done" label={`${t('log.allPresent')} (${workers.length})`} onPress={allPresent} />
            <Body muted>{t('log.tapToChange')}</Body>
          </View>
        )}
        contentContainerStyle={{ gap: 12, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        windowSize={5}
        removeClippedSubviews
      />
      <Picker open={picking !== null} title={t('log.activity')} items={acts.map((a) => ({ id: a.id, label: a.name, sub: a.code }))}
        onClose={() => setPicking(null)} onPick={(activityId) => { if (picking) set(picking, { activityId }); setPicking(null); }} />
    </>
  );
}

const TONE = { present: 'onTrack', half_day: 'atRisk', absent: 'delayed' } as const;

const AttendanceRow = memo(function AttendanceRow({ worker: w, a, activity, set, cycle, pick }: {
  worker: { id: string; name: string; trade: string }; a: Attendance | undefined; activity: string | undefined;
  set: (workerId: string, p: Partial<Attendance>) => void; cycle: (workerId: string, a: Attendance | undefined) => void; pick: (workerId: string) => void;
}) {
  const t = useT();
  const word = { present: t('log.present'), half_day: t('log.halfDay'), absent: t('log.absent') };
  return (
    <Card tone={a ? TONE[a.status] : undefined}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${w.name}: ${a ? word[a.status] : '—'}`} onPress={() => cycle(w.id, a)}
        style={{ minHeight: theme.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flex: 1 }}><Body bold>{w.name}</Body></View>
        {a ? <Badge tone={TONE[a.status]} label={word[a.status]} /> : <Icon name="ellipse-outline" size={28} color={theme.colors.textMuted} />}
      </Pressable>
      {a && a.status !== 'absent' && (
        <>
          <Pressable accessibilityRole="button" onPress={() => pick(w.id)} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="hammer-outline" color={theme.colors.textMuted} />
            <Body muted={!activity}>{activity ?? t('log.chooseWork')}</Body>
          </Pressable>
          <Stepper label={t('log.overtime')} value={a.overtimeHours} onChange={(v) => set(w.id, { overtimeHours: v })} max={12} />
        </>
      )}
      {a && a.overtimeHours > 0 && <Field label={t('log.overtimeNote')} value={a.overtimeNote ?? ''} onChangeText={(v) => set(w.id, { overtimeNote: v })} />}
    </Card>
  );
});

function WorkStep({ log, update, date }: StepProps & { date: string }) {
  const t = useT();
  const acts = useLocal((s) => siteActivities(s, log.siteId, date), []);
  const byAct = new Map(log.activities.map((a) => [a.activityId, a]));
  const set = (activityId: string, p: Partial<WorkEntry>) => {
    const merged = { ...(byAct.get(activityId) ?? { id: newId(), activityId }), ...p };
    const keep = merged.qtyDone !== undefined && merged.qtyDone > 0 || merged.pctStep !== undefined;
    update({ activities: [...log.activities.filter((a) => a.activityId !== activityId), ...(keep ? [merged] : [])] });
  };
  if (acts.length === 0) return <Body muted>{t('log.nothing')}</Body>;
  return (
    <>
      {acts.map((a) => {
        const e = byAct.get(a.id);
        return (
          <Card key={a.id} tone={e ? 'onTrack' : undefined}>
            <Body bold>{a.name}</Body>
            <Body muted>{a.code} · {Number(a.plannedQty)} {a.qtyUnit}</Body>
            <Stepper label={`${t('log.qtyDone')} (${a.qtyUnit})`} value={e?.qtyDone ?? 0} onChange={(v) => set(a.id, { qtyDone: v, pctStep: undefined })} />
            <Body muted>{t('log.orStep')}</Body>
            <Chips label={a.name} value={e?.pctStep === undefined ? undefined : (String(e.pctStep) as '0')} onChange={(v) => set(a.id, { pctStep: Number(v) as WorkEntry['pctStep'], qtyDone: undefined })}
              options={(['0', '25', '50', '75', '100'] as const).map((p) => [p, `${p}%`])} />
          </Card>
        );
      })}
    </>
  );
}

function MaterialsStep({ log, update }: StepProps) {
  const t = useT();
  const stores = useLocal(async (s) => (await s.list<Store>('stores')).filter((x) => x.siteId === log.siteId), [] as Store[]);
  const materials = useLocal((s) => s.list<Material>('materials'), [] as Material[]);
  const [picking, setPicking] = useState(false);
  const storeId = stores[0]?.id;
  const setQty = (materialId: string, qtyUsed: number) =>
    update({ materials: log.materials.map((m) => (m.materialId === materialId ? { ...m, qtyUsed } : m)).filter((m) => m.qtyUsed > 0) });
  return (
    <>
      {log.materials.map((m) => {
        const mat = materials.find((x) => x.id === m.materialId);
        return <Stepper key={m.id} label={`${mat?.name ?? ''} (${mat?.unit ?? ''})`} value={m.qtyUsed} onChange={(v) => setQty(m.materialId, v)} />;
      })}
      {storeId ? <Button kind="secondary" icon="add" label={t('log.addMaterial')} onPress={() => setPicking(true)} /> : <Body muted>{t('stores.empty')}</Body>}
      <Picker open={picking} title={t('log.addMaterial')} onClose={() => setPicking(false)}
        items={materials.filter((m) => !log.materials.some((x) => x.materialId === m.id)).map((m) => ({ id: m.id, label: m.name, sub: `${m.code} · ${m.unit}` }))}
        onPick={(materialId) => {
          setPicking(false);
          if (storeId) update({ materials: [...log.materials, { id: newId(), materialId, storeId, qtyUsed: 1 }] });
        }} />
    </>
  );
}

/** Hours used and idle per machine, so hired equipment standing idle shows up (blueprint 13.2). */
function EquipmentStep({ log, update }: StepProps) {
  const t = useT();
  const kit = useLocal(async (s) => (await s.list<Equipment>('equipment')).filter((e) => e.siteId === log.siteId || !e.siteId).sort((a, b) => a.name.localeCompare(b.name)), [] as Equipment[]);
  const by = new Map(log.equipment.map((e) => [e.equipmentId, e]));
  const set = (equipmentId: string, p: { hoursUsed?: number; idleHours?: number }) => {
    const merged = { ...(by.get(equipmentId) ?? { id: newId(), equipmentId, hoursUsed: 0, idleHours: 0 }), ...p };
    const keep = merged.hoursUsed > 0 || merged.idleHours > 0;
    update({ equipment: [...log.equipment.filter((e) => e.equipmentId !== equipmentId), ...(keep ? [merged] : [])] });
  };
  if (kit.length === 0) return <Body muted>{t('log.equipmentNone')}</Body>;
  return (
    <>
      {kit.map((e) => (
        <Card key={e.id} tone={by.has(e.id) ? 'onTrack' : undefined}>
          <Body bold>{e.name}</Body>
          <Stepper label={t('log.hoursUsed')} value={by.get(e.id)?.hoursUsed ?? 0} onChange={(v) => set(e.id, { hoursUsed: v })} step={0.5} max={24} />
          <Stepper label={t('log.idleHours')} value={by.get(e.id)?.idleHours ?? 0} onChange={(v) => set(e.id, { idleHours: v })} step={0.5} max={24} />
        </Card>
      ))}
    </>
  );
}

/** Incident yes/no (blueprint 5.3: a ticked incident must be opened before the log goes) and problems raised today. */
function ProblemsStep({ log, update, persist }: StepProps & { persist: () => Promise<void> }) {
  const t = useT();
  const { refresh } = useData();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const close = () => { setOpen(false); refresh(); };
  return (
    <>
      <H2>{t('log.incidentQ')}</H2>
      <Chips label={t('log.incidentQ')} value={log.incidentReported ? 'yes' : 'no'} onChange={(v) => update({ incidentReported: v === 'yes' })}
        options={[['no', t('log.no')], ['yes', t('log.yes')]]} />
      {log.incidentReported && (opened ? <Badge tone="onTrack" label={t('log.incidentOpened')} />
        : <Button icon="medkit" label={t('log.incidentOpen')} onPress={() => void persist().then(() => setOpen(true))} />)}
      <Sheet open={open} title={t('today.reportIncident')} onClose={close}>
        {open ? <ReportScreen siteId={log.siteId} logId={log.id} onSaved={() => setOpened(true)} /> : null}
      </Sheet>
    </>
  );
}

function PhotosStep({ log, persist }: { log: LogInput; persist: () => Promise<void> }) {
  const t = useT();
  const { store, refresh, rev } = useData();
  const count = useLocal((s) => photoCount(s, log.id), 0);
  const take = async () => {
    await persist(); // the log must exist before its photos
    if (await capturePhoto(store, { siteId: log.siteId, logId: log.id, purpose: log.weather.workStopped !== 'none' ? 'weather_stoppage' : 'progress' })) refresh();
  };
  return (
    <>
      <Button icon="camera" label={t('log.takePhoto')} onPress={() => void take()} />
      <Body key={rev}>{count} {t('log.photoCount')}</Body>
    </>
  );
}

function ReviewStep({ log, update, label, onSave, checks, fix }: StepProps & { label: (k: string) => string; onSave: () => Promise<void>; checks: ReturnType<typeof logChecks>; fix: (step: number) => void }) {
  const t = useT();
  const [suggestion, setSuggestion] = useState<{ notes?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const present = log.attendance.filter((a) => a.status !== 'absent').length;
  const suggest = async () => {
    setError(null);
    try {
      const r = await post<{ suggestion?: string | null }>('/ai/log-suggestion', { note: log.notes ?? '' });
      setSuggestion(r.suggestion ? { notes: r.suggestion } : null);
    } catch (e) {
      // The server's own words when it answered (e.g. "Suggestions are not switched on"); offline otherwise.
      setError(e instanceof ApiRequestError ? e.body.message : t('error.offline'));
    }
  };
  return (
    <>
      <Card tone={checks.some((c) => c.blocking) ? 'delayed' : checks.length ? 'atRisk' : 'onTrack'}>
        <H2>{t('log.warnings')}</H2>
        {checks.length === 0 ? <Badge tone="onTrack" label={t('log.allGood')} /> : checks.map((c) => (
          <View key={c.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name={c.blocking ? 'close-circle' : 'alert-circle'} color={theme.status[c.blocking ? 'delayed' : 'atRisk'].fill} />
            <View style={{ flex: 1 }}><Body>{c.count ? `${c.count} ` : ''}{t(c.key)}</Body></View>
            {c.step !== STEPS.length - 1 ? <Button kind="secondary" label={t('log.fix')} onPress={() => fix(c.step)} /> : null}
          </View>
        ))}
      </Card>
      <Card>
        <Body>{t('log.weather')}: {label(`cond.${log.weather.morning}`)} / {label(`cond.${log.weather.midday}`)} / {label(`cond.${log.weather.afternoon}`)}</Body>
        <Body>{t('log.attendance')}: {present}</Body>
        <Body>{t('log.work')}: {log.activities.length}</Body>
        <Body>{t('log.materials')}: {log.materials.length}</Body>
        <Body>{t('log.equipment')}: {log.equipment.length}</Body>
      </Card>
      {present === 0 && log.activities.length === 0 && <Field label={t('log.noWork')} value={log.noWorkReason ?? ''} onChangeText={(v) => update({ noWorkReason: v || undefined })} />}
      <Field label={t('log.notes')} multiline value={log.notes ?? ''} onChangeText={(v) => update({ notes: v || undefined })} />
      {log.notes ? <Button kind="secondary" icon="sparkles" label={t('log.suggest')} onPress={() => void suggest()} /> : null}
      {error ? <Body tone="atRisk">{error}</Body> : null}
      {suggestion?.notes ? (
        <Card tone="atRisk">
          <Badge tone="atRisk" label={t('log.aiLabel')} />
          <Text>{suggestion.notes}</Text>
          <Button kind="secondary" label={t('log.useSuggestion')} onPress={() => { update({ notes: suggestion.notes }); setSuggestion(null); }} />
        </Card>
      ) : null}
      <Field label={t('log.visitors')} value={log.visitors ?? ''} onChangeText={(v) => update({ visitors: v || undefined })} />
      <Button kind="secondary" icon="save-outline" label={t('log.saveDraft')} onPress={() => void onSave().then(() => Alert.alert(t('log.saved')))} />
    </>
  );
}
