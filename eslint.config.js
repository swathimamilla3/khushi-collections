import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: { '@typescript-eslint/no-explicit-any': 'error' },
  },
  {
    files: ['{website,admin}/**/*.{ts,tsx}'],
    extends: [jsxA11y.flatConfigs.recommended, reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['website/src/shared/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: '^(\\.\\./){3,}|^\\.\\./(\\.\\./)?(layout|pages|fixtures|routes|route-map|store-data|main)', message: 'Shared code must not import app code.' }] }],
    },
  },
  {
    files: ['website/src/**'],
    ignores: ['website/src/shared/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: 'admin/', message: 'The website must not import admin code.' }] }],
    },
  },
  {
    files: ['admin/src/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: 'website/', message: 'Use @shared; admin must not import website code.' }] }],
    },
  },
  { files: ['**/*.{js,mjs}'], languageOptions: { globals: globals.node } },
);
