import Ionicons from '@expo/vector-icons/Ionicons';
import { BarlowSemiCondensed_700Bold } from '@expo-google-fonts/barlow-semi-condensed';
import { Inter_400Regular, Inter_600SemiBold } from '@expo-google-fonts/inter';
import type { Locale, MessageKey } from '@msingi/shared';
import { useFonts } from 'expo-font';
import * as SecureStore from './secure';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { clearSession, restoreSession } from './api';
import { DataProvider, useData } from './data';
import { deviceLocale, LocaleContext, useT } from './i18n';
import { LogWizard } from './screens/LogWizard';
import { MoreScreen } from './screens/MoreScreen';
import { ReportScreen, type ReportKind } from './screens/ReportScreen';
import { StoresScreen } from './screens/StoresScreen';
import { SyncBar } from './screens/SyncBar';
import { TodayScreen } from './screens/TodayScreen';
import { SignInScreen } from './SignInScreen';
import { theme } from './theme';
import { Icon, TextScale, type IconName } from './ui';

void SplashScreen.preventAutoHideAsync();

type Tab = 'today' | 'log' | 'report' | 'stores' | 'more';
const TABS: [Tab, MessageKey, IconName][] = [['today', 'nav.today', 'home'], ['log', 'nav.log', 'create'], ['report', 'nav.report', 'warning'], ['stores', 'nav.stores', 'cube'], ['more', 'nav.more', 'menu']];
const PREFS = 'msingi.prefs';

function Main({ onSignedOut, largeText, setLargeText }: { onSignedOut: () => void; largeText: boolean; setLargeText: (v: boolean) => void }) {
  const t = useT();
  const { store } = useData();
  const [tab, setTab] = useState<Tab>('today');
  const [reportKind, setReportKind] = useState<ReportKind>('incident');
  const [siteId, setSiteId] = useState<string | null>(null);
  const signOut = async () => {
    await clearSession();
    await store.wipe();
    onSignedOut();
  };
  return (
    <SafeAreaView style={s.root}>
      <SyncBar />
      <View style={{ flex: 1 }}>
        {(tab === 'today' || (tab === 'log' && !siteId)) && <TodayScreen siteId={siteId} setSiteId={setSiteId} openLog={() => setTab('log')} report={(k) => { setReportKind(k); setTab('report'); }} />}
        {tab === 'log' && siteId && <LogWizard key={siteId} siteId={siteId} onDone={() => setTab('today')} />}
        {tab === 'report' && <ReportScreen key={reportKind} siteId={siteId} kind={reportKind} />}
        {tab === 'stores' && <StoresScreen siteId={siteId} />}
        {tab === 'more' && <MoreScreen largeText={largeText} setLargeText={setLargeText} onSignOut={() => void signOut()} />}
      </View>
      <View style={s.nav} accessibilityRole="tablist">
        {TABS.map(([key, label, icon]) => {
          const on = tab === key;
          return (
            <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(key)} style={[s.tab, on && s.tabOn]}>
              <Icon name={on ? icon : (`${icon}-outline` as IconName)} size={24} color={on ? '#FFFFFF' : theme.charcoal[300]} />
              <Text style={[s.tabText, on && s.on]}>{t(label)}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export function App() {
  // Fonts are bundled with the app (no network needed on site).
  const [fontsLoaded] = useFonts({ BarlowSemiCondensed_700Bold, Inter_400Regular, Inter_600SemiBold, ...Ionicons.font });
  const [locale, setLocaleState] = useState<Locale>(deviceLocale());
  const [largeText, setLargeTextState] = useState(false);
  const [session, setSession] = useState<'unknown' | 'signedIn' | 'signedOut'>('unknown');

  useEffect(() => {
    void SecureStore.getItemAsync(PREFS).then((raw) => {
      const p = JSON.parse(raw ?? '{}') as { locale?: Locale; largeText?: boolean };
      if (p.locale) setLocaleState(p.locale);
      setLargeTextState(!!p.largeText);
    });
    void restoreSession().then((r) => setSession(r === 'signedOut' ? 'signedOut' : 'signedIn'));
  }, []);
  useEffect(() => {
    if (fontsLoaded && session !== 'unknown') void SplashScreen.hideAsync();
  }, [fontsLoaded, session]);

  const savePrefs = useCallback((p: { locale: Locale; largeText: boolean }) => void SecureStore.setItemAsync(PREFS, JSON.stringify(p)), []);
  const localeValue = useMemo(() => ({ locale, setLocale: (l: Locale) => { setLocaleState(l); savePrefs({ locale: l, largeText }); } }), [locale, largeText, savePrefs]);
  const setLargeText = (v: boolean) => { setLargeTextState(v); savePrefs({ locale, largeText: v }); };
  const signedOut = useCallback(() => setSession('signedOut'), []);

  if (!fontsLoaded || session === 'unknown') return null;
  return (
    <LocaleContext.Provider value={localeValue}>
      <TextScale.Provider value={largeText ? 1.25 : 1}>
        <StatusBar style={session === 'signedIn' ? 'dark' : 'light'} />
        {session === 'signedIn' ? (
          <DataProvider onSignedOut={signedOut}>
            <Main onSignedOut={signedOut} largeText={largeText} setLargeText={setLargeText} />
          </DataProvider>
        ) : (
          <SignInScreen onSignedIn={() => setSession('signedIn')} />
        )}
      </TextScale.Provider>
    </LocaleContext.Provider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  nav: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: theme.colors.border, backgroundColor: theme.charcoal[900] },
  tab: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabOn: { borderTopWidth: 3, borderTopColor: theme.orange[500] },
  tabText: { fontFamily: theme.font.bodyBold, fontSize: theme.font.size.sm, color: theme.charcoal[300] },
  on: { color: '#FFFFFF' },
});
