// Root ESLint flat config shared by every workspace.
import js from '@eslint/js';
import angular from 'angular-eslint';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    '**/node_modules/**',
    '**/dist/**',
    '**/coverage/**',
    '**/.angular/**',
    'apps/frontend/www/**',
    'apps/frontend/www-e2e/**',
    'apps/frontend/out-tsc/**',
    'apps/frontend/android/**',
    'apps/frontend/ios/**',
    '**/playwright-report/**',
    '**/test-results/**',
    '.data/**',
  ]),

  js.configs.recommended,

  // TypeScript: type-aware rules for every .ts file in the monorepo.
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
    },
  },

  // Angular (apps/frontend): components, templates and accessibility rules.
  {
    files: ['apps/frontend/**/*.ts'],
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'em', style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'em', style: 'camelCase' },
      ],
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      // Angular components and services are decorated classes, sometimes without members.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@ionic/angular',
              message:
                'Import each component from its entry point (e.g. @ionic/angular/ion-button) so it stays in the lazy chunk of the page that uses it.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/frontend/**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      '@angular-eslint/template/prefer-control-flow': 'error',
    },
  },

  // Mongoose schema definitions are plain option objects by design.
  {
    files: ['apps/backend/src/models/**/*.ts'],
    rules: { '@typescript-eslint/no-unsafe-class-instance-assignment': 'off' },
  },

  // Tests may use non-null assertions to keep fixtures readable.
  {
    files: ['**/*.test.ts', '**/*.spec.ts', 'e2e/**/*.ts', 'apps/backend/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      // Spies on methods (expect(router.navigate)) and fake snapshots are normal in tests.
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
    },
  },

  // Plain JS config files run on Node.
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  },

  // mongosh init scripts executed by the official mongo image.
  {
    files: ['docker/mongo-init/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.node, db: 'readonly' },
    },
  },

  // Must stay last: disables stylistic rules that conflict with Prettier.
  prettier,
);
