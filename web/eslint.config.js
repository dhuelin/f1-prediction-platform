import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import formatjs from 'eslint-plugin-formatjs'

export default tseslint.config(
  { ignores: ['dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
      formatjs,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Translations (POLICIES.md §7): text in JSX goes through t(). A warning
      // while screens move to src/i18n/locales; an error once they all have.
      'formatjs/no-literal-string-in-jsx': [
        'warn',
        { props: { include: [['*', '(label|placeholder|title|alt|aria-label)']] } },
      ],
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
)
