import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ShoppingBagService } from './shopping-bag.service';
import { BagView } from '../models/bag.models';
import { FABRIC_DTOS, MOCK, URLS } from '../../../testing/mock-catalog';

describe('ShoppingBagService', () => {
  let httpMock: HttpTestingController;
  const KEY = ShoppingBagService.STORAGE_KEY;
  const chargesUrl = 'assets/mock-data/bag/bag-charges.json';

  function create(): ShoppingBagService {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    httpMock = TestBed.inject(HttpTestingController);
    return TestBed.inject(ShoppingBagService);
  }

  function flushCatalog() {
    httpMock.expectOne(URLS.articles).flush(MOCK.articles);
    httpMock.expectOne(URLS.categories).flush(MOCK.categories);
    httpMock.expectOne(URLS.fabrics).flush(FABRIC_DTOS);
    httpMock.expectOne(URLS.variants).flush(MOCK.variants);
    httpMock.expectOne(URLS.images).flush(MOCK.images);
    httpMock.expectOne(chargesUrl).flush({ currency: 'INR', deliveryChargeMinor: 0, handlingChargeMinor: 900 });
  }

  const stored = () => JSON.parse(localStorage.getItem(KEY) ?? '[]') as Record<string, unknown>[];
  const summary = (bag: ShoppingBagService) => bag.entries().map((e) => [e.fabricId, e.articleId, e.quantity]);

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    httpMock?.verify();
    localStorage.clear();
  });

  it('should start empty', () => {
    const bag = create();
    expect(bag.entries()).toEqual([]);
    expect(bag.itemCount()).toBe(0);
  });

  it('should add items, merge the same fabric + colour + article, and count quantities', () => {
    const bag = create();
    const first = bag.addItem('f1', 'v1', 'art_shirt');
    bag.addItem('f2', 'v2', 'art_shirt');
    expect(bag.addItem('f1', 'v1', 'art_shirt')).toBe(first);
    expect(summary(bag)).toEqual([['f1', 'art_shirt', 2], ['f2', 'art_shirt', 1]]);
    expect(bag.itemCount()).toBe(3);
    expect(bag.quantityOf('f1', 'v1', 'art_shirt')).toBe(2);
    expect(bag.quantityOf('f1', 'v1', 'art_pant')).toBe(0);
  });

  it('should only store references and choices, not product data', () => {
    const bag = create();
    bag.addItem('f1', 'v1', 'art_shirt', 2);
    expect(Object.keys(stored()[0]).sort()).toEqual(['addedAt', 'articleId', 'fabricId', 'id', 'quantity', 'variantId']);
  });

  it('should persist the bag so a new service instance (page refresh) restores it', () => {
    create().addItem('f3', 'v3', 'art_pant', 4);
    TestBed.resetTestingModule();
    const reloaded = create();
    expect(summary(reloaded)).toEqual([['f3', 'art_pant', 4]]);
  });

  it('should ignore corrupt storage', () => {
    localStorage.setItem(KEY, '{not json');
    expect(create().entries()).toEqual([]);
    TestBed.resetTestingModule();
    localStorage.setItem(KEY, JSON.stringify([
      { id: 1 },
      { id: 'a', fabricId: 'a', variantId: 'b', articleId: 'art_shirt', quantity: 50, addedAt: '' },
      { id: 'p', fabricId: 'a', variantId: 'b', articleId: null, quantity: 1, addedAt: '' },
    ]));
    expect(summary(create())).toEqual([['a', 'art_shirt', 10]]);
  });

  it('should convert lines saved without an article to the fabric’s own article', () => {
    localStorage.setItem(KEY, JSON.stringify([
      { id: 'f1__v1', fabricId: 'f1', variantId: 'v1', quantity: 2, addedAt: 'x' },
      { id: 'f3__v3', fabricId: 'f3', variantId: 'v3', quantity: 1, addedAt: 'y' },
    ]));
    const bag = create();
    httpMock.expectOne(URLS.fabrics).flush(FABRIC_DTOS);
    expect(summary(bag)).toEqual([['f1', 'art_shirt', 2], ['f3', 'art_pant', 1]]);
    expect(stored().map((e) => e['articleId'])).toEqual(['art_shirt', 'art_pant']);
  });

  it('should change quantities within 1..10', () => {
    const bag = create();
    const id = bag.addItem('f1', 'v1', 'art_shirt');
    bag.decrement(id);
    expect(bag.entries()[0].quantity).toBe(1);
    bag.increment(id);
    bag.increment(id);
    expect(bag.entries()[0].quantity).toBe(3);
    bag.setQuantity(id, 42);
    expect(bag.entries()[0].quantity).toBe(10);
  });

  it('should remove an item and restore it with undo at the same position', () => {
    const bag = create();
    const a = bag.addItem('f1', 'v1', 'art_shirt');
    const b = bag.addItem('f2', 'v2', 'art_shirt');
    const c = bag.addItem('f3', 'v3', 'art_pant');
    const removed = bag.removeItem(b)!;
    expect(bag.entries().map((e) => e.id)).toEqual([a, c]);
    bag.restoreItem(removed.entry, removed.index);
    expect(bag.entries().map((e) => e.id)).toEqual([a, b, c]);
    expect(bag.removeItem('nope')).toBeNull();
  });

  it('should switch colour and merge with an existing line of that colour and article', () => {
    const bag = create();
    const mint = bag.addItem('f1', 'v1', 'art_shirt', 2);
    bag.addItem('f1', 'v1b', 'art_shirt', 1);
    bag.changeVariant(mint, 'v1b');
    expect(bag.entries().map((e) => [e.variantId, e.quantity])).toEqual([['v1b', 3]]);
  });

  describe('Add More Item', () => {
    it('should add a pending card below the line that is not counted, billed or saved', () => {
      const bag = create();
      const shirt = bag.addItem('f1', 'v1', 'art_shirt', 2);
      const other = bag.addItem('f2', 'v2', 'art_shirt');
      const pending = bag.addMoreItem(shirt)!;
      expect(bag.entries().map((e) => e.id)).toEqual([shirt, pending, other]);
      expect(bag.entries()[1]).toMatchObject({ fabricId: 'f1', variantId: 'v1', articleId: null, quantity: 1 });
      expect(bag.itemCount()).toBe(3);
      expect(stored().map((e) => e['id'])).toEqual([shirt, other]);
      expect(bag.addMoreItem('nope')).toBeNull();
    });

    it('should confirm a card when an article is selected and refuse an article already used for that fabric', () => {
      const bag = create();
      const shirt = bag.addItem('f1', 'v1', 'art_shirt');
      const pending = bag.addMoreItem(shirt)!;
      expect(bag.selectArticle(pending, 'art_shirt')).toBe(false);
      expect(bag.entries()[1].articleId).toBeNull();

      expect(bag.selectArticle(pending, 'art_pant')).toBe(true);
      expect(bag.itemCount()).toBe(2);
      expect(stored().map((e) => e['articleId'])).toEqual(['art_shirt', 'art_pant']);

      // Clearing makes it pending again: out of the count and storage.
      expect(bag.selectArticle(pending, null)).toBe(true);
      expect(bag.itemCount()).toBe(1);
      expect(stored().length).toBe(1);
    });

    it('should drop pending cards on refresh but keep confirmed lines', () => {
      const bag = create();
      const shirt = bag.addItem('f1', 'v1', 'art_shirt');
      bag.selectArticle(bag.addMoreItem(shirt)!, 'art_pant');
      bag.addMoreItem(shirt);
      TestBed.resetTestingModule();
      expect(summary(create())).toEqual([['f1', 'art_shirt', 1], ['f1', 'art_pant', 1]]);
    });
  });

  it('should emit a resolved bag view that updates on every change and bills confirmed lines only', () => {
    const bag = create();
    const shirt = bag.addItem('f1', 'v1', 'art_shirt', 2);
    const views: BagView[] = [];
    bag.getBagView().subscribe((v) => views.push(v));
    flushCatalog();
    expect(views.at(-1)?.totals).toEqual({ itemCount: 2, itemTotal: 998, deliveryCharge: 0, handlingCharge: 9, grandTotal: 1007 });

    const pending = bag.addMoreItem(shirt)!;
    expect(views.at(-1)?.lines.map((l) => l.selectionStatus)).toEqual(['confirmed', 'pending']);
    expect(views.at(-1)?.totals.grandTotal).toBe(1007);

    bag.selectArticle(pending, 'art_pant');
    expect(views.at(-1)?.totals.grandTotal).toBe(1506);

    bag.removeItem(pending);
    bag.increment(shirt);
    expect(views.at(-1)?.totals.grandTotal).toBe(1506);

    bag.removeItem(shirt);
    expect(views.at(-1)?.lines).toEqual([]);
    expect(views.at(-1)?.totals.grandTotal).toBe(0);
  });
});
