// Frame for signed-out and first-run pages (sign in, sign up, onboarding):
// the pine panel from the app's sidebar says what Atmors Operations is; the
// form sits on the right (below a slim pine band on phones).  Tags: UX-RESPONSIVE
import { LogoMark } from '@/components/ui/icons'

const POINTS = [
  'Plan each person’s day, review their work, close the day with a report.',
  'Lincoln drafts LinkedIn DMs and replies from what your company sells.',
  'Every Calendly booking lands in Meetings, with an alert.',
]

export function AuthShell({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="flex items-center gap-2.5 bg-pine px-5 py-4 text-pine-ink md:flex-col md:items-start md:justify-between md:px-10 md:py-10 lg:px-14">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-8 invert md:size-10" />
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-white md:text-base">Atmors Operations</span>
        </div>
        <div className="hidden max-w-sm md:block">
          <p className="text-[1.9rem] leading-[1.15] font-bold tracking-[-0.025em] text-white">The daily operating desk for LinkedIn agencies.</p>
          <ul className="mt-6 space-y-3 text-[15px] leading-snug">
            {POINTS.map((p) => (
              <li key={p} className="flex gap-3">
                <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-mint" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="hidden text-xs text-pine-muted md:block">Made by Atmors, a LinkedIn personal-branding agency.</p>
      </aside>
      <main id="main" className="flex justify-center px-4 py-10 md:items-center md:py-16">
        <div className="w-full max-w-sm">
          <h1 className="h1 mb-1">{title}</h1>
          {intro && <div className="muted mb-6">{intro}</div>}
          {children}
        </div>
      </main>
    </div>
  )
}
