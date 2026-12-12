import { toLocalDateString } from '../../../shared/utils/date.utils';
import { ItemMeasurementView, MeasurementVisitDto, StaffAssignmentDto } from '../models/measurement-workflow.models';
import { openVisit } from './measurement-workflow.utils';

/**
 * Measurement staff home: the numbers and job lists of the Staff Dashboard, from the
 * signed-in staff member's own assignments (the server returns only those).
 */

/** The item still needs measurements from staff (none yet, a draft, or a correction). */
export function needsWork(i: ItemMeasurementView): boolean {
  return !i.latest || i.latest.status === 'correction_requested' || (!!i.draft && i.latest.status !== 'approval_pending');
}

/** A job the staff member still works on: the order waits for measurements and the job is open. */
export function isActiveJob(a: StaffAssignmentDto): boolean {
  return a.orderStatus === 'accepted' && a.assignment.status !== 'cancelled' && a.items.some(needsWork);
}

export interface StaffDashboardSummary {
  /** Jobs ever assigned to this staff member (not cancelled). */
  totalAssigned: number;
  /** Articles still to measure in active jobs. */
  pendingMeasurements: number;
  /** Open visits scheduled today. */
  todaysVisits: number;
  /** Articles this staff member measured and submitted (waiting for or with the customer's approval). */
  completedMeasurements: number;
}

export interface StaffJobCard {
  job: StaffAssignmentDto;
  visit: MeasurementVisitDto | null;
  /** e.g. "Shirt × 2, Pant × 1" */
  articles: string;
  quantity: number;
  /** Articles still to measure. */
  pending: number;
}

export interface StaffDashboardView {
  summary: StaffDashboardSummary;
  /** Today's visits, earliest first. */
  today: StaffJobCard[];
  /** Later visits (next 3), earliest first. */
  upcoming: StaffJobCard[];
  /** Active jobs without a visit yet (the staff member agrees a time with the customer). */
  unscheduled: StaffJobCard[];
}

export function staffJobCard(job: StaffAssignmentDto): StaffJobCard {
  return {
    job,
    visit: openVisit(job.assignment),
    articles: job.items.map((i) => `${i.articleName} × ${i.quantity}`).join(', '),
    quantity: job.items.reduce((n, i) => n + i.quantity, 0),
    pending: job.items.filter(needsWork).length,
  };
}

export function staffDashboard(jobs: readonly StaffAssignmentDto[], now: Date): StaffDashboardView {
  const today = toLocalDateString(now);
  const live = jobs.filter((j) => j.assignment.status !== 'cancelled');
  const active = live.filter(isActiveJob).map(staffJobCard);
  const byTime = (a: StaffJobCard, b: StaffJobCard) => (a.visit?.scheduledAt ?? '').localeCompare(b.visit?.scheduledAt ?? '');
  const visitDay = (c: StaffJobCard) => (c.visit ? toLocalDateString(new Date(c.visit.scheduledAt)) : null);
  const todays = active.filter((c) => visitDay(c) === today).sort(byTime);
  return {
    summary: {
      totalAssigned: live.length,
      pendingMeasurements: active.reduce((n, c) => n + c.pending, 0),
      todaysVisits: todays.length,
      completedMeasurements: live
        .flatMap((j) => j.items)
        .filter((i) => i.latest?.source === 'staff_visit' && (i.latest.status === 'approval_pending' || i.latest.status === 'approved')).length,
    },
    today: todays,
    upcoming: active.filter((c) => !!visitDay(c) && visitDay(c)! > today).sort(byTime).slice(0, 3),
    unscheduled: active.filter((c) => !c.visit),
  };
}

/** "Good morning" / "Good afternoon" / "Good evening". */
export function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Up to two initials of a name, e.g. "Ravi Kumar" → "RK". */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0]?.slice(0, 2) ?? '')).toUpperCase();
}
