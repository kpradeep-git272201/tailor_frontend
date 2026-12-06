import { Timestamps } from '../../../models/common.models';

/**
 * Stitching master data, tailor capacity and delivery scheduling.
 *
 * Independent datasets, linked only by ids:
 * - articles/article-stitching-master.json — standard price + stitching hours per article
 * - tailors/tailor-pricing.json            — tailor-specific prices (TailorPricing, bag-pricing.models)
 * - tailors/tailor-capacity.json           — daily hours and working days per tailor
 * - tailors/tailor-workload.json           — hours of work a tailor already has pending
 * - settings/working-calendar.json         — business days, holidays, tailor leaves
 * - settings/workflow-settings.json        — trial / buffer days and scheduling limits
 *
 * Future API: GET /api/v1/articles/stitching-standards, /tailors/capacity,
 * /tailors/workload, /calendar and /settings/workflow return these shapes
 * (money in paise on the wire, see api.dto.ts).
 */

/** Lower-case three-letter weekday, e.g. "mon". */
export type Weekday = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

/** Index = Date.getUTCDay(). */
export const WEEKDAYS: readonly Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Standard stitching price and time for one article (the article name stays in articles.json). */
export interface ArticleStitchingStandard extends Timestamps {
  id: string;
  articleId: string;
  /** Standard price for one piece, in rupees. Used only when a tailor has no price record for the article. */
  standardStitchingPrice: number;
  currency: string;
  /** Work hours to stitch one piece. */
  standardStitchingHours: number;
  /** Inactive standards are ignored: no fallback price and no stitching time. */
  isActive: boolean;
}

/** How much a tailor can stitch, and on which weekdays. */
export interface TailorCapacity extends Timestamps {
  id: string;
  tailorId: string;
  /** Work hours available per working day (a two-person shop can have 16). */
  dailyCapacityHours: number;
  workingDays: Weekday[];
  /** false: the tailor takes no new work (no delivery date, skipped by Auto Assign). Set by the tailor's Online/Offline switch. */
  isAcceptingOrders: boolean;
  /** Shop hours on working days, 24-hour "HH:mm" local time. */
  workingHours?: { start: string; end: string };
}

/** Work hours a tailor already has queued from other orders. */
export interface TailorWorkload {
  id: string;
  tailorId: string;
  pendingHours: number;
  updatedAt: string;
}

export interface Holiday {
  id: string;
  /** yyyy-MM-dd */
  date: string;
  name: string;
}

export interface TailorLeave {
  id: string;
  tailorId: string;
  /** yyyy-MM-dd, inclusive */
  startDate: string;
  /** yyyy-MM-dd, inclusive */
  endDate: string;
  reason: string;
}

/** settings/working-calendar.json */
export interface WorkingCalendar {
  /** Days the shop runs trials and dispatches; used to count trial and buffer days. */
  businessWorkingDays: Weekday[];
  /** No stitching, trials or dispatch on these dates. */
  holidays: Holiday[];
  tailorLeaves: TailorLeave[];
}

/** settings/workflow-settings.json */
export interface WorkflowSettings {
  /** Business working days for the trial after stitching (default 2). */
  trialWorkingDays: number;
  /** Business working days between the trial and delivery (default 1). */
  deliveryBufferWorkingDays: number;
  /** false: stitching starts on the next day, not on the day of booking. */
  startOnBookingDay: boolean;
  /** Give up (no date) when the work cannot be scheduled within this many days. */
  maxSchedulingDays: number;
  /** Business working days to arrange, take and approve measurements after acceptance (default 2). */
  measurementLeadWorkingDays: number;
}

/** Used when settings/workflow-settings.json cannot be loaded. */
export const DEFAULT_WORKFLOW_SETTINGS: WorkflowSettings = {
  trialWorkingDays: 2,
  deliveryBufferWorkingDays: 1,
  startOnBookingDay: false,
  maxSchedulingDays: 180,
  measurementLeadWorkingDays: 2,
};

/** Used when settings/working-calendar.json cannot be loaded: Monday to Saturday, no holidays. */
export const DEFAULT_WORKING_CALENDAR: WorkingCalendar = {
  businessWorkingDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
  holidays: [],
  tailorLeaves: [],
};

/** Everything the scheduler needs, loaded once per calculation. */
export interface SchedulingContext {
  /** yyyy-MM-dd: the booking day (device-local date). */
  today: string;
  settings: WorkflowSettings;
  calendar: WorkingCalendar;
  capacity: TailorCapacity[];
  workload: TailorWorkload[];
  standards: ArticleStitchingStandard[];
}

/** One bag line assigned to a tailor, in the tailor's queue order. */
export interface ScheduleJob {
  cartItemId: string;
  tailorId: string;
  articleId: string;
  quantity: number;
}

/**
 * Why no delivery date could be given:
 * - `no_capacity`         — the tailor has no capacity record, no working days or 0 hours.
 * - `not_accepting`       — the tailor takes no new orders.
 * - `no_stitching_time`   — the article has no active stitching standard.
 * - `beyond_horizon`      — the work does not fit within `maxSchedulingDays`.
 */
export type DeliveryEstimateIssue = 'no_capacity' | 'not_accepting' | 'no_stitching_time' | 'beyond_horizon';

/** Tentative schedule of one bag line. Dates are yyyy-MM-dd. */
export interface DeliveryEstimate {
  cartItemId: string;
  tailorId: string;
  /** standardStitchingHours × quantity, or null without a standard. */
  workHours: number | null;
  stitchingStartDate: string | null;
  stitchingEndDate: string | null;
  /** Stitching end + trial + buffer (business working days). */
  deliveryDate: string | null;
  issue: DeliveryEstimateIssue | null;
}

/** What booking a tailor for the selected bag lines would cost and when it would be delivered. */
export interface TailorQuote {
  tailorId: string;
  /** Selected lines that this quote covers. */
  lineCount: number;
  /** Sum of the stitching totals the tailor can price. */
  stitchingTotal: number;
  /** Lines priced at the standard (master) rate because the tailor has no own price. */
  standardRateCount: number;
  /** Lines the tailor does not stitch (inactive price or no standard to fall back on). */
  unpricedCount: number;
  /** Latest delivery date of the lines, or null when any line cannot be scheduled. */
  deliveryDate: string | null;
}
