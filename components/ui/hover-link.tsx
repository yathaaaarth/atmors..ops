// A Link that only prefetches once the pointer is on it (hover, touch or
// keyboard focus), not as soon as it scrolls into view. Pages with many links
// (Lincoln's tabs, the main nav) otherwise re-render every linked page on the
// server after each refresh, which is most of the app's server usage.
// Pattern from the Next.js docs ("prefetch only on hover").
'use client'
import Link from 'next/link'
import { useState, type ComponentProps } from 'react'

export function HoverLink({ onMouseEnter, onTouchStart, onFocus, ...props }: Omit<ComponentProps<typeof Link>, 'prefetch'>) {
  const [active, setActive] = useState(false)
  return (
    <Link
      {...props}
      prefetch={active ? null : false}
      onMouseEnter={(e) => { setActive(true); onMouseEnter?.(e) }}
      onTouchStart={(e) => { setActive(true); onTouchStart?.(e) }}
      onFocus={(e) => { setActive(true); onFocus?.(e) }}
    />
  )
}
