import eslint from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';

export default [
  eslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      globals: {
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      'no-undef': 'off',
      'no-unused-vars': 'off',
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/util/numbers.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'parseInt',
          message:
            "parseInt accepts '12px' and returns NaN for ''. Use parseNonNegativeInteger from src/util/numbers.ts.",
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Number',
          property: 'parseInt',
          message:
            'Number.parseInt accepts "12px" and returns NaN for "". Use parseNonNegativeInteger from src/util/numbers.ts.',
        },
      ],
    },
  },
  {
    ignores: ['dist/', 'node_modules/', '*.js'],
  },
];
