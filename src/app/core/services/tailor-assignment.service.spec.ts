import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TailorAssignmentService } from './tailor-assignment.service';
import { ShoppingBagService } from './shopping-bag.service';
import { AssignedTailorView, TailorAssignment } from '../models/tailor-assignment.models';

describe('TailorAssignmentService', () => {
  let httpMock: HttpTestingController;
  let bag: ShoppingBagService;
  let service: TailorAssignmentService;
  const SCHEDULES_URL = 'assets/mock-data/tailors/tailor-schedules.json';
  const RULES_URL = 'assets/mock-data/tailors/auto-assign-rules.json';
  const TAILORS_URL = 'assets/mock-data/tailors/tailors.json';
  const schedules = [
    { tailorId: 't_shirt', tentativeDeliveryDate: '2026-12-15' },
    { tailorId: 't_pant', tentativeDeliveryDate: '2026-12-15' },
  ];
  const rules = { defaultTailorId: 't_shirt', rules: [{ articleId: 'art_pant', tailorId: 't_pant' }] };

  function create() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    httpMock = TestBed.inject(HttpTestingController);
    bag = TestBed.inject(ShoppingBagService);
    service = TestBed.inject(TailorAssignmentService);
  }

  const stored = () => JSON.parse(localStorage.getItem(TailorAssignmentService.STORAGE_KEY) ?? 'null');

  beforeEach(() => {
    localStorage.clear();
    create();
  });
  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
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

  it('should auto-assign only the selected cards, using the mock rules and schedules', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f1', 'v1', 'art_pant');
    const other = bag.addItem('f2', 'v2', 'art_shirt');
    service.toggleSelection(shirt);
    service.toggleSelection(pant);

    let result: TailorAssignment[] = [];
    service.autoAssign().subscribe((r) => (result = r));
    httpMock.expectOne(RULES_URL).flush(rules);
    httpMock.expectOne(SCHEDULES_URL).flush(schedules);

    expect(result.map((a) => [a.cartItemId, a.tailorId, a.mode, a.tentativeDeliveryDate])).toEqual([
      [shirt, 't_shirt', 'auto', '2026-12-15'],
      [pant, 't_pant', 'auto', '2026-12-15'],
    ]);
    expect(service.assignments().map((a) => a.cartItemId)).not.toContain(other);
    expect(service.selectedCartItemIds()).toEqual([]); // assigned cards are unticked
  });

  it('should book the chosen tailor for the selected cards and replace an earlier assignment', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f1', 'v1', 'art_pant');
    service.toggleSelection(shirt);
    service.toggleSelection(pant);
    service.autoAssign().subscribe();
    httpMock.expectOne(RULES_URL).flush(rules);
    httpMock.expectOne(SCHEDULES_URL).flush(schedules);

    service.toggleSelection(pant);
    service.assignTailor('t_shirt').subscribe(); // schedules are cached by MockDataService: no second request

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
    httpMock.expectOne(SCHEDULES_URL).flush(schedules);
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
    httpMock.expectOne(SCHEDULES_URL).flush(schedules);
    service.toggleSelection(shirt);
    bag.removeItem(shirt);
    expect(service.assignments()).toEqual([]);
    expect(service.selectedCartItemIds()).toEqual([]);
    service.toggleSelection(pant); // next write cleans storage
    expect(stored().assignments).toEqual([]);
  });

  it('should clean saved entries of lines that are no longer in the bag on start-up', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    localStorage.setItem(TailorAssignmentService.STORAGE_KEY, JSON.stringify({
      selectedIds: [shirt, 'gone'],
      assignments: [
        { id: 'a1', cartItemId: shirt, tailorId: 't', mode: 'auto', status: 'assigned', tentativeDeliveryDate: null, assignedAt: '' },
        { id: 'a2', cartItemId: 'gone', tailorId: 't', mode: 'manual', status: 'assigned', tentativeDeliveryDate: null, assignedAt: '' },
        { id: 'bad', cartItemId: shirt, tailorId: 't', mode: 'x', status: 'assigned' },
      ],
    }));
    TestBed.resetTestingModule();
    create();
    expect(stored().selectedIds).toEqual([shirt]);
    expect(stored().assignments.map((a: TailorAssignment) => a.id)).toEqual(['a1']);
  });

  it('should emit assigned tailor details per card, joined with the tailor profiles', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    service.toggleSelection(shirt);
    const views: Map<string, AssignedTailorView>[] = [];
    service.getAssignedTailors().subscribe((v) => views.push(v));
    httpMock.expectOne(TAILORS_URL).flush([
      { id: 't_shirt', name: 'Master Shirt', specialty: '', experience: '', rating: 5, distance: '', imageUrl: 's.jpg', contactNumber: '+91 90000 10001' },
    ]);
    expect(views.at(-1)?.size).toBe(0);

    service.assignTailor('t_shirt').subscribe();
    httpMock.expectOne(SCHEDULES_URL).flush(schedules);
    expect(views.at(-1)?.get(shirt)).toMatchObject({
      tailorName: 'Master Shirt', contactNumber: '+91 90000 10001', statusLabel: 'Assigned · Booked', tentativeDeliveryDate: '2026-12-15',
    });

    service.unassign(shirt);
    expect(views.at(-1)?.size).toBe(0);
  });
});
