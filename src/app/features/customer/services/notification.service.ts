import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest, defer, map, merge, of, startWith, switchMap, take } from 'rxjs';
import { AppNotification } from '../models/account.models';
import { buildNotifications } from '../utils/notification.utils';
import { isRecord, readStore, userKey, writeStore } from '../../../shared/utils/local-store.utils';
import { AuthService } from '../../../core/auth/auth.service';
import { OrderService } from '../../orders/services/order.service';
import { PreferencesService } from './preferences.service';
import { MeasurementWorkflowService } from '../../measurements/services/measurement-workflow.service';

/** null when the order statuses could not be loaded. */
export type NotificationFeed = AppNotification[] | null;

/**
 * NotificationService — in-app order updates.
 *
 * Built from the user's orders (OrderService: status history and booked tailors)
 * and their measurement workflows (MeasurementWorkflowService),
 * filtered by the categories chosen in Settings (PreferencesService). Which
 * updates were read is kept per user on this device.
 *
 * Push / SMS notifications need the backend: future GET /api/v1/me/notifications,
 * POST /api/v1/me/notifications/read, and a device-token endpoint for push.
 */
@Injectable({
  providedIn: 'root',
})
export class NotificationService {
  public static readonly STORAGE_KEY = 'tailor_app_notifications_read';

  private readonly auth = inject(AuthService);
  private readonly orders = inject(OrderService);
  private readonly preferences = inject(PreferencesService);
  private readonly measurements = inject(MeasurementWorkflowService);
  private readonly read$ = new BehaviorSubject<Record<string, string[]>>(
    readStore<Record<string, string[]>>(NotificationService.STORAGE_KEY, {}, (v): v is Record<string, string[]> => isRecord(v))
  );

  /** The user's updates, newest first. Re-emits on every change. */
  public getNotifications(): Observable<NotificationFeed> {
    return defer(() => {
      const key = userKey(this.auth.currentUser()?.id);
      // Only a signed-in customer has measurement workflows; reloaded after each measurement change.
      const workflows$ = this.auth.activeRole() === 'customer'
        ? merge(this.measurements.changes$).pipe(startWith(null), switchMap(() => this.measurements.workflowsOrEmpty()))
        : of([]);
      return combineLatest([this.orders.getMyOrders(), this.orders.getStatusSettings(), this.preferences.getPreferences(), this.read$, workflows$]).pipe(
        map(([mine, settings, prefs, read, workflows]) =>
          settings ? buildNotifications(mine.orders, settings, prefs, new Set(read[key] ?? []), workflows) : null
        )
      );
    });
  }

  public getUnreadCount(): Observable<number> {
    return this.getNotifications().pipe(map((list) => list?.filter((n) => !n.read).length ?? 0));
  }

  public markRead(ids: readonly string[]): void {
    const key = userKey(this.auth.currentUser()?.id);
    const current = this.read$.value[key] ?? [];
    const next = [...new Set([...current, ...ids])];
    if (next.length !== current.length) this.commit({ ...this.read$.value, [key]: next });
  }

  public markAllRead(): void {
    this.getNotifications()
      .pipe(take(1))
      .subscribe((list) => this.markRead((list ?? []).map((n) => n.id)));
  }

  /** Removes `userId`'s read state (account deletion). */
  public clearForUser(userId: string): void {
    const { [userKey(userId)]: _removed, ...rest } = this.read$.value;
    this.commit(rest);
  }

  private commit(store: Record<string, string[]>): void {
    this.read$.next(store);
    writeStore(NotificationService.STORAGE_KEY, store);
  }
}
