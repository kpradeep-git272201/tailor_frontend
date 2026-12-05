import {
  ArticleStitchingStandard,
  DEFAULT_WORKFLOW_SETTINGS,
  SchedulingContext,
  TailorCapacity,
  Weekday,
} from '../features/booking/models/stitching-schedule.models';

/** Test fixtures for stitching standards, tailor capacity and the scheduling context. */

export const MON_TO_SAT: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function makeStandard(articleId: string, price: number, hours: number, isActive = true): ArticleStitchingStandard {
  return {
    id: `asm_${articleId}`, articleId, standardStitchingPrice: price, currency: 'INR', standardStitchingHours: hours, isActive,
  };
}

export function makeCapacity(tailorId: string, dailyCapacityHours = 8, overrides: Partial<TailorCapacity> = {}): TailorCapacity {
  return {
    id: `tc_${tailorId}`, tailorId, dailyCapacityHours, workingDays: MON_TO_SAT, isAcceptingOrders: true, ...overrides,
  };
}

/**
 * Context with "today" = Saturday 2026-12-05, Monday–Saturday business days,
 * no holidays, 2 trial days, 1 buffer day, work starting the next day.
 */
export function makeContext(overrides: Partial<SchedulingContext> = {}): SchedulingContext {
  return {
    today: '2026-12-05',
    settings: { ...DEFAULT_WORKFLOW_SETTINGS },
    calendar: { businessWorkingDays: MON_TO_SAT, holidays: [], tailorLeaves: [] },
    capacity: [],
    workload: [],
    standards: [makeStandard('art_shirt', 300, 8), makeStandard('art_pant', 400, 6)],
    ...overrides,
  };
}
