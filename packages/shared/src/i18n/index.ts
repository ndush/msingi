import { en, type MessageKey } from './en.js';
import { sw } from './sw.js';

export const LOCALES = ['en', 'sw'] as const;
export type Locale = (typeof LOCALES)[number];
export type { MessageKey };

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, sw };

export const t = (locale: Locale, key: MessageKey): string => dictionaries[locale][key];
