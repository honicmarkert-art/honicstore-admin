import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  // the document tools (invoices, reports, projects) use these colour names
  theme: { extend: { colors: { background: '#ffffff', foreground: '#0f172a', muted: { DEFAULT: '#f1f5f9', foreground: '#64748b' }, input: '#e2e8f0' } } },
  plugins: [],
}

export default config
