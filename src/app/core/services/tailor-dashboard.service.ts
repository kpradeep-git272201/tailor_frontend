import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest, map, merge } from 'rxjs';
import { EarningsSummaryDto, TailorAvailabilityDto } from '../models/tailor-portal.models';
import { toLocalDateString } from '../utils/delivery-schedule.utils';
import { TailorDashboard, buildTailorDashboard } from '../utils/tailor-order.utils';
import { TailorAccountService, TailorProfileView } from './tailor-account.service';
import { TailorEarningsService } from './tailor-earnings.service';
import { TailorNotificationService } from './tailor-notification.service';
import { TailorOrderService } from './tailor-order.service';

export interface TailorDashboardView {
  profile: TailorProfileView;
  availability: TailorAvailabilityDto;
  board: TailorDashboard;
  earnings: EarningsSummaryDto;
  unreadNotifications: number;
}

/** TailorDashboardService — everything the Dashboard shows, from the tailor services. */
@Injectable({
  providedIn: 'root',
})
export class TailorDashboardService {
  private readonly account = inject(TailorAccountService);
  private readonly orders = inject(TailorOrderService);
  private readonly earnings = inject(TailorEarningsService);
  private readonly notifications = inject(TailorNotificationService);

  /** Emits when anything the dashboard shows has changed. */
  public readonly changes$: Observable<void> = merge(this.account.changes$, this.orders.changes$, this.notifications.changes$);

  public getDashboard(now: Date = new Date()): Observable<TailorDashboardView> {
    return combineLatest([
      this.account.getProfile(),
      this.account.getAvailability(),
      this.orders.getOpenOrders(),
      this.earnings.getSummary(),
      this.notifications.getUnreadCount(),
    ]).pipe(
      map(([profile, availability, open, earnings, unreadNotifications]) => ({
        profile,
        availability,
        board: buildTailorDashboard(open, toLocalDateString(now), now),
        earnings,
        unreadNotifications,
      }))
    );
  }
}
