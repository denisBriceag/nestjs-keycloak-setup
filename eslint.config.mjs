// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import boundaries from 'eslint-plugin-boundaries';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['eslint.configs.mjs', 'src/main.ts', 'src/app.module.ts', 'test/**'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'memberLike',
          modifiers: ['private'],
          format: ['camelCase'],
          leadingUnderscore: 'require',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      "prettier/prettier": ["error", { endOfLine: "auto" }],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "NewExpression[callee.name=/^(BadRequest|Unauthorized|Forbidden|NotFound|Conflict|Gone|InternalServerError|UnprocessableEntity|ServiceUnavailable)Exception$/]",
          message:
            'Throw AppException so all errors share the { statusCode, code, message, requestId } shape.',
        },
      ],
    },
  },
  {
    plugins: { boundaries },
    settings: {
      'import/resolver': {
        typescript: {
          alwaysTryTypes: true,
          project: './tsconfig.json',
        },
      },
      'boundaries/elements': [
        { type: 'common', pattern: 'src/common/**' },
        { type: 'core', pattern: 'src/core/**' },
        { type: 'auth', pattern: 'src/auth/**' },
        {
          type: 'module',
          pattern: 'src/modules/*/**',
          capture: ['feature'],
        },
      ],
      'boundaries/ignore': ['src/main.ts', 'src/app.module.ts', 'test/**'],
      'boundaries/legacy-warnings': false,
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            { from: [{ type: 'common' }], allow: [{ type: 'common' }] },
            { from: [{ type: 'core' }], allow: [{ type: 'core' }] },
            {
              from: [{ type: 'auth' }],
              allow: [
                { type: 'auth' },
                { type: 'common' },
                { type: 'core' },
                // Only the 'users' feature is allowed from auth
                { type: 'module', captured: { feature: 'users' } },
              ],
            },
            {
              from: [{ type: 'module' }],
              allow: [
                { type: 'auth' },
                { type: 'common' },
                { type: 'core' },
                { type: 'module', captured: { feature: '{{from.element.captured.feature}}' } },
              ],
            },
          ],
        },
      ],
    },
  },
);
