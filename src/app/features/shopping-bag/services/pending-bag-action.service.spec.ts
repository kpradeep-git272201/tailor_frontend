import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PendingBagActionService } from './pending-bag-action.service';
import { ShoppingBagService } from './shopping-bag.service';

describe('PendingBagActionService', () => {
  let service: PendingBagActionService;
  let addItem: ReturnType<typeof vi.fn>;
  const item = { fabricId: 'fab_1', variantId: 'v_1', articleId: 'art_shirt', quantity: 2, redirectTo: '/bag' };

  beforeEach(() => {
    localStorage.clear();
    addItem = vi.fn(() => 'line_1');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: ShoppingBagService, useValue: { addItem } }] });
    service = TestBed.inject(PendingBagActionService);
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('should keep the item across a reload (localStorage) and add it exactly once', () => {
    service.save(item);
    // A fresh instance, as after a page refresh or app restart.
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: ShoppingBagService, useValue: { addItem } }] });
    const afterReload = TestBed.inject(PendingBagActionService);
    expect(afterReload.peek()).toMatchObject(item);
    expect(afterReload.resume()).toBe('/bag');
    expect(afterReload.resume()).toBeNull();
    expect(addItem).toHaveBeenCalledExactlyOnceWith('fab_1', 'v_1', 'art_shirt', 2);
    expect(localStorage.getItem(PendingBagActionService.STORAGE_KEY)).toBeNull();
  });

  it('should replace an earlier pending item and drop it on clear', () => {
    service.save(item);
    service.save({ ...item, variantId: 'v_2' });
    expect(service.peek()?.variantId).toBe('v_2');
    service.clear();
    expect(service.hasPending()).toBe(false);
    expect(service.resume()).toBeNull();
    expect(addItem).not.toHaveBeenCalled();
  });

  it('should ignore an abandoned action after it expires', () => {
    vi.useFakeTimers();
    service.save(item);
    vi.advanceTimersByTime(PendingBagActionService.MAX_AGE_MS + 1000);
    expect(service.resume()).toBeNull();
    expect(addItem).not.toHaveBeenCalled();
    expect(localStorage.getItem(PendingBagActionService.STORAGE_KEY)).toBeNull();
  });

  it('should ignore broken or unsafe stored data', () => {
    for (const bad of ['not json', '{}', JSON.stringify({ ...item, createdAt: new Date().toISOString(), redirectTo: 'https://evil.example' }), JSON.stringify({ ...item, createdAt: new Date().toISOString(), quantity: 0 })]) {
      localStorage.setItem(PendingBagActionService.STORAGE_KEY, bad);
      expect(service.resume()).toBeNull();
    }
    expect(addItem).not.toHaveBeenCalled();
  });
});
