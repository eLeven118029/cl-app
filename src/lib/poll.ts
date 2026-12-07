export type PollBadge = 'open' | 'created' | 'closed' | 'expired';

/** A poll has ended when host closed it, or every option day is already in the past. */
export function isPollEnded(poll: { closed_at: string | null }, optionDays: string[], today: string): boolean {
  return Boolean(poll.closed_at) || (optionDays.length > 0 && optionDays.every((d) => d < today));
}

/** Status badge for a poll row in the Vote lịch list. */
export function pollBadge(poll: { closed_at: string | null }, optionDays: string[], madeSession: boolean, today: string): PollBadge {
  if (madeSession) return 'created';
  if (poll.closed_at) return 'closed';
  if (optionDays.length > 0 && optionDays.every((d) => d < today)) return 'expired';
  return 'open';
}
