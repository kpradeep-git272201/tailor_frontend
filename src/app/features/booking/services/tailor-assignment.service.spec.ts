import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TailorAssignmentService } from './tailor-assignment.service';
import { ShoppingBagService } from '../../shopping-bag/services/shopping-bag.service';
import { AssignedTailorView, TailorAssignment } from '../models/tailor-assignment.models';
import { TailorQuote } from '../models/stitching-schedule.models';
import { makePricingDto, makeTailorDto } from '../../../testing/mock-tailors';
import { makeCapacity } from '../../../testing/mock-schedule';

describe('TailorAssignmentService', () => {
  let httpMock: HttpTestingController;
  let bag: ShoppingBagService;
  let service: TailorAssignmentService;

  // Today is Saturday 2026-12-05 (fake clock). Both tailors: 8 h/day, Mon–Sat, no pending work.
  // Shirt 8 h, Pant 6 h; trial 2 + buffer 1 business days → 1 Shirt alone is delivered Thu 2026-12-10.
  const FILES: Record<string, unknown> = {
    'tailors/tailors.json': [
      makeTailorDto({ id: 't_shirt', name: 'Master Shirt', imageUrl: 's.jpg', contactNumber: '+919000010001' }),
      makeTailorDto({ id: 't_pant', name: 'Pant Studio' }),
    ],
    'tailors/tailor-pricing.json': [makePricingDto('t_shirt', 'art_shirt', 200), makePricingDto('t_pant', 'art_pant', 250)],
    'tailors/auto-assign-rules.json': { defaultTailorId: 't_shirt', rules: [{ articleId: 'art_pant', tailorId: 't_pant' }] },
    'tailors/tailor-capacity.json': [makeCapacity('t_shirt'), makeCapacity('t_pant')],
    'tailors/tailor-workload.json': [],
    'articles/article-stitching-master.json': [
      { id: 'asm_shirt', articleId: 'art_shirt', standardStitchingPriceMinor: 30000, currency: 'INR', standardStitchingHours: 8, isActive: true },
      { id: 'asm_pant', articleId: 'art_pant', standardStitchingPriceMinor: 40000, currency: 'INR', standardStitchingHours: 6, isActive: true },
    ],
    'settings/working-calendar.json': { businessWorkingDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], holidays: [], tailorLeaves: [] },
    'settings/workflow-settings.json': { trialWorkingDays: 2, deliveryBufferWorkingDays: 1, startOnBookingDay: false, maxSchedulingDays: 180 },
  };

  /** Answers every pending mock-data request from FILES. */
  function flush() {
    for (let reqs = httpMock.match(() => true); reqs.length; reqs = httpMock.match(() => true)) {
      for (const req of reqs) {
        const path = req.request.url.replace('assets/mock-data/', '');
        if (!(path in FILES)) throw new Error(`Unexpected request ${path}`);
        req.flush(FILES[path] as object);
      }
    }
  }

  function create() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    httpMock = TestBed.inject(HttpTestingController);
    bag = TestBed.inject(ShoppingBagService);
    service = TestBed.inject(TailorAssignmentService);
  }

  const stored = () => JSON.parse(localStorage.getItem(TailorAssignmentService.STORAGE_KEY) ?? 'null');

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T10:00:00'));
    localStorage.clear();
    create();
  });
  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('should select only confirmed bag lines', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pending = bag.addMoreItem(shirt)!;
    service.toggleSelection(shirt);
    service.toggleSelection(pending);
    service.toggleSelection('unknown');
    expect(service.selectedCartItemIds()).toEqual([shirt]);
    expect(service.isSelected(shirt)).toBe(true);
    service.toggleSelection(shirt);
    expect(service.selectedCartItemIds()).toEqual([]);
  });

  it('should assign nothing (and make no request) when no card is selected', () => {
    bag.addItem('f1', 'v1', 'art_shirt');
    let auto: TailorAssignment[] | undefined;
    let manual: TailorAssignment[] | undefined;
    service.autoAssign().subscribe((r) => (auto = r));
    service.assignTailor('t_shirt').subscribe((r) => (manual = r));
    expect(auto).toEqual([]);
    expect(manual).toEqual([]);
    expect(service.assignments()).toEqual([]);
  });

  it('should auto-assign only the selected cards, using the preferred tailors of the rules', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f1', 'v1', 'art_pant');
    const other = bag.addItem('f2', 'v2', 'art_shirt');
    service.toggleSelection(shirt);
    service.toggleSelection(pant);

    let result: TailorAssignment[] = [];
    service.autoAssign().subscribe((r) => (result = r));
    flush();

    expect(result.map((a) => [a.cartItemId, a.tailorId, a.mode])).toEqual([
      [shirt, 't_shirt', 'auto'],
      [pant, 't_pant', 'auto'],
    ]);
    expect(service.assignments().map((a) => a.cartItemId)).not.toContain(other);
    expect(service.selectedCartItemIds()).toEqual([]); // assigned cards are unticked
  });

  it('should auto-assign another tailor when the preferred one takes no new orders', () => {
    FILES['tailors/tailor-capacity.json'] = [makeCapacity('t_shirt', 8, { isAcceptingOrders: false }), makeCapacity('t_pant')];
    try {
      const shirt = bag.addItem('f1', 'v1', 'art_shirt');
      service.toggleSelection(shirt);
      let result: TailorAssignment[] = [];
      service.autoAssign().subscribe((r) => (result = r));
      flush();
      // t_pant has no own Shirt price: it takes the line at the standard rate.
      expect(result.map((a) => a.tailorId)).toEqual(['t_pant']);
    } finally {
      FILES['tailors/tailor-capacity.json'] = [makeCapacity('t_shirt'), makeCapacity('t_pant')];
    }
  });

  it('should book the chosen tailor for the selected cards and replace an earlier assignment', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f1', 'v1', 'art_pant');
    service.toggleSelection(shirt);
    service.toggleSelection(pant);
    service.autoAssign().subscribe();
    flush();

    service.toggleSelection(pant);
    service.assignTailor('t_shirt').subscribe(); // manual booking needs no request

    const byCard = new Map(service.assignments().map((a) => [a.cartItemId, [a.tailorId, a.mode]]));
    expect(byCard.get(shirt)).toEqual(['t_shirt', 'auto']);
    expect(byCard.get(pant)).toEqual(['t_shirt', 'manual']);
    expect(service.assignments().length).toBe(2);
    expect(new Set(service.assignments().map((a) => a.id)).size).toBe(2);
  });

  it('should persist selection and assignments, and restore them after a refresh', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f1', 'v1', 'art_pant');
    service.toggleSelection(shirt);
    service.assignTailor('t_pant').subscribe();
    service.toggleSelection(pant);
    expect(stored().selectedIds).toEqual([pant]);

    TestBed.resetTestingModule();
    create();
    expect(service.selectedCartItemIds()).toEqual([pant]);
    expect(service.assignments().map((a) => [a.cartItemId, a.tailorId])).toEqual([[shirt, 't_pant']]);
  });

  it('should drop the selection and assignment of a removed line', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f1', 'v1', 'art_pant');
    service.toggleSelection(shirt);
    service.assignTailor('t_shirt').subscribe();
    service.toggleSelection(shirt);
    bag.removeItem(shirt);
    expect(service.assignments()).toEqual([]);
    expect(service.selectedCartItemIds()).toEqual([]);
    service.toggleSelection(pant); // next write cleans storage
    expect(stored().assignments).toEqual([]);
  });

  it('should clean saved entries of lines that are no longer in the bag on start-up, and drop old fields', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    localStorage.setItem(TailorAssignmentService.STORAGE_KEY, JSON.stringify({
      selectedIds: [shirt, 'gone'],
      assignments: [
        { id: 'a1', cartItemId: shirt, tailorId: 't', mode: 'auto', status: 'assigned', tentativeDeliveryDate: '2026-12-15', assignedAt: '' },
        { id: 'a2', cartItemId: 'gone', tailorId: 't', mode: 'manual', status: 'assigned', tentativeDeliveryDate: null, assignedAt: '' },
        { id: 'bad', cartItemId: shirt, tailorId: 't', mode: 'x', status: 'assigned' },
      ],
    }));
    TestBed.resetTestingModule();
    create();
    expect(stored().selectedIds).toEqual([shirt]);
    expect(stored().assignments).toEqual([{ id: 'a1', cartItemId: shirt, tailorId: 't', mode: 'auto', status: 'assigned', assignedAt: '' }]);
  });

  it('should emit assigned tailor details per card with a live tentative delivery date', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    service.toggleSelection(shirt);
    const views: Map<string, AssignedTailorView>[] = [];
    service.getAssignedTailors().subscribe((v) => views.push(v));
    flush();
    expect(views.at(-1)?.size).toBe(0);

    service.assignTailor('t_shirt').subscribe();
    expect(views.at(-1)?.get(shirt)).toMatchObject({
      tailorName: 'Master Shirt', contactNumber: '+91 90000 10001', statusLabel: 'Assigned · Booked', tentativeDeliveryDate: '2026-12-10',
    });

    bag.increment(shirt); // 2 Shirts = 16 h → one more stitching day
    expect(views.at(-1)?.get(shirt)?.tentativeDeliveryDate).toBe('2026-12-11');

    const pant = bag.addItem('f1', 'v1', 'art_pant');
    service.assignTailor('t_shirt', [pant]).subscribe(); // queued after the Shirts: Wed 6 h → delivered Sat
    expect(views.at(-1)?.get(pant)?.tentativeDeliveryDate).toBe('2026-12-12');

    service.unassign(shirt);
    expect(views.at(-1)?.has(shirt)).toBe(false);
    expect(views.at(-1)?.get(pant)?.tentativeDeliveryDate).toBe('2026-12-10'); // the queue moved up
  });

  it('should quote each tailor’s stitching total and delivery date for the selected cards', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt', 2);
    const pant = bag.addItem('f1', 'v1', 'art_pant');
    service.toggleSelection(shirt);
    service.toggleSelection(pant);
    let quotes = new Map<string, TailorQuote>();
    service.getTailorQuotes().subscribe((q) => (quotes = q));
    flush();
    // t_shirt: Shirt ₹200 × 2 + Pant at the standard ₹400; 16 h + 6 h = Mon, Tue, Wed → Sat.
    expect(quotes.get('t_shirt')).toEqual({
      tailorId: 't_shirt', lineCount: 2, stitchingTotal: 800, standardRateCount: 1, unpricedCount: 0, deliveryDate: '2026-12-12',
    });
    // t_pant: Shirt at the standard ₹300 × 2 + Pant ₹250.
    expect(quotes.get('t_pant')).toMatchObject({ stitchingTotal: 850, standardRateCount: 1 });
  });
});
