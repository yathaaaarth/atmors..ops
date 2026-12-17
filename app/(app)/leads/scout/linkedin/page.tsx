// Scout → LinkedIn: not built yet (LinkedIn is strict about automated reading,
// so it's decided separately). Lincoln covers LinkedIn outreach today.  Tags: LEADS
import type { Metadata } from 'next'
import { EmptyState } from '@/components/ui/states'

export const metadata: Metadata = { title: 'Scout · LinkedIn' }

export default function ScoutLinkedinPage() {
  return (
    <EmptyState title="LinkedIn scouting comes later" action={{ href: '/leads/linkedin', label: 'Open Lincoln' }}>
      Finding leads from LinkedIn posts isn&apos;t switched on yet. For LinkedIn outreach today, use Lincoln.
    </EmptyState>
  )
}
