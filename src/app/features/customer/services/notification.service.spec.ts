import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BehaviorSubject, firstValueFrom, of } from 'rxjs';
import { NotificationService } from './notification.service';
import { AuthService } from '../../../core/auth/auth.service';
import { OrderService } from '../../orders/services/order.service';
import { PreferencesService } from './preferences.service';
import { MeasurementWorkflowService } from '../../measurements/services/measurement-workflow.service';
import { UserPreferences } from '../models/account.models';
import { OrderStatusSettings } from '../../orders/models/order.models';
import { makeOrder, makeOrderStatusSettings } from '../../../testing/mock-checkout';

describe('NotificationService', () => {
  let service: NotificationService;
  let prefs$: BehaviorSubject<UserPreferences>;
  let settings: OrderStatusSettings | null;
  const order = makeOrder({}, ['confirmed', 'stitching']);

  function create() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: signal({ id: 'usr_1' }), activeRole: signal('customer') } },
        { provide: MeasurementWorkflowService, useValue: { changes$: of(), workflowsOrEmpty: () => of([]) } },
        { provide: OrderService, useValue: { getMyOrders: () => of({ orders: [order], serverError: false }), getStatusSettings: () => of(settings) } },
        { provide: PreferencesService, useValue: { getPreferences: () => prefs$ } },
      ],
    });
    service = TestBed.inject(NotificationService);
  }

  beforeEach(() => {
    localStorage.clear();
    settings = makeOrderStatusSettings();
    prefs$ = new BehaviorSubject<UserPreferences>({ language: 'en', notifications: { order: true, tailor: true, measurement: true, trial: true, delivery: true } });
    create();
  });
  afterEach(() => localStorage.clear());

  it('should list the order updates, all unread at first', async () => {
    expect(await firstValueFrom(service.getNotifications())).toHaveLength(3);
    expect(await firstValueFrom(service.getUnreadCount())).toBe(3);
  });

  it('should be null when the order statuses could not be loaded', async () => {
    settings = null;
    expect(await firstValueFrom(service.getNotifications())).toBeNull();
    expect(await firstValueFrom(service.getUnreadCount())).toBe(0);
  });

  it('should remember which updates were read', async () => {
    const [first] = (await firstValueFrom(service.getNotifications()))!;
    service.markRead([first.id]);
    expect(await firstValueFrom(service.getUnreadCount())).toBe(2);
    create();
    expect(await firstValueFrom(service.getUnreadCount())).toBe(2);
    service.markAllRead();
    expect(await firstValueFrom(service.getUnreadCount())).toBe(0);
    service.clearForUser('usr_1');
    expect(await firstValueFrom(service.getUnreadCount())).toBe(3);
  });

  it('should follow the notification settings', async () => {
    prefs$.next({ language: 'en', notifications: { order: false, tailor: true, measurement: true, trial: true, delivery: true } });
    expect((await firstValueFrom(service.getNotifications()))!.map((n) => n.category)).toEqual(['tailor']);
  });
});
