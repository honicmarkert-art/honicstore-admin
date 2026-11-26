// ESLint flat config (Next.js 16): next/core-web-vitals + next/typescript, same as the shop.
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypescript from 'eslint-config-next/typescript'

const config = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  { ignores: ['.next/**', 'node_modules/**'] },
  // Files mirrored unchanged from the shop (see README "Shared code"); they keep the shop's typing.
  {
    files: ['lib/email-service.ts', 'lib/email-templates.ts', 'lib/logger.ts', 'lib/paid-order.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-unused-vars': 'off' },
  },
  // Document tools moved from the old admin (invoices, delivery notes, technical reports, Honic Projects).
  // Their logic is kept as it was (it holds real saved documents); only their style rules are relaxed.
  {
    files: [
      'app/(panel)/invoices/**', 'app/(panel)/delivery-notes/**', 'app/(panel)/technical-reports/**', 'app/(panel)/projects/**',
      'app/api/invoices/**', 'components/invoice-website-field.tsx', 'contexts/project-year-context.tsx',
      'lib/delivery-note-presets.ts', 'lib/invoice-*.ts', 'lib/package-invoice.ts', 'lib/project-*.ts', 'lib/technical-report-defaults.ts',
      'lib/payout-encryption.ts',
    ],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-unused-vars': 'off',
      'react-hooks/set-state-in-effect': 'off', 'react-hooks/exhaustive-deps': 'off', 'react-hooks/purity': 'off',
      'react-hooks/immutability': 'off', 'react-hooks/refs': 'off', 'react-hooks/preserve-manual-memoization': 'off',
      '@next/next/no-img-element': 'off', 'react/no-unescaped-entities': 'off', 'prefer-const': 'off',
    },
  },
]

export default config
