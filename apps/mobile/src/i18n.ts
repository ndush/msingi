import { t, type Locale, type MessageKey } from '@msingi/shared';
import { getLocales } from 'expo-localization';
import { createContext, useContext } from 'react';

export const deviceLocale = (): Locale => (getLocales()[0]?.languageCode === 'sw' ? 'sw' : 'en');
export const LocaleContext = createContext<{ locale: Locale; setLocale: (l: Locale) => void }>({ locale: 'en', setLocale: () => undefined });

export function useT(): (key: MessageKey) => string {
  const { locale } = useContext(LocaleContext);
  return (key) => t(locale, key);
}
