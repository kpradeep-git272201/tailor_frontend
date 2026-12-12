import { describe, it, expect } from 'vitest';
import { TailorLookupsDto, TailorOrderDto, TailorOrderStatus } from '../models/tailor-portal.models';
import {
  availabilityErrors,
  buildTailorDashboard,
  canReportProgress,
  customerStatusFromParts,
  dueLabel,
  groupWork,
  isOverdue,
  itemsSummary,
  priceErrors,
  rejectErrors,
  trialErrors,
  workStepIndex,
} from './tailor-order.utils';

const TODAY = '2026-12-05';
const NOW = new Date('2026-12-05T09:00:00');

function order(id: string, status: TailorOrderStatus, dueDate: string, extra: Partial<TailorOrderDto> = {}): TailorOrderDto {
  return {
    id,
    orderId: `ord_${id}`,
    orderNumber: `TA-${id}`,
    tailorId: 'tailor_rajesh',
    status,
    statusHistory: [{ status: 'requested', at: '2026-12-01T06:00:00Z', note: null }],
    customer: { id: 'usr_c', name: 'Customer', phoneNumber: '+919000000000' },
    items: [
      {
        id: `${id}_1`,
        articleId: 'art_shirt',
        articleName: 'Shirt',
        fabricId: 'fab',
        variantId: 'var',
        fabricName: 'Cotton',
        colorName: 'Blue',
        imageUrl: '',
        quantity: 2,
        stitchingUnitPriceMinor: 50_000,
        measurementProfileId: null,
      },
    ],
    deliveryAddress: null as never,
    currency: 'INR',
    stitchingTotalMinor: 100_000,
    requestedAt: '2026-12-01T06:00:00Z',
    respondBy: '2026-12-02T06:00:00Z',
    acceptedAt: null,
    dueDate,
    deliveredAt: null,
    trial: null,
    rejection: null,
    createdAt: '2026-12-01T06:00:00Z',
    updatedAt: '2026-12-01T06:00:00Z',
    ...extra,
  } as TailorOrderDto;
}

const lookups = {
  acceptWindowHours: 24,
  rejectReasons: [
    { code: 'capacity_full', label: 'Too many orders', requiresNote: false },
    { code: 'other', label: 'Other', requiresNote: true },
  ],
  trialLocations: [],
} as unknown as TailorLookupsDto;

