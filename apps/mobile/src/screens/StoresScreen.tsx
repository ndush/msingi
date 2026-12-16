import { useState } from 'react';
import { View } from 'react-native';
import { ApiRequestError, moveStock } from '../api';
import { newId, useData, useLocal } from '../data';
import { useT } from '../i18n';
import type { Material, Store } from '../local';
import { Badge, Body, Button, Card, Field, H2, Picker, Screen, Sheet, Stepper } from '../ui';

type Kind = 'issue' | 'return';

/** Balances as of the last sync. They are sums of movements on the server, never typed on the phone. */
export function StoresScreen({ siteId }: { siteId: string | null }) {
  const t = useT();
  const [moving, setMoving] = useState<{ kind: Kind; store: Store } | null>(null);
  const data = useLocal(async (s) => {
    const stores = (await s.list<Store>('stores')).filter((x) => x.siteId === siteId);
    const materials = await s.list<Material>('materials');
    return Promise.all(stores.map(async (st) => ({
      store: st,
      lines: (await s.stock(st.id)).flatMap((b) => {
        const m = materials.find((x) => x.id === b.materialId);
        return m ? [{ ...b, name: m.name, unit: m.unit, low: m.reorderLevel !== null && b.balance <= Number(m.reorderLevel) }] : [];
      }).sort((a, b) => Number(b.low) - Number(a.low) || a.name.localeCompare(b.name)),
    })));
  }, []);
  return (
    <Screen title={t('nav.stores')}>
      {data.length === 0 && <Body muted>{t('stores.empty')}</Body>}
      {data.map(({ store, lines }) => (
        <View key={store.id} style={{ gap: 8 }}>
          <H2>{store.name}</H2>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button icon="arrow-up-circle" label={t('stores.issue')} onPress={() => setMoving({ kind: 'issue', store })} /></View>
            <View style={{ flex: 1 }}><Button kind="secondary" icon="arrow-down-circle" label={t('stores.return')} onPress={() => setMoving({ kind: 'return', store })} /></View>
          </View>
          {lines.map((l) => (
            <Card key={l.materialId} tone={l.low ? 'atRisk' : undefined}>
              <Body bold>{l.name}</Body>
              <Body>{Math.round(l.balance * 100) / 100} {l.unit}</Body>
              {l.low ? <Badge tone="atRisk" label={t('stores.low')} /> : null}
            </Card>
          ))}
        </View>
      ))}
      <Sheet open={moving !== null} title={moving ? `${t(moving.kind === 'issue' ? 'stores.issue' : 'stores.return')} · ${moving.store.name}` : ''} onClose={() => setMoving(null)}>
        {moving ? <MoveForm key={`${moving.kind}:${moving.store.id}`} kind={moving.kind} store={moving.store} onDone={() => setMoving(null)} /> : null}
      </Sheet>
    </Screen>
  );
}

/** Issue to, or return from, a named person. Online only: the server checks the balance and writes the ledger line. */
function MoveForm({ kind, store, onDone }: { kind: Kind; store: Store; onDone: () => void }) {
  const t = useT();
  const { syncNow } = useData();
  const materials = useLocal((s) => s.list<Material>('materials'), [] as Material[]);
  const [id] = useState(newId); // one key per form, so a retry after a dropped connection never moves stock twice
  const [materialId, setMaterialId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [receivedBy, setReceivedBy] = useState('');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const mat = materials.find((m) => m.id === materialId);
  const ready = !!materialId && qty > 0 && receivedBy.trim().length > 1 && !busy;

  const send = async () => {
    if (!materialId) return;
    setBusy(true);
    setError(null);
    try {
      await moveStock(kind, store.id, { id, materialId, qty, receivedBy: receivedBy.trim() });
      setDone(true);
      void syncNow(); // fetch the new balance
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : t('error.offline'));
    } finally {
      setBusy(false);
    }
  };

  if (done) return <View style={{ padding: 16, gap: 16 }}><Badge tone="onTrack" label={t('stores.done')} /><Button label={t('log.close')} onPress={onDone} /></View>;
  return (
    <View style={{ padding: 16, gap: 16 }}>
      <Body muted>{t('stores.online')}</Body>
      <Button kind="secondary" icon="cube-outline" label={mat ? `${mat.name} (${mat.unit})` : t('stores.pick')} onPress={() => setPicking(true)} />
      <Stepper label={`${t('stores.qty')}${mat ? ` (${mat.unit})` : ''}`} value={qty} onChange={setQty} />
      <Field label={t('stores.receivedBy')} value={receivedBy} onChangeText={setReceivedBy} maxLength={120} />
      {error ? <Body tone="delayed">{error}</Body> : null}
      <Button icon="checkmark" label={t(kind === 'issue' ? 'stores.issue' : 'stores.return')} disabled={!ready} onPress={() => void send()} />
      <Picker open={picking} title={t('stores.pick')} onClose={() => setPicking(false)}
        items={materials.map((m) => ({ id: m.id, label: m.name, sub: `${m.code} · ${m.unit}` }))}
        onPick={(m) => { setMaterialId(m); setPicking(false); }} />
    </View>
  );
}
