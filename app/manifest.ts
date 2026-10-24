// Web app manifest: lets people add Ops Tracker to their phone's home screen
// and open it full-screen like an app.  Tags: UX-RESPONSIVE (PWA)
import type { MetadataRoute } from 'next'
import { serverEnv } from '@/lib/server-env'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Ops Tracker',
    short_name: 'Ops',
    description: 'Daily planning, task ownership, approvals and end-of-day reporting.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f4f6f9',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icons/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Lets the page ask Chrome (getInstalledRelatedApps) whether it is already installed.
    related_applications: [{ platform: 'webapp', url: `${serverEnv().APP_URL}/manifest.webmanifest` }],
    shortcuts: [
      { name: 'My work', url: '/my-work' },
      { name: 'Notifications', url: '/notifications' },
    ],
  }
}
