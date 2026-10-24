// "Add to Home Screen" help. Android/desktop Chrome offer a one-tap install
// prompt; iPhone/iPad need Share → Add to Home Screen (also required there for
// pop-up notifications).  Tags: UX-RESPONSIVE (PWA)
'use client'
import { useEffect, useState } from 'react'

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export function isIOS() {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isInstalled() {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
}

export function InstallApp() {
  const [state, setState] = useState<'unknown' | 'installed' | 'ios' | 'prompt' | 'manual'>('unknown')
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)

  useEffect(() => {
    if (isInstalled()) return setState('installed')
    setState(isIOS() ? 'ios' : 'manual')
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPrompt); setState('prompt') }
    const onInstalled = () => setState('installed')
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])

  if (state === 'unknown') return null
  if (state === 'installed') return <p className="text-sm">✓ You’re using the installed app.</p>
  if (state === 'prompt' && prompt) {
    return (
      <button
        className="btn-primary"
        onClick={async () => {
          await prompt.prompt()
          const { outcome } = await prompt.userChoice
          setPrompt(null)
          setState(outcome === 'accepted' ? 'installed' : 'manual')
        }}
      >
        Install app
      </button>
    )
  }
  if (state === 'ios') {
    return (
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Open this page in <strong>Safari</strong>.</li>
        <li>Tap the <strong>Share</strong> button <span aria-hidden="true">(□↑)</span>.</li>
        <li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
        <li>Open Ops Tracker from your Home Screen and turn on pop-ups below.</li>
      </ol>
    )
  }
  return <p className="text-sm">In your browser menu, choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
}
