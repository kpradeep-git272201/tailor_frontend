import { describe, it, expect } from 'vitest';
import { ScheduleJob } from '../models/stitching-schedule.models';
import { makeCapacity, makeContext, makeStandard } from '../../../testing/mock-schedule';
import {
  addBusinessDays,
  buildScheduleJobs,
  estimateDeliveries,
  isTailorWorkingDay,
  jobHours,
} from './delivery-schedule.utils';
import { toLocalDateString } from '../../../shared/utils/date.utils';

// "Today" is Saturday 2026-12-05; work starts the next day, Sunday is off → first stitching day Monday 2026-12-07.
// Shirt = 8 h, Pant = 6 h. Trial 2 + buffer 1 business days (Mon–Sat).
const job = (cartItemId: string, tailorId: string, articleId = 'art_shirt', quantity = 1): ScheduleJob => ({
  cartItemId, tailorId, articleId, quantity,
});
const ctx = makeContext({ capacity: [makeCapacity('A', 8), makeCapacity('B', 8)] });
const delivery = (jobs: ScheduleJob[], c = ctx) => {
  const result = estimateDeliveries(jobs, c);
  return Object.fromEntries(jobs.map((j) => [j.cartItemId, result.get(j.cartItemId)?.deliveryDate ?? null]));
};

