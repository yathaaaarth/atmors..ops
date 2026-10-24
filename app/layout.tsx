import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Ops Tracker', template: '%s · Ops Tracker' },
  description: 'Internal workspace for daily planning, task ownership, approvals and end-of-day reporting.',
  robots: { index: false, follow: false }, // internal tool
  // Installable to the home screen (see app/manifest.ts).
  icons: { icon: '/icon.svg', apple: { url: '/icons/180', sizes: '180x180', type: 'image/png' } },
  appleWebApp: { capable: true, title: 'Ops Tracker', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  // Follow the phone's font-size setting, including in the installed app.
  other: { 'text-scale': 'scale' },
}

// viewport-fit=cover + env(safe-area-inset-*) keeps content clear of notches
// and the home indicator when opened from the home screen.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  )
}
