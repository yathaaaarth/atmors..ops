// Swipe sideways on a row: finger on phones, mouse drag or two-finger
// trackpad swipe on computers. Vertical scrolling is left alone (touch-action:
// pan-y), and a swipe only counts once it is clearly horizontal.
// Either give one `onSwipe` (both directions remove the row) or separate
// `left` / `right` actions; `slideOut: false` snaps back (e.g. to open a form).
// Tags: UX-RESPONSIVE
'use client'
import { useRef, useState } from 'react'

const THRESHOLD = 0.35 // fraction of the row width
const MIN_PX = 90

type Tone = 'danger' | 'info' | 'neutral'
export type SwipeAction = { label: string; tone?: Tone; onSwipe: () => void; slideOut?: boolean }

const TONE: Record<Tone, string> = {
  danger: 'bg-danger text-white dark:text-canvas',
  info: 'bg-brand text-white',
  neutral: 'bg-line text-ink',
}

export function Swipeable({ onSwipe, label, children, className = '', danger = true, left, right, as: Tag = 'div' }: {
  onSwipe?: () => void
  label?: string
  children: React.ReactNode
  className?: string
  danger?: boolean
  left?: SwipeAction | null
  right?: SwipeAction | null
  as?: 'div' | 'li'
}) {
  const both = onSwipe ? { label: label ?? '', tone: (danger ? 'danger' : 'neutral') as Tone, onSwipe, slideOut: true } : null
  const actLeft = left !== undefined ? left : both
  const actRight = right !== undefined ? right : both
  const row = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number; id: number } | null>(null)
  const dragging = useRef(false)
  const wheel = useRef({ dx: 0, timer: 0 as unknown as ReturnType<typeof setTimeout> })
  const [dx, setDx] = useState(0)
  const [leaving, setLeaving] = useState<0 | 1 | -1>(0)

  const width = () => row.current?.offsetWidth ?? 320
  const passed = (x: number) => Math.abs(x) >= Math.max(MIN_PX, width() * THRESHOLD)
  // Only move in directions that have an action.
  const clamp = (x: number) => (x < 0 && !actLeft) || (x > 0 && !actRight) ? 0 : x

  function finish(x: number) {
    const act = x < 0 ? actLeft : actRight
    if (act && passed(x)) {
      if (act.slideOut === false) { setDx(0); act.onSwipe(); return }
      setLeaving(x < 0 ? -1 : 1)
      setTimeout(act.onSwipe, 180) // let the slide-out play
    } else {
      setDx(0)
    }
  }

  const shown = dx < 0 ? actLeft : actRight
  if (!actLeft && !actRight) return <Tag className={className}>{children}</Tag>
  return (
    <Tag className={`relative overflow-hidden ${className}`}>
      <div ref={row}>
        {/* Revealed behind the row while swiping. */}
        {dx !== 0 && shown && (
          <div aria-hidden="true" className={`absolute inset-0 flex items-center px-5 text-sm font-medium ${dx < 0 ? 'justify-end' : 'justify-start'} ${TONE[shown.tone ?? 'danger']}`}>
            {shown.label}
          </div>
        )}
        <div
          className="relative bg-surface"
          style={{
            transform: `translateX(${leaving ? `${leaving * 110}%` : `${dx}px`})`,
            transition: dragging.current ? 'none' : 'transform .2s cubic-bezier(.22,1,.36,1)',
            touchAction: 'pan-y',
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest('a,button,input,textarea,select')) return
            start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
          }}
          onPointerMove={(e) => {
            const s = start.current
            if (!s || s.id !== e.pointerId) return
            const mx = e.clientX - s.x
            const my = e.clientY - s.y
            if (!dragging.current) {
              if (Math.abs(mx) < 8 || Math.abs(mx) < Math.abs(my) * 1.5) return
              dragging.current = true
              e.currentTarget.setPointerCapture(e.pointerId)
              // A mouse drag shouldn't highlight text in the row.
              document.body.style.userSelect = 'none'
              window.getSelection()?.removeAllRanges()
            }
            setDx(clamp(mx))
          }}
          onPointerUp={() => {
            document.body.style.userSelect = ''
            const was = dragging.current
            dragging.current = false
            start.current = null
            if (was) finish(dx)
          }}
          onPointerCancel={() => { document.body.style.userSelect = ''; dragging.current = false; start.current = null; setDx(0) }}
          onWheel={(e) => {
            // Two-finger horizontal trackpad swipe.
            if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
            const w = wheel.current
            w.dx = clamp(w.dx - e.deltaX)
            setDx(w.dx)
            clearTimeout(w.timer)
            w.timer = setTimeout(() => { const x = w.dx; w.dx = 0; finish(x) }, 120)
          }}
        >
          {children}
        </div>
      </div>
    </Tag>
  )
}
