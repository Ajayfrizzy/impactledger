import eslint from '@eslint/js';

export default [
  {
    ignores: ['node_modules/**', 'static/hello-world/build/**'],
  },
  eslint.configs.recommended,
  {
    files: ['scripts/**/*.mjs', 'src/**/*.js', 'src/**/*.mjs', 'tests/**/*.mjs', 'tools/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
        structuredClone: 'readonly',
        URL: 'readonly',
      },
    },
  },
];
