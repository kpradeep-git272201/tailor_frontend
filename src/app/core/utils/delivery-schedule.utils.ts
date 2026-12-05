import { TailorPricing } from '../models/bag-pricing.models';
import {
  ArticleStitchingStandard,
  DeliveryEstimate,
  DeliveryEstimateIssue,
  ScheduleJob,
  SchedulingContext,
  TailorCapacity,
  WEEKDAYS,
  WorkingCalendar,
} from '../models/stitching-schedule.models';
import { findStitchingStandard, resolveStitchingPrice } from './bag-pricing.utils';

/**
 * Pure helpers for the tentative delivery date.
 *
 * Each tailor works through their own queue, one day at a time:
 *   1. hours already pending (tailor-workload.json),
 *   2. then the bag lines assigned to them, in the order the jobs are given
 *      (stitching hours = article standard hours × quantity).
 * A working day of a tailor is one of their `workingDays` that is not a
 * holiday and not one of their leave days; it gives `dailyCapacityHours`.
 * A job may start on the day the previous one ends if hours are left.
 * Tailors work in parallel; one line is never split across tailors.
 *
 * Delivery date = stitching end + trial days + buffer days, both counted in
 * business working days (calendar `businessWorkingDays`, excluding holidays).
 *
 * Dates are yyyy-MM-dd strings; arithmetic uses UTC so DST never shifts a day.
 */

