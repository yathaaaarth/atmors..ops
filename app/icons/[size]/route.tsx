// PNG app icons for the home screen (iOS apple-touch-icon, Android/desktop
// install). Same mark as public/icon.svg, drawn full-bleed so it also works as
// a maskable icon. Built once at build time.  Tags: UX-RESPONSIVE (PWA)
import { ImageResponse } from 'next/og'

const SIZES = [180, 192, 512] as const

export const dynamic = 'force-static'
export const dynamicParams = false
export function generateStaticParams() {
  return SIZES.map((s) => ({ size: String(s) }))
}

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const px = Number((await params).size)
  const u = px / 64 // icon.svg units
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#111111' }}>
        <div style={{ width: 28 * u, height: 24 * u, border: `${6 * u}px solid #ffffff` }} />
      </div>
    ),
    { width: px, height: px },
  )
}
