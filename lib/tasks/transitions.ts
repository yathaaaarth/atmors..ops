// UI mirror of the PRD §7.2 state machine. It ONLY decides which buttons to
// show; the database functions are the authority and re-check everything.
// Keep in sync with supabase/migrations/*_rpc.sql (unit-tested).
// Tags: FR-006 AC-12 UX-NEXT-ACTION
import type { Role, TaskStatus } from '@/lib/types'

export type TaskAction =
  | 'assign' | 'start' | 'resume' | 'submit' | 'approve' | 'request_changes'
  | 'reopen' | 'cancel' | 'edit' | 'carry_forward' | 'archive' | 'restore'

export const TRANSITIONS: Record<Exclude<TaskAction, 'edit' | 'carry_forward' | 'archive' | 'restore'>, { from: TaskStatus[]; to: TaskStatus[] }> = {
  assign: { from: ['draft', 'assigned', 'in_progress', 'changes_requested'], to: ['assigned'] },
  start: { from: ['assigned'], to: ['in_progress'] },
  resume: { from: ['changes_requested'], to: ['in_progress'] },
  submit: { from: ['assigned', 'in_progress'], to: ['submitted'] },
  approve: { from: ['submitted'], to: ['approved'] },
  request_changes: { from: ['submitted'], to: ['changes_requested'] },
  reopen: { from: ['approved'], to: ['in_progress', 'changes_requested'] },
  cancel: { from: ['draft', 'assigned', 'in_progress', 'submitted', 'changes_requested'], to: ['cancelled'] },
}

export const TERMINAL: TaskStatus[] = ['approved', 'cancelled']

export function canTransition(from: TaskStatus, action: keyof typeof TRANSITIONS) {
  return TRANSITIONS[action].from.includes(from)
}

type Actor = { userId: string; role: Role }
type TaskLike = { status: TaskStatus; assignee_id: string | null; archived_at?: string | null }

/** Actions this actor may attempt on this task right now. */
export function availableActions(task: TaskLike, actor: Actor): TaskAction[] {
  const isAdmin = actor.role === 'admin'
  const isAssignee = task.assignee_id === actor.userId
  const out: TaskAction[] = []
  // Deleted (archived) tasks are read-only until an admin restores them.
  if (task.archived_at) return isAdmin ? ['restore'] : []

  if (isAssignee) {
    if (canTransition(task.status, 'start')) out.push('start')
    if (canTransition(task.status, 'resume')) out.push('resume')
    if (canTransition(task.status, 'submit')) out.push('submit')
  }
  // Only admins review, and never their own work (PRD §3.2).
  if (isAdmin && !isAssignee) {
    if (canTransition(task.status, 'approve')) out.push('approve')
    if (canTransition(task.status, 'request_changes')) out.push('request_changes')
  }
  if (isAdmin && canTransition(task.status, 'reopen')) out.push('reopen')
  if (isAdmin) {
    if (['draft', 'assigned'].includes(task.status)) out.push('edit')
    if (canTransition(task.status, 'assign')) out.push('assign')
    if (!TERMINAL.includes(task.status)) out.push('carry_forward')
    if (canTransition(task.status, 'cancel')) out.push('cancel')
    if (TERMINAL.includes(task.status)) out.push('archive') // "Delete" finished work from lists
  }
  return out
}

/** The single most important thing the viewer should do next (PRD §8 UX). */
export function nextActionHint(task: TaskLike, actor: Actor): string | null {
  const isAssignee = task.assignee_id === actor.userId
  switch (task.status) {
    case 'draft': return actor.role === 'admin' ? 'Assign an owner' : null
    case 'assigned': return isAssignee ? 'Start work' : 'Waiting for the assignee to start'
    case 'in_progress': return isAssignee ? 'Submit your deliverable for review' : 'In progress'
    case 'changes_requested': return isAssignee ? 'Address feedback, then resume' : 'Waiting for changes'
    case 'submitted':
      return actor.role === 'admin' && !isAssignee ? 'Review: approve or request changes' : 'Waiting for review'
    case 'approved': return null
    case 'cancelled': return null
  }
}
