/**
 * MSINGI design tokens. Single source of truth for web (mirrored in theme.css, checked by tokens.test.ts)
 * and mobile (imported directly). Brand colours are sampled from the logo.
 */
export const brand = {
  charcoal: '#151D25', // Foundation: pillars, primary text, nav
  orange: '#DB5C1A', // Beam: the logo beam, focus rings, large accents
  white: '#FFFFFF',
} as const;

/** Blue-leaning neutral greys built around the logo charcoal (900). */
export const charcoal = {
  50: '#F4F6F8',
  100: '#E6EAEE',
  200: '#CBD2DA',
  300: '#A7B2BE',
  400: '#7D8A98',
  500: '#5B6876',
  600: '#434F5C',
  700: '#2F3A46',
  800: '#1F2933',
  900: '#151D25',
  950: '#0D1318',
} as const;

/** Orange scale around the logo beam (500). 600 is the action colour: white text on 500 is only 3.8:1. */
export const orange = {
  50: '#FDF3EC',
  100: '#FBE3D2',
  200: '#F6C3A1',
  300: '#F09D69',
  400: '#E87A3D',
  500: '#DB5C1A',
  600: '#C24E12',
  700: '#A0400F',
  800: '#7E3310',
  900: '#5E2710',
} as const;

/**
 * Status colours are separate from the brand. Orange never means "at risk".
 * `fill` is a solid badge background, `on` is the text/icon colour on that fill (all ≥ 4.5:1).
 * `text` is for coloured text on the page surface in each theme.
 */
export const status = {
  onTrack: { fill: '#1F7A45', on: '#FFFFFF', textLight: '#1F7A45', textDark: '#4ADE80' },
  atRisk: { fill: '#F5A524', on: '#151D25', textLight: '#8A5A00', textDark: '#F5A524' },
  delayed: { fill: '#B42318', on: '#FFFFFF', textLight: '#B42318', textDark: '#F87171' },
  notStarted: { fill: '#5B6876', on: '#FFFFFF', textLight: '#5B6876', textDark: '#A7B2BE' },
  info: { fill: '#1D5FD1', on: '#FFFFFF', textLight: '#1D5FD1', textDark: '#60A5FA' },
} as const;
export type StatusTone = keyof typeof status;

export const themes = {
  light: {
    surface: brand.white,
    surfaceSunken: charcoal[50],
    surfaceRaised: brand.white,
    text: charcoal[900],
    textMuted: charcoal[600],
    border: charcoal[200],
    action: orange[600],
    actionHover: orange[700],
    onAction: brand.white,
    focus: orange[500],
  },
  dark: {
    surface: charcoal[900],
    surfaceSunken: charcoal[950],
    surfaceRaised: charcoal[800],
    text: charcoal[50],
    textMuted: charcoal[300],
    border: charcoal[700],
    action: orange[600],
    actionHover: orange[700],
    onAction: brand.white,
    focus: orange[400],
  },
} as const;
export type ThemeName = keyof typeof themes;

export const font = {
  heading: 'Barlow Semi Condensed',
  body: 'Inter',
} as const;

/** Type scale in px. Field app uses `lg`+ for body text. */
export const fontSize = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, '2xl': 28, '3xl': 36 } as const;
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;
export const radius = { sm: 4, md: 6, lg: 8 } as const;
export const elevation = {
  1: '0 1px 2px rgba(13,19,24,0.08)',
  2: '0 2px 8px rgba(13,19,24,0.12)',
  3: '0 8px 24px rgba(13,19,24,0.16)',
} as const;
/** Minimum touch target in the field app (gloved hands). */
export const touchTarget = { field: 56, office: 40 } as const;
/** The beam angle from the logo, used for diagonal accents. */
export const beamAngleDeg = 32;

/**
 * Office console roles (web). Mirrored in theme.css as `--msingi-*`; tokens.test.ts checks both the mirror and
 * the contrast of every text role on its card. `fgFaint` is for units beside a value only, never text alone.
 */
export const consoleTheme = {
  light: {
    canvas: '#F3F4F1',
    card: '#FFFFFF',
    well: '#EEEFEB',
    line: '#E2E4DF',
    lineStrong: '#C9CDC6',
    fg: '#11171D',
    fgSecondary: '#45505B',
    fgMuted: '#5A6571',
    fgFaint: '#7A848E',
    action: '#C24E12',
    actionHover: '#A0400F',
    onAction: '#FFFFFF',
    signal: '#DB5C1A',
    accentText: '#B2470F',
    okText: '#167A46',
    warnText: '#8F5A00',
    dangerText: '#B42318',
    infoText: '#1D5FD1',
    idleText: '#5A6571',
  },
  dark: {
    canvas: '#0B0F13',
    card: '#11171D',
    well: '#0E1318',
    line: '#1F2831',
    lineStrong: '#33404C',
    fg: '#F1F3F5',
    fgSecondary: '#A4AFBA',
    fgMuted: '#8D99A6',
    fgFaint: '#6E7A87',
    action: '#C24E12',
    actionHover: '#A0400F',
    onAction: '#FFFFFF',
    signal: '#E8682A',
    accentText: '#F2894A',
    okText: '#3DCB85',
    warnText: '#F2B33D',
    dangerText: '#F26B5E',
    infoText: '#6FA3FF',
    idleText: '#8D99A6',
  },
} as const;
