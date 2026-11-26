/** The admin has one light look; the document tools read their colours from here. */
const themeClasses = {
  mainBg: 'bg-transparent',
  mainText: 'text-slate-900',
  cardBg: 'bg-white',
  cardBorder: 'border-slate-200',
  textNeutralSecondary: 'text-slate-500',
} as const

export function useTheme() {
  return { themeClasses }
}
