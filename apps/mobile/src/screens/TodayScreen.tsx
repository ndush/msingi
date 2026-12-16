import { useContext, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { fromSpringForecast, type DayForecast } from '@msingi/shared';
import { refreshForecast } from '../api';
import { useData, useLocal } from '../data';
import { LocaleContext, useT } from '../i18n';
import { findLog, siteWorkers, todayIn, type Activity, type Flag, type Material, type Site, type Store } from '../local';
import { capturePhoto } from '../photos';
import { theme } from '../theme';
import { Badge, Body, Button, Card, Chips, H2, Icon, Screen, Tile } from '../ui';
import type { ReportKind } from './ReportScreen';

export function useSites() {
  return useLocal((s) => s.list<Site>('sites'), [] as Site[]);
}

/** The foreman's home: today's log, the four things done most often, then what needs attention. */
export function TodayScreen({ siteId, setSiteId, openLog, report }: { siteId: string | null; setSiteId: (id: string) => void; openLog: () => void; report: (kind: ReportKind) => void }) {
  const t = useT();
  const { status, store, refresh } = useData();
  const sites = useSites();
  const [online, setOnline] = useState(true);
  const [photoSaved, setPhotoSaved] = useState(false);
  useEffect(() => {
    if (!siteId && sites[0]) setSiteId(sites[0].id);
  }, [siteId, sites, setSiteId]);
  // A fresh forecast after every sync; if it fails the last one kept on the phone is shown and labelled.
  useEffect(() => {
    if (!siteId) return;
    let live = true;
    void refreshForecast(store, siteId).then((ok) => { if (live) { setOnline(ok); if (ok) refresh(); } });
    return () => { live = false; };
  }, [siteId, status.lastSyncAt, store, refresh]);

  const site = sites.find((s) => s.id === siteId);
  const date = todayIn(site?.timezone);
  const view = useLocal(async (s) => {
    if (!siteId) return null;
    const log = await findLog(s, siteId, date);
    const workers = (await siteWorkers(s, siteId, date)).length;
    const present = log?.input.attendance.filter((a) => a.status !== 'absent').length ?? 0;
    const acts = new Map((await s.list<Activity>('activities')).map((a) => [a.id, a]));
    const flags = (await s.list<Flag>('activity_flags')).filter((f) => f.flag === 'delayed' || f.flag === 'at_risk' || f.flag === 'blocked');
    const flagged = flags.flatMap((f) => { const a = acts.get(f.id); return a ? [{ ...f, name: a.name }] : []; }).slice(0, 5);
    const stores = (await s.list<Store>('stores')).filter((x) => x.siteId === siteId);
    const materials = new Map((await s.list<Material>('materials')).map((m) => [m.id, m]));
    const low: string[] = [];
    for (const st of stores) for (const b of await s.stock(st.id)) {
      const m = materials.get(b.materialId);
      if (m?.reorderLevel && b.balance <= Number(m.reorderLevel)) low.push(`${m.name}: ${b.balance} ${m.unit}`);
    }
    const cached = await s.getMeta(`forecast:${siteId}`);
    const forecast = cached ? fromSpringForecast((JSON.parse(cached) as { raw: unknown }).raw).days.filter((d) => d.date >= date) : [];
    return { log, workers, present, flagged, low, forecast };
  }, null);

  if (sites.length === 0) {
    return <Screen title={t('nav.today')}><Body muted>{status.running ? t('sync.syncing') : t('today.noSite')}</Body></Screen>;
  }
  const log = view?.log;
  const pulledStatus = log?.pulled?.status;
  const takePhoto = async () => {
    if (!siteId) return;
    if (await capturePhoto(store, { siteId, purpose: 'progress' })) { setPhotoSaved(true); refresh(); }
  };
  return (
    <Screen title={t('nav.today')}>
      {sites.length > 1 && <Chips label={t('today.site')} options={sites.map((s) => [s.id, s.name] as [string, string])} value={siteId ?? undefined} onChange={setSiteId} />}
      <Body muted>{site?.name} · {new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</Body>

      <Card tone={pulledStatus === 'returned' ? 'delayed' : pulledStatus === 'approved' ? 'onTrack' : undefined}>
        {pulledStatus === 'approved' ? <Badge tone="onTrack" label={t('today.logApproved')} />
          : pulledStatus === 'returned' ? <><Badge tone="delayed" label={t('today.logReturned')} />{log?.pulled?.returnedComment ? <Body>“{log.pulled.returnedComment}”</Body> : null}</>
          : log?.submitted ? <Badge tone="info" label={t('today.logSubmitted')} /> : null}
        {log?.state && log.state !== 'synced' ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Icon name="time-outline" color={theme.colors.textMuted} /><Body muted>{t('sync.queued')}</Body></View> : null}
        {pulledStatus !== 'approved' && pulledStatus !== 'submitted' && (
          <Button icon="create" label={log ? t('today.continueLog') : t('today.startLog')} onPress={openLog} />
        )}
        <Body>{t('today.present')}: <Body bold>{view?.present ?? 0}</Body> / {view?.workers ?? 0}</Body>
      </Card>

      <View accessibilityLabel={t('today.quick')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Tile tone="danger" icon="medkit" label={t('today.reportIncident')} onPress={() => report('incident')} />
        <Tile icon="alert-circle" label={t('today.raiseIssue')} onPress={() => report('issue')} />
        <Tile icon="camera" label={t('log.takePhoto')} onPress={() => void takePhoto()} />
      </View>
      {photoSaved ? <Body muted>{t('today.photoSaved')}</Body> : null}

      <WeatherCard days={view?.forecast ?? []} online={online} />

      {view && view.flagged.length > 0 && (
        <View style={{ gap: 8 }}>
          <H2>{t('today.flagged')}</H2>
          {view.flagged.map((f) => (
            <Card key={f.id} tone={f.flag === 'at_risk' ? 'atRisk' : 'delayed'}>
              <Badge tone={f.flag === 'at_risk' ? 'atRisk' : 'delayed'} label={f.flag === 'at_risk' ? t('status.atRisk') : t('status.delayed')} />
              <Body>{f.name}</Body>
              <Body muted>{Number(f.actualPct ?? 0)}% / {Number(f.plannedPct ?? 0)}%</Body>
            </Card>
          ))}
        </View>
      )}
      {view && view.low.length > 0 && (
        <View style={{ gap: 8 }}>
          <H2>{t('today.lowStock')}</H2>
          {view.low.map((l) => <Body key={l} tone="atRisk">! {l}</Body>)}
        </View>
      )}
    </Screen>
  );
}

function WeatherCard({ days, online }: { days: DayForecast[]; online: boolean }) {
  const t = useT();
  const { locale } = useContext(LocaleContext);
  const risky = days.slice(0, 3).some((d) => d.risk);
  const icon = (d: DayForecast) => (d.risk ? 'thunderstorm' : (d.rainChancePct ?? 0) >= 50 ? 'rainy' : 'partly-sunny');
  return (
    <Card tone={risky ? 'atRisk' : undefined}>
      <H2>{t('today.weather')}</H2>
      {days.length === 0 ? <Body muted>{t('today.noForecast')}</Body> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
          {days.slice(0, 7).map((d) => (
            <View key={d.date} style={{ alignItems: 'center', gap: 2, minWidth: 56 }}>
              <Body muted>{new Date(`${d.date}T00:00:00`).toLocaleDateString(locale, { weekday: 'short' })}</Body>
              <Icon name={icon(d)} size={28} color={d.risk ? theme.status.atRisk.fill : theme.colors.text} />
              {d.maxTempC !== null ? <Body bold>{Math.round(d.maxTempC)}°</Body> : null}
              {d.rainMm !== null ? <Body muted>{Math.round(d.rainMm)} mm</Body> : null}
            </View>
          ))}
        </ScrollView>
      )}
      {risky ? <Badge tone="atRisk" label={t('today.rainRisk')} /> : null}
      {!online && days.length > 0 ? <Body muted>{t('today.lastKnown')}</Body> : null}
    </Card>
  );
}
