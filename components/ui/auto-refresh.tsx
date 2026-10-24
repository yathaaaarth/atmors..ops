// Safety-net polling for pages where people wait on each other (e.g. Help):
// re-fetch every N seconds while the page is visible, in case a realtime
// event was missed.  Tags: FR-009
'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter()
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') router.refresh() }, seconds * 1000)
    return () => clearInterval(id)
  }, [seconds, router])
  return null
}
