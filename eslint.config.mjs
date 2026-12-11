import ts from 'typescript-eslint';

export default [
  ...ts.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-debugger': 'error',
      'no-constant-condition': 'error',
      'no-unreachable': 'error',
    },
  },
];
