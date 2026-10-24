// Human labels. Status is always shown as TEXT + glyph, never color alone.
// Tags: UX-A11Y (PRD §8 "do not rely on color alone", §16 Accessibility)
import type { Priority, TaskStatus } from '@/lib/types'

export const STATUS_META: Record<TaskStatus, { label: string; glyph: string; tone: string }> = {
  draft: { label: 'Draft', glyph: '○', tone: 'neutral' },
  assigned: { label: 'Assigned', glyph: '◔', tone: 'info' },
  in_progress: { label: 'In progress', glyph: '◑', tone: 'info' },
  submitted: { label: 'Submitted — awaiting review', glyph: '◕', tone: 'warn' },
  changes_requested: { label: 'Changes requested', glyph: '↺', tone: 'danger' },
  approved: { label: 'Approved', glyph: '✓', tone: 'success' },
  cancelled: { label: 'Cancelled', glyph: '✕', tone: 'muted' },
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
}

export const EVENT_LABEL: Record<string, string> = {
  created: 'Created',
  updated: 'Edited',
  assigned: 'Assigned',
  reassigned: 'Reassigned',
  started: 'Started work',
  resumed: 'Resumed work',
  submitted: 'Submitted for review',
  approved: 'Approved',
  changes_requested: 'Changes requested',
  reopened: 'Reopened',
  cancelled: 'Cancelled',
  carried_forward: 'Carried forward',
  attachment_added: 'Attachment added',
}

export const NOTIFICATION_LABEL: Record<string, string> = {
  task_assigned: 'You were assigned a task',
  task_unassigned: 'A task was reassigned away from you',
  task_submitted: 'Work submitted for review',
  task_approved: 'Your work was approved',
  changes_requested: 'Changes requested on your work',
  task_reopened: 'Approved work was reopened',
  task_cancelled: 'A task was cancelled',
  deadline_approaching: 'Deadline approaching',
  task_overdue: 'Task is overdue',
  day_closed: 'Daily report closed',
  day_reopened: 'Daily report reopened',
  help_requested: 'A teammate asked for your help',
  help_replied: 'New reply on a help request',
  help_solved: 'Help request marked solved',
  help_reopened: 'Help request reopened',
}
