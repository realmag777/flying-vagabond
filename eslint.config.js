import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', '**/dist/', 'tools/bench/results/', 'tools/testpilot/out/'] },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: 'error',
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    // The flight core must stay free of browser and Node APIs.
    files: ['packages/flight-core/src/**/*.js'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'process', 'require'],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Use the seeded generator from util.js.' }],
    },
  },
];
