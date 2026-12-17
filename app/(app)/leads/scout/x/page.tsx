// Scout → X: posts the laptop found, scored by Gemini, worked by hand.  Tags: LEADS SEC-XSS
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { loadLeads, loadSearches, unscoredCount } from '@/lib/scout/load'
import { loadCompany } from '@/lib/company/load'
import { createClient } from '@/lib/supabase/server'
import { ScoutBoard } from '../board'

export const metadata: Metadata = { title: 'Scout · X' }

export default async function ScoutXPage() {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const [leads, searches, unscored, company] = await Promise.all([
    loadLeads(org, 'x'), loadSearches(org, 'x'), unscoredCount(org), loadCompany(await createClient(), org),
  ])
  return <ScoutBoard platform="x" leads={leads} searches={searches} unscored={unscored} hasProfile={Boolean(company.knowledge.trim())} isAdmin={ctx.role === 'admin'} now={Date.now()} />
}
