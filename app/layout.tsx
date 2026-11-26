import type { Metadata, Viewport } from 'next'
import './globals.css'

// Private app: never indexed, never cached, never shared through the Referer header.
export const metadata: Metadata = {
  title: { default: 'Honic Admin', template: '%s | Honic Admin' },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: 'no-referrer',
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0f172a' }
export const dynamic = 'force-dynamic'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  )
}
