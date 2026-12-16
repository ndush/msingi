import { t as translate, type Locale, type MessageKey } from '@msingi/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface LocaleState {
  locale: Locale;
  setLocale: (l: Locale) => void;
}

export const useLocale = create<LocaleState>()(
  persist((set) => ({ locale: 'en', setLocale: (locale) => set({ locale }) }), { name: 'msingi-locale' }),
);

/** Translation hook: every visible string goes through a key, never hard-coded text. */
export function useT(): (key: MessageKey) => string {
  const locale = useLocale((s) => s.locale);
  return (key) => translate(locale, key);
}
