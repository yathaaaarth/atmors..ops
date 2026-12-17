// Scout → reddit: posts the laptop found, scored by Gemini, worked by hand.  Tags: LEADS SEC-XSS
import type { Metadata } from 'next'
import { requireContext } from '@/lib/auth/context'
import { loadLeads, loadSearches, unscoredCount } from '@/lib/scout/load'
import { loadCompany } from '@/lib/company/load'
import { createClient } from '@/lib/supabase/server'
import { ScoutBoard } from '../board'

export const metadata: Metadata = { title: 'Scout · reddit' }

export default async function ScoutRedditPage() {
  const ctx = await requireContext(['admin', 'reviewer'])
  const org = ctx.organization.id
  const [leads, searches, unscored, company] = await Promise.all([
    loadLeads(org, 'reddit'), loadSearches(org, 'reddit'), unscoredCount(org), loadCompany(await createClient(), org),
  ])
  return <ScoutBoard platform="reddit" leads={leads} searches={searches} unscored={unscored} hasProfile={Boolean(company.knowledge.trim())} isAdmin={ctx.role === 'admin'} now={Date.now()} />
}