describe('tailor-order.utils', () => {
  it('should allow only the next workflow step', () => {
    expect(canReportProgress('accepted', 'in_progress')).toBe(true);
    expect(canReportProgress('accepted', 'ready')).toBe(false);
    // Stitching → stitching completed → (trial → trial completed | alteration) → ready.
    expect(canReportProgress('in_progress', 'ready')).toBe(false);
    expect(canReportProgress('in_progress', 'stitching_completed')).toBe(true);
    expect(canReportProgress('stitching_completed', 'ready')).toBe(true);
    expect(canReportProgress('trial_scheduled', 'ready')).toBe(false);
    expect(canReportProgress('trial_scheduled', 'trial_completed')).toBe(true);
    expect(canReportProgress('trial_scheduled', 'alteration_required')).toBe(true);
    expect(canReportProgress('alteration_required', 'ready')).toBe(true);
    expect(canReportProgress('trial_completed', 'ready')).toBe(true);
    expect(canReportProgress('ready', 'delivered')).toBe(true);
    expect(canReportProgress('out_for_delivery', 'delivered')).toBe(true);
    expect(canReportProgress('requested', 'in_progress')).toBe(false);
    expect(canReportProgress('delivered', 'delivered')).toBe(false);
  });

  it("should give the customer order the least advanced of its tailors' statuses", () => {
    expect(customerStatusFromParts(['accepted'])).toBe('processing');
    expect(customerStatusFromParts(['ready', 'in_progress'])).toBe('stitching');
    expect(customerStatusFromParts(['delivered', 'delivered'])).toBe('delivered');
    expect(customerStatusFromParts(['ready', 'requested'])).toBeNull();
  });

  it('should label due dates and find overdue orders', () => {
    expect(dueLabel('2026-12-05', TODAY)).toMatch(/today/i);
    expect(dueLabel('2026-12-06', TODAY)).toMatch(/tomorrow/i);
    expect(dueLabel('2026-12-03', TODAY)).toMatch(/overdue/i);
    expect(isOverdue({ status: 'in_progress', dueDate: '2026-12-04' }, TODAY)).toBe(true);
    expect(isOverdue({ status: 'delivered', dueDate: '2026-12-04' }, TODAY)).toBe(false);
    expect(itemsSummary(order('a', 'accepted', TODAY))).toContain('Shirt');
  });

  it('should validate a decline', () => {
    expect(rejectErrors({ reasonCode: 'capacity_full', note: null }, lookups)).toEqual([]);
    expect(rejectErrors({ reasonCode: 'unknown', note: null }, lookups).map((e) => e.field)).toEqual(['reasonCode']);
    expect(rejectErrors({ reasonCode: 'other', note: 'no' }, lookups).map((e) => e.field)).toEqual(['note']);
    expect(rejectErrors({ reasonCode: 'other', note: 'Fabric is too thin' }, lookups)).toEqual([]);
    expect(rejectErrors({ reasonCode: 'capacity_full', note: 'x'.repeat(301) }, lookups).map((e) => e.field)).toEqual(['note']);
  });

  it('should validate a trial time against now, the due date and shop hours', () => {
    const avail = { workingDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as never, workingHours: { start: '10:00', end: '19:00' } };
    const due = { dueDate: '2026-12-12' };
    const at = (s: string) => new Date(s).toISOString();
    expect(trialErrors({ scheduledAt: at('2026-12-07T11:00:00'), location: 'tailor_shop', note: null }, due, avail, NOW)).toEqual([]); // Monday
    expect(trialErrors({ scheduledAt: at('2026-12-04T11:00:00'), location: 'tailor_shop', note: null }, due, avail, NOW)[0].message).toMatch(/future/);
    expect(trialErrors({ scheduledAt: at('2026-12-14T11:00:00'), location: 'tailor_shop', note: null }, due, avail, NOW)[0].message).toMatch(/due date/);
    expect(trialErrors({ scheduledAt: at('2026-12-06T11:00:00'), location: 'tailor_shop', note: null }, due, avail, NOW)[0].message).toMatch(/closed/); // Sunday
    expect(trialErrors({ scheduledAt: at('2026-12-07T20:30:00'), location: 'tailor_shop', note: null }, due, avail, NOW)[0].message).toMatch(/between/);
    expect(trialErrors({ scheduledAt: at('2026-12-07T20:30:00'), location: 'customer_address', note: null }, due, avail, NOW)).toEqual([]);
  });

  it('should validate availability and prices', () => {
    expect(availabilityErrors({ isAcceptingOrders: false })).toEqual([]);
    expect(availabilityErrors({ workingDays: [] }).map((e) => e.field)).toEqual(['workingDays']);
    expect(availabilityErrors({ dailyCapacityHours: 0 }).map((e) => e.field)).toEqual(['dailyCapacityHours']);
    expect(availabilityErrors({ dailyCapacityHours: 2.5 }).map((e) => e.field)).toEqual(['dailyCapacityHours']);
    expect(availabilityErrors({ workingHours: { start: '19:00', end: '10:00' } }).map((e) => e.field)).toEqual(['workingHours']);
    expect(availabilityErrors({ workingHours: { start: '10:00', end: '19:00' } })).toEqual([]);
    expect(priceErrors(50_000)).toEqual([]);
    expect(priceErrors(50_050)[0].message).toMatch(/whole rupees/);
    expect(priceErrors(5_000)[0].message).toMatch(/between/);
    expect(priceErrors(6_000_000)[0].message).toMatch(/between/);
  });

  it('should build the dashboard sections', () => {
    const orders = [
      order('req', 'requested', '2026-12-10'),
      order('late', 'in_progress', '2026-12-03'),
      order('acc', 'accepted', '2026-12-09'),
      order('trial', 'trial_scheduled', '2026-12-08', { trial: { scheduledAt: new Date('2026-12-05T15:00:00').toISOString(), location: 'tailor_shop', note: null } }),
      order('ready', 'ready', '2026-12-06'),
      order('done', 'delivered', '2026-12-01'),
    ];
    const d = buildTailorDashboard(orders, TODAY, NOW);
    expect(d.newRequests.map((o) => o.id)).toEqual(['req']);
    expect(d.todaysWork.map((o) => o.id).sort()).toEqual(['late', 'trial']);
    expect(d.pendingStitching.map((o) => o.id)).toEqual(['late', 'trial', 'acc']);
    expect(d.upcomingTrials.map((o) => o.id)).toEqual(['trial']);
    expect(d.readyForDelivery.map((o) => o.id)).toEqual(['ready']);
    expect(d.counts).toEqual({ newRequests: 1, active: 4, stitching: 3, ready: 1, overdue: 1, trialsToday: 1 });
    expect(d.deadlines[0].order.id).toBe('late');
    expect(d.deadlines[0].overdue).toBe(true);
  });

  it('should group work by due date and show the workflow step', () => {
    const groups = groupWork([order('a', 'in_progress', '2026-12-04'), order('b', 'accepted', TODAY), order('c', 'accepted', '2026-12-30')], TODAY);
    const byId = Object.fromEntries(groups.map((g) => [g.id, g.orders.map((o) => o.id)]));
    expect(byId['overdue']).toEqual(['a']);
    expect(byId['today']).toEqual(['b']);
    expect(byId['later']).toEqual(['c']);
    const h = (...st: TailorOrderStatus[]) => ({ statusHistory: st.map((status) => ({ status, at: '2026-12-01T06:00:00Z', note: null })) });
    expect(workStepIndex(order('x', 'accepted', TODAY, h('requested', 'accepted')))).toBe(0);
    // Accepted, Stitching, Stitched, Trial, Ready, Delivered: out for delivery counts as ready.
    expect(workStepIndex(order('y', 'out_for_delivery', TODAY, h('requested', 'accepted', 'in_progress', 'ready', 'out_for_delivery')))).toBe(4);
    expect(workStepIndex(order('w', 'alteration_required', TODAY, h('accepted', 'in_progress', 'stitching_completed', 'trial_scheduled', 'alteration_required')))).toBe(3);
    expect(workStepIndex(order('z', 'requested', TODAY))).toBe(-1);
  });
});
