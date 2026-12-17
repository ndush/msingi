// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { charcoal, consoleTheme, orange, status, themes } from './tokens';

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('WCAG AA contrast', () => {
  const textPairs: [string, string, string][] = [];
  for (const [name, t] of Object.entries(themes)) {
    textPairs.push([`${name} text`, t.text, t.surface], [`${name} muted`, t.textMuted, t.surface]);
    textPairs.push(
      [`${name} muted on sunken`, t.textMuted, t.surfaceSunken],
      [`${name} action label`, t.onAction, t.action],
    );
    textPairs.push([`${name} action hover label`, t.onAction, t.actionHover]);
  }
  for (const [name, s] of Object.entries(status)) {
    textPairs.push(
      [`${name} badge`, s.on, s.fill],
      [`${name} text light`, s.textLight, themes.light.surface],
      [`${name} text dark`, s.textDark, themes.dark.surface],
    );
  }
  it.each(textPairs)('%s ≥ 4.5:1', (_, fg, bg) => expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5));

  it('focus ring is visible (≥ 3:1) on both surfaces', () => {
    expect(contrast(themes.light.focus, themes.light.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(themes.dark.focus, themes.dark.surface)).toBeGreaterThanOrEqual(3);
  });

  it('documents why the beam orange is not a text background', () => {
    expect(contrast('#FFFFFF', orange[500])).toBeLessThan(4.5);
  });
});

describe('theme.css mirrors tokens.ts', () => {
  const css = readFileSync(new URL('../theme.css', import.meta.url), 'utf8');
  const scales = { charcoal, orange } as const;
  for (const [scale, values] of Object.entries(scales)) {
    for (const [step, hex] of Object.entries(values)) {
      it(`--color-${scale}-${step}`, () => expect(css).toContain(`--color-${scale}-${step}: ${hex};`));
    }
  }
  it('status fills', () => {
    expect(css).toContain(`--color-status-on-track: ${status.onTrack.fill};`);
    expect(css).toContain(`--color-status-at-risk: ${status.atRisk.fill};`);
    expect(css).toContain(`--color-status-delayed: ${status.delayed.fill};`);
    expect(css).toContain(`--color-status-not-started: ${status.notStarted.fill};`);
  });
});

describe('office console roles', () => {
  const css = readFileSync(new URL('../theme.css', import.meta.url), 'utf8');
  const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const cssName: Record<string, string> = {
    fgSecondary: 'fg-secondary',
    fgMuted: 'fg-muted',
    fgFaint: 'fg-faint',
    lineStrong: 'line-strong',
  };
  for (const [name, t] of Object.entries(consoleTheme)) {
    const block = css.slice(css.indexOf(name === 'light' ? ':root {' : '.dark {'));
    for (const [k, hex] of Object.entries(t)) {
      it(`${name} --msingi-${kebab(k)} mirrors tokens.ts`, () =>
        expect(block).toContain(`--msingi-${cssName[k] ?? kebab(k)}: ${hex};`));
    }
    const text = [
      'fg',
      'fgSecondary',
      'fgMuted',
      'accentText',
      'okText',
      'warnText',
      'dangerText',
      'infoText',
      'idleText',
    ] as const;
    it.each(text)(`${name} %s ≥ 4.5:1 on card and canvas`, (k) => {
      expect(contrast(t[k], t.card)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t[k], t.canvas)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name} action label ≥ 4.5:1`, () => {
      expect(contrast(t.onAction, t.action)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.onAction, t.actionHover)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name} focus signal ≥ 3:1 on card`, () =>
      expect(contrast(t.signal, t.card)).toBeGreaterThanOrEqual(3));
  }
});