describe('delivery schedule utils', () => {
  it('should follow the reference example: 1 Shirt (8 h) with an 8 h/day tailor → 1 + 2 trial + 1 buffer working days', () => {
    const estimate = estimateDeliveries([job('c1', 'A')], ctx).get('c1');
    expect(estimate).toEqual({
      cartItemId: 'c1', tailorId: 'A', workHours: 8,
      stitchingStartDate: '2026-12-07', // Mon
      stitchingEndDate: '2026-12-07', // 1 working day
      deliveryDate: '2026-12-10', // trial Tue + Wed, buffer Thu
      issue: null,
    });
  });

  it('should multiply stitching time by quantity', () => {
    expect(estimateDeliveries([job('c1', 'A', 'art_shirt', 2)], ctx).get('c1')).toMatchObject({
      workHours: 16, stitchingEndDate: '2026-12-08', deliveryDate: '2026-12-11',
    });
  });

  it('should queue lines of the same tailor and run different tailors in parallel', () => {
    expect(delivery([job('c1', 'A'), job('c2', 'A')])).toEqual({ c1: '2026-12-10', c2: '2026-12-11' });
    expect(delivery([job('c1', 'A'), job('c2', 'B')])).toEqual({ c1: '2026-12-10', c2: '2026-12-10' });
  });

  it('should not split one line across tailors, even when their combined capacity is higher', () => {
    // 2 Shirts = 16 h. A and B together have 16 h/day, but the line is A's alone: 2 days.
    expect(estimateDeliveries([job('c1', 'A', 'art_shirt', 2)], ctx).get('c1')?.stitchingEndDate).toBe('2026-12-08');
  });

  it('should use leftover hours of a day for the next job', () => {
    // Pant 6 h on Monday, then the Shirt uses Monday's last 2 h and 6 h on Tuesday.
    const result = estimateDeliveries([job('p', 'A', 'art_pant'), job('s', 'A')], ctx);
    expect(result.get('p')).toMatchObject({ stitchingStartDate: '2026-12-07', stitchingEndDate: '2026-12-07' });
    expect(result.get('s')).toMatchObject({ stitchingStartDate: '2026-12-07', stitchingEndDate: '2026-12-08' });
  });

  it('should start after the tailor’s pending workload', () => {
    // 12 h pending: Monday 8 h + Tuesday 4 h. The Shirt: Tuesday 4 h + Wednesday 4 h → trial Thu, Fri; buffer Sat.
    const busy = makeContext({ ...ctx, workload: [{ id: 'w', tailorId: 'A', pendingHours: 12, updatedAt: '' }] });
    expect(estimateDeliveries([job('c1', 'A')], busy).get('c1')).toMatchObject({
      stitchingStartDate: '2026-12-08', stitchingEndDate: '2026-12-09', deliveryDate: '2026-12-12',
    });
  });

  it('should use each tailor’s own capacity', () => {
    // 16 h/day (two-person shop): 2 Shirts in one day.
    const big = makeContext({ capacity: [makeCapacity('A', 16)] });
    expect(estimateDeliveries([job('c1', 'A', 'art_shirt', 2)], big).get('c1')?.stitchingEndDate).toBe('2026-12-07');
    // 4 h/day: 1 Shirt takes two days.
    const small = makeContext({ capacity: [makeCapacity('A', 4)] });
    expect(estimateDeliveries([job('c1', 'A')], small).get('c1')?.stitchingEndDate).toBe('2026-12-08');
  });

  it('should skip weekly offs, holidays and leave days', () => {
    const c = makeContext({
      capacity: [makeCapacity('A', 8, { workingDays: ['mon', 'tue', 'wed', 'thu', 'fri'] })],
      calendar: {
        businessWorkingDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
        holidays: [{ id: 'h', date: '2026-12-10', name: 'Holiday' }],
        tailorLeaves: [{ id: 'l', tailorId: 'A', startDate: '2026-12-07', endDate: '2026-12-07', reason: '' }],
      },
    });
    // Monday on leave → stitch Tuesday; trial Wed + (Thu holiday) Fri; buffer Sat.
    expect(estimateDeliveries([job('c1', 'A')], c).get('c1')).toMatchObject({
      stitchingStartDate: '2026-12-08', deliveryDate: '2026-12-12',
    });
  });

  it('should count trial and buffer in business days, skipping the weekly off', () => {
    // 32 h pending: Mon–Thu. Shirt on Friday 11th → trial Sat 12th, (Sun off) Mon 14th; buffer Tue 15th.
    const c = makeContext({ ...ctx, workload: [{ id: 'w', tailorId: 'A', pendingHours: 32, updatedAt: '' }] });
    expect(estimateDeliveries([job('c1', 'A')], c).get('c1')?.deliveryDate).toBe('2026-12-15');
  });

  it('should use the configured trial and buffer days and the booking-day start', () => {
    const c = makeContext({
      ...ctx,
      today: '2026-12-07', // Monday
      settings: { trialWorkingDays: 0, deliveryBufferWorkingDays: 2, startOnBookingDay: true, maxSchedulingDays: 180, measurementLeadWorkingDays: 2 },
    });
    expect(estimateDeliveries([job('c1', 'A')], c).get('c1')).toMatchObject({
      stitchingStartDate: '2026-12-07', deliveryDate: '2026-12-09',
    });
  });

  it('should give no date, with the reason, when a line cannot be scheduled', () => {
    const c = makeContext({
      capacity: [makeCapacity('A', 8), makeCapacity('closed', 8, { isAcceptingOrders: false }), makeCapacity('zero', 0)],
      standards: [makeStandard('art_shirt', 300, 8), makeStandard('art_kurta', 300, 8, false)],
    });
    const result = estimateDeliveries(
      [job('a', 'nobody'), job('b', 'closed'), job('c', 'zero'), job('d', 'A', 'art_kurta'), job('e', 'A', 'art_unknown')],
      c
    );
    expect([...result.values()].map((e) => [e.cartItemId, e.issue, e.deliveryDate])).toEqual([
      ['a', 'no_capacity', null],
      ['b', 'not_accepting', null],
      ['c', 'no_capacity', null],
      ['d', 'no_stitching_time', null], // inactive standard
      ['e', 'no_stitching_time', null],
    ]);
  });

  it('should stop at the scheduling horizon for this and every later job of the tailor', () => {
    const c = makeContext({
      ...ctx,
      settings: { ...ctx.settings, maxSchedulingDays: 5 },
      workload: [{ id: 'w', tailorId: 'A', pendingHours: 100, updatedAt: '' }],
    });
    const result = estimateDeliveries([job('c1', 'A'), job('c2', 'A'), job('c3', 'B')], c);
    expect(result.get('c1')?.issue).toBe('beyond_horizon');
    expect(result.get('c2')?.issue).toBe('beyond_horizon');
    expect(result.get('c3')?.deliveryDate).toBe('2026-12-10'); // B is free
  });

  it('should queue assigned bag lines by assignment time, then bag order', () => {
    const entries = [
      { id: 'x', articleId: 'art_shirt', quantity: 2 },
      { id: 'y', articleId: 'art_pant', quantity: 1 },
      { id: 'z', articleId: null, quantity: 1 }, // pending
    ];
    const jobs = buildScheduleJobs(entries, [
      { cartItemId: 'y', tailorId: 'A', assignedAt: '2026-12-05T09:00:00Z' },
      { cartItemId: 'x', tailorId: 'A', assignedAt: '2026-12-05T10:00:00Z' },
      { cartItemId: 'z', tailorId: 'A', assignedAt: '2026-12-05T08:00:00Z' },
      { cartItemId: 'gone', tailorId: 'A', assignedAt: '2026-12-05T08:00:00Z' },
    ]);
    expect(jobs).toEqual([job('y', 'A', 'art_pant', 1), job('x', 'A', 'art_shirt', 2)]);
  });

  it('should provide calendar helpers', () => {
    expect(toLocalDateString(new Date(2026, 11, 5, 23, 30))).toBe('2026-12-05');
    expect(addBusinessDays('2026-12-11', 2, ctx.calendar, 30)).toBe('2026-12-14'); // Fri + 2 → Mon (Sunday off)
    expect(addBusinessDays('2026-12-11', 0, ctx.calendar, 30)).toBe('2026-12-11');
    expect(addBusinessDays('2026-12-11', 1, { ...ctx.calendar, businessWorkingDays: [] }, 30)).toBeNull();
    expect(isTailorWorkingDay('2026-12-06', makeCapacity('A'), ctx.calendar)).toBe(false); // Sunday
    expect(jobHours({ articleId: 'art_pant', quantity: 3 }, ctx)).toBe(18);
  });
});