/** yyyy-MM-dd of a Date in device-local time. */
export function toLocalDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** yyyy-MM-dd + n calendar days. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function weekdayOf(date: string): (typeof WEEKDAYS)[number] {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

function isHoliday(date: string, calendar: WorkingCalendar): boolean {
  return calendar.holidays.some((h) => h.date === date);
}

/** True when the shop runs trials / dispatch on this date. */
export function isBusinessDay(date: string, calendar: WorkingCalendar): boolean {
  return calendar.businessWorkingDays.includes(weekdayOf(date)) && !isHoliday(date, calendar);
}

/** True when the tailor stitches on this date. */
export function isTailorWorkingDay(date: string, capacity: TailorCapacity, calendar: WorkingCalendar): boolean {
  return (
    capacity.workingDays.includes(weekdayOf(date)) &&
    !isHoliday(date, calendar) &&
    !calendar.tailorLeaves.some((l) => l.tailorId === capacity.tailorId && l.startDate <= date && date <= l.endDate)
  );
}

/**
 * The date `days` business days after `date` (0 → `date` itself). Null when
 * the calendar has no business day within `maxDays`.
 */
export function addBusinessDays(date: string, days: number, calendar: WorkingCalendar, maxDays: number): string | null {
  let current = date;
  for (let left = Math.max(0, Math.floor(days)), step = 0; left > 0; ) {
    if (++step > maxDays) return null;
    current = addDays(current, 1);
    if (isBusinessDay(current, calendar)) left--;
  }
  return current;
}

/** Work hours of a job: standard hours × quantity, or null without an active standard. */
export function jobHours(job: Pick<ScheduleJob, 'articleId' | 'quantity'>, ctx: Pick<SchedulingContext, 'standards'>): number | null {
  const hours = findStitchingStandard(ctx.standards, job.articleId)?.standardStitchingHours;
  if (typeof hours !== 'number' || !Number.isFinite(hours) || hours <= 0) return null;
  return hours * Math.max(0, Math.floor(job.quantity));
}

const MINUTES = 60;

function unscheduled(job: ScheduleJob, issue: DeliveryEstimateIssue, workHours: number | null): DeliveryEstimate {
  return {
    cartItemId: job.cartItemId,
    tailorId: job.tailorId,
    workHours,
    stitchingStartDate: null,
    stitchingEndDate: null,
    deliveryDate: null,
    issue,
  };
}

/** Schedules the queue of one tailor. `jobs` are that tailor's jobs, in queue order. */
function scheduleTailor(tailorId: string, jobs: readonly ScheduleJob[], ctx: SchedulingContext): DeliveryEstimate[] {
  const { settings, calendar } = ctx;
  const capacity = ctx.capacity.find((c) => c.tailorId === tailorId);
  const dailyMinutes = Math.round((capacity?.dailyCapacityHours ?? 0) * MINUTES);
  if (!capacity || !(dailyMinutes > 0) || !capacity.workingDays.length) {
    return jobs.map((j) => unscheduled(j, 'no_capacity', jobHours(j, ctx)));
  }
  if (!capacity.isAcceptingOrders) return jobs.map((j) => unscheduled(j, 'not_accepting', jobHours(j, ctx)));

  const firstDay = settings.startOnBookingDay ? ctx.today : addDays(ctx.today, 1);
  const lastDay = addDays(ctx.today, settings.maxSchedulingDays);
  // Cursor: the current working day and the minutes already used on it.
  let day: string | null = null;
  let used = dailyMinutes; // forces a move to the first working day
  let exhausted = false; // past the horizon: every later job is too
  const nextWorkingDay = (): string | null => {
    let d = day === null ? addDays(firstDay, -1) : day;
    do {
      d = addDays(d, 1);
      if (d > lastDay) return null;
    } while (!isTailorWorkingDay(d, capacity, calendar));
    return d;
  };

  /** Consumes `minutes` of the queue; returns [start, end] working days, or null past the horizon. */
  const consume = (minutes: number): [string, string] | null => {
    if (exhausted) return null;
    let start: string | null = null;
    let left = minutes;
    while (left > 0) {
      if (day === null || used >= dailyMinutes) {
        day = nextWorkingDay();
        used = 0;
        if (day === null) {
          exhausted = true;
          return null;
        }
      }
      start ??= day;
      const take = Math.min(left, dailyMinutes - used);
      used += take;
      left -= take;
    }
    return start && day ? [start, day] : null;
  };

  const pendingMinutes = Math.round(Math.max(0, ctx.workload.find((w) => w.tailorId === tailorId)?.pendingHours ?? 0) * MINUTES);
  if (pendingMinutes > 0) consume(pendingMinutes);

  return jobs.map((job) => {
    const workHours = jobHours(job, ctx);
    if (workHours === null) return unscheduled(job, 'no_stitching_time', null);
    const span = workHours > 0 ? consume(Math.round(workHours * MINUTES)) : null;
    if (!span) return unscheduled(job, workHours > 0 ? 'beyond_horizon' : 'no_stitching_time', workHours);
    const afterTrial = addBusinessDays(span[1], settings.trialWorkingDays, calendar, settings.maxSchedulingDays);
    const deliveryDate =
      afterTrial && addBusinessDays(afterTrial, settings.deliveryBufferWorkingDays, calendar, settings.maxSchedulingDays);
    return {
      cartItemId: job.cartItemId,
      tailorId: job.tailorId,
      workHours,
      stitchingStartDate: span[0],
      stitchingEndDate: span[1],
      deliveryDate,
      issue: deliveryDate ? null : 'beyond_horizon',
    };
  });
}

/**
 * Tentative schedule of every job, keyed by cartItemId. Jobs of the same
 * tailor are queued in the given order; different tailors run in parallel.
 */
export function estimateDeliveries(jobs: readonly ScheduleJob[], ctx: SchedulingContext): Map<string, DeliveryEstimate> {
  const byTailor = new Map<string, ScheduleJob[]>();
  for (const job of jobs) byTailor.set(job.tailorId, [...(byTailor.get(job.tailorId) ?? []), job]);
  const result = new Map<string, DeliveryEstimate>();
  for (const [tailorId, queue] of byTailor) {
    for (const estimate of scheduleTailor(tailorId, queue, ctx)) result.set(estimate.cartItemId, estimate);
  }
  return result;
}

/**
 * Jobs whose tailor stitches the article (resolveStitchingPrice gives a price).
 * A tailor whose price record is inactive does not take the article, so the
 * line is not scheduled and shows no date.
 */
export function stitchableJobs(
  jobs: readonly ScheduleJob[],
  pricing: readonly TailorPricing[],
  standards: readonly ArticleStitchingStandard[]
): ScheduleJob[] {
  return jobs.filter((j) => resolveStitchingPrice(pricing, standards, j.tailorId, j.articleId) !== null);
}

/**
 * Queue order of assigned bag lines: by assignment time, then bag order.
 * Lines without an assignment or without an article are left out.
 */
export function buildScheduleJobs(
  entries: readonly { id: string; articleId: string | null; quantity: number }[],
  assignments: readonly { cartItemId: string; tailorId: string; assignedAt: string }[]
): ScheduleJob[] {
  const position = new Map(entries.map((e, i) => [e.id, i]));
  const byId = new Map(entries.map((e) => [e.id, e]));
  return assignments
    .filter((a) => byId.get(a.cartItemId)?.articleId)
    .sort((a, b) => a.assignedAt.localeCompare(b.assignedAt) || position.get(a.cartItemId)! - position.get(b.cartItemId)!)
    .map((a) => {
      const entry = byId.get(a.cartItemId)!;
      return { cartItemId: a.cartItemId, tailorId: a.tailorId, articleId: entry.articleId!, quantity: entry.quantity };
    });
}
