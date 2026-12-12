import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { BehaviorSubject, startWith, switchMap } from 'rxjs';
import { AppNotification, NotificationCategory } from '../../models/account.models';
import { NotificationService } from '../../services/notification.service';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';
import { MeasurementUpdatesComponent } from '../../../measurements/components/measurement-updates/measurement-updates.component';

const CATEGORY_ICON: Record<NotificationCategory, AppIconName> = { order: 'bag', tailor: 'user', measurement: 'ruler', trial: 'calendar', delivery: 'pin' };

/**
 * Notifications — /account/notifications
 *
 * Order, tailor assignment, trial and delivery updates (NotificationService,
 * built from the user's orders). Categories turned off in Settings are hidden.
 * Opening an update marks it read and shows the order.
 */
@Component({
  selector: 'app-notifications',
  templateUrl: './notifications.page.html',
  styleUrls: ['./notifications.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, MeasurementUpdatesComponent],
})
export class NotificationsPage {
  private readonly service = inject(NotificationService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  /** undefined while loading, null on error. */
  public readonly feed = toSignal(
    this.reload$.pipe(switchMap(() => this.service.getNotifications().pipe(startWith(undefined)))),
    { initialValue: undefined }
  );
  public readonly unread = computed(() => this.feed()?.filter((n) => !n.read).length ?? 0);

  public icon(n: AppNotification): AppIconName {
    return CATEGORY_ICON[n.category];
  }

  public onOpen(n: AppNotification): void {
    this.service.markRead([n.id]);
    this.navCtrl.navigateForward(['/orders', n.orderId]);
  }

  public onMarkAllRead(): void {
    this.service.markAllRead();
  }

  public onSettings(): void {
    this.navCtrl.navigateForward('/account/settings');
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account');
  }
}
