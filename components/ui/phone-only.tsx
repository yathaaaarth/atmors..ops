// Renders its children only on phones/tablets (e.g. "Install on your phone"),
// decided in the browser so the server-rendered page stays the same.  Tags: UX-RESPONSIVE
'use client'
import { useEffect, useState } from 'react'

export function PhoneOnly({ children }: { children: React.ReactNode }) {
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    setPhone(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
  }, [])
  return phone ? <>{children}</> : null
}
