import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['scripts/**/*.mjs', '.claude/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
  },
  {
    // Core purity: no DOM, wall clock, ambient randomness, timers, or UI imports.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'localStorage'].map(
          (name) => ({ name, message: 'src/core must stay pure; use core/rng.ts and GameState.' }),
        ),
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use core/rng.ts.' },
        { object: 'globalThis', property: 'window', message: 'No DOM in core.' },
        { object: 'globalThis', property: 'document', message: 'No DOM in core.' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/ui', '**/ui/*', '**/view', '**/view/*'], message: 'core must not import ui/view.' },
          ],
        },
      ],
    },
  },
);
