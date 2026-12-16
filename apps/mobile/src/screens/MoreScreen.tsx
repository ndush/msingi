import { useContext } from 'react';
import { Alert, Switch, View } from 'react-native';
import { resolveConflict } from '../api';
import { useData, useLocal } from '../data';
import { LocaleContext, useT } from '../i18n';
import { Body, Button, Card, Chips, H2, Screen } from '../ui';

export function MoreScreen({ largeText, setLargeText, onSignOut }: { largeText: boolean; setLargeText: (v: boolean) => void; onSignOut: () => void }) {
  const t = useT();
  const { locale, setLocale } = useContext(LocaleContext);
  const { status, store, refresh } = useData();
  const problems = useLocal((s) => s.outboxIn(['conflict', 'rejected']), []);
  const label = (k: string | null) => (k ? t(`error.${k}` as 'error.conflict') || k : '');

  /** The server kept both versions (sync_conflicts); the person who made the later edit chooses. */
  const resolve = async (p: { id: string; rev: number }, keep: 'client' | 'server') => {
    try {
      const base = await resolveConflict(p.id, keep);
      if (base === null) await store.discard(p.id); // the next pull brings the version that was kept
      else await store.markOutbox(p.id, p.rev, { state: 'queued', baseVersion: base, error: null, server: null, nextAt: 0, attempts: 0 });
      refresh();
    } catch {
      Alert.alert(t('error.offline'));
    }
  };

  const signOut = () => {
    if (status.queued + status.photos === 0) return onSignOut();
    Alert.alert(t('more.signOut'), t('more.signOutWarning'), [{ text: t('log.back'), style: 'cancel' }, { text: t('more.signOut'), style: 'destructive', onPress: onSignOut }]);
  };

  return (
    <Screen title={t('nav.more')}>
      <Card>
        <Body>{t('sync.lastSync')}: {status.lastSyncAt ? new Date(status.lastSyncAt).toLocaleString() : t('sync.never')}</Body>
        <Body>{t('sync.queued')}: {status.queued}</Body>
        <Body>{t('sync.photosPending')}: {status.photos}</Body>
      </Card>
      {problems.length > 0 && <H2>{t('sync.conflict')}</H2>}
      {problems.map((p) => (
        <Card key={p.id} tone="delayed">
          <Body bold>{p.entity === 'daily_log' ? `${t('nav.log')} ${String(p.data.logDate ?? '')}` : String(p.data.title ?? p.data.description ?? p.entity)}</Body>
          {p.state === 'conflict' ? (
            <>
              <Body>{t('more.conflictHelp')}</Body>
              <Button label={t('more.keepMine')} onPress={() => void resolve(p, 'client')} />
              <Button kind="secondary" label={t('more.keepOffice')} onPress={() => void resolve(p, 'server')} />
            </>
          ) : (
            <>
              <Body tone="delayed">{t('sync.rejected')}: {label(p.error)}</Body>
              <Button kind="secondary" label={t('more.keepOffice')} onPress={() => void store.discard(p.id).then(refresh)} />
            </>
          )}
        </Card>
      ))}
      <H2>{t('more.language')}</H2>
      <Chips label={t('more.language')} value={locale} onChange={setLocale} options={[['en', 'English'], ['sw', 'Kiswahili']]} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 }}>
        <Body>{t('more.largeText')}</Body>
        <Switch accessibilityLabel={t('more.largeText')} value={largeText} onValueChange={setLargeText} />
      </View>
      <Button kind="secondary" icon="log-out-outline" label={t('more.signOut')} onPress={signOut} />
    </Screen>
  );
}
