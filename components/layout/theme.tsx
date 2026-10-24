// Theme controls. ThemeSync keeps "System" in step with the device setting;
// ThemeSwitcher is the Settings control.  Tags: UX-A11Y
'use client'
import { useEffect, useState } from 'react'
import { applyTheme, readTheme, saveTheme, type ThemeChoice } from '@/lib/client/theme'

export function ThemeSync() {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => applyTheme(readTheme())
    sync()
    mq.addEventListener('change', sync)
    window.addEventListener('storage', sync) // changed in another tab
    return () => { mq.removeEventListener('change', sync); window.removeEventListener('storage', sync) }
  }, [])
  return null
}

const OPTIONS: { value: ThemeChoice; label: string; icon: string }[] = [
  { value: 'system', label: 'System', icon: '📱' },
  { value: 'light', label: 'Light', icon: '☀️' },
  { value: 'dark', label: 'Dark', icon: '🌙' },
]

export function ThemeSwitcher() {
  const [choice, setChoice] = useState<ThemeChoice | null>(null)
  useEffect(() => setChoice(readTheme()), [])
  return (
    <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-3 gap-1 rounded-2xl bg-canvas p-1">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={choice === o.value}
          onClick={() => { setChoice(o.value); saveTheme(o.value) }}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-medium transition ${choice === o.value ? 'bg-surface text-ink shadow-sm' : 'text-ink-soft'}`}
        >
          <span aria-hidden="true">{o.icon}</span>{o.label}
        </button>
      ))}
    </div>
  )
}
