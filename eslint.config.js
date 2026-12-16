// Flat config shared by every workspace. Rules that encode project policy are commented with why.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import importX from 'eslint-plugin-import-x';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/.expo/**', '**/storybook-static/**', '**/*.config.*'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    plugins: { 'import-x': importX },
    rules: {
      // `any` is allowed only with an eslint-disable comment explaining why.
      '@typescript-eslint/no-explicit-any': 'error',
      // Business code must handle missing values, not assert them away.
      '@typescript-eslint/no-non-null-assertion': 'error',
      // ignoreExternal: never walk into react-native's Flow sources, which the TS parser cannot read.
      'import-x/no-cycle': ['error', { ignoreExternal: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
      // Features talk to each other only through their public index.ts.
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/features/*/*', '!**/features/*/index'], message: 'Import another feature through its index.ts only.' }] },
      ],
    },
  },
  {
    files: ['apps/web/**/*.tsx', 'packages/ui/**/*.tsx'],
    plugins: { 'jsx-a11y': jsxA11y, 'react-hooks': reactHooks },
    rules: { ...jsxA11y.configs.strict.rules, ...reactHooks.configs.recommended.rules },
  },
  {
    // Hook-order mistakes crash the field app just as they would the web app.
    files: ['apps/mobile/**/*.tsx'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
);
