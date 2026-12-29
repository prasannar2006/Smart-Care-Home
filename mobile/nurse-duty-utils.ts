export type Duty = {
  id: string;
  title: string;
  status: string;
  type: string;
  details?: string | null;
  shift?: string | null;
  dueAt?: string | null;
  resident?: { id: string; firstName: string; lastName: string; room?: { number: string } | null } | null;
};

export type DutyGroup = 'Overdue' | 'Today' | 'Upcoming' | 'No due time';
export const dutyGroups: DutyGroup[] = ['Overdue', 'Today', 'Upcoming', 'No due time'];

export function groupDuties(duties: Duty[], now = new Date()): Record<DutyGroup, Duty[]> {
  const groups: Record<DutyGroup, Duty[]> = { Overdue: [], Today: [], Upcoming: [], 'No due time': [] };
  const endOfToday = new Date(now);
  endOfToday.setHours(24, 0, 0, 0);
  const dueTime = (duty: Duty) => {
    const time = duty.dueAt ? new Date(duty.dueAt).getTime() : NaN;
    return Number.isFinite(time) ? time : Number.MAX_SAFE_INTEGER;
  };
  const sorted = [...duties].filter(d => d.status !== 'COMPLETED')
    .sort((a, b) => dueTime(a) - dueTime(b));
  for (const duty of sorted) {
    const due = duty.dueAt ? new Date(duty.dueAt).getTime() : NaN;
    const group: DutyGroup = !Number.isFinite(due) ? 'No due time'
      : due < now.getTime() ? 'Overdue'
      : due < endOfToday.getTime() ? 'Today' : 'Upcoming';
    groups[group].push(duty);
  }
  return groups;
}
