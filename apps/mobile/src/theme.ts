import { brand, charcoal, fontSize, orange, radius, space, status, themes, touchTarget } from '@msingi/ui/tokens';

/** Field app always uses large type and 56 px targets: gloves, sunlight, low-cost screens. */
export const theme = {
  colors: themes.light,
  dark: themes.dark,
  brand,
  charcoal,
  orange,
  status,
  space,
  radius,
  font: {
    heading: 'BarlowSemiCondensed_700Bold',
    body: 'Inter_400Regular',
    bodyBold: 'Inter_600SemiBold',
    size: fontSize,
  },
  touch: touchTarget.field,
} as const;
