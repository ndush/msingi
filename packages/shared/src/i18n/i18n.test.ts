import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../errors.js';
import { en } from './en.js';
import { t } from './index.js';
import { sw } from './sw.js';

describe('i18n', () => {
  it('Swahili has every English key and no empty strings', () => {
    expect(Object.keys(sw).sort()).toEqual(Object.keys(en).sort());
    for (const v of Object.values(sw)) expect(v.trim()).not.toBe('');
  });
  it('every error code has a plain-language message', () => {
    for (const code of ERROR_CODES) expect(t('sw', `error.${code}`)).toBeTruthy();
  });
});
