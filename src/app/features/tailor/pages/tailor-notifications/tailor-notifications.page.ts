import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Pagination, errorMessage } from '../../../../core/api/api.models';
import { TailorNotificationDto, TailorNotificationType } from '../../models/tailor-portal.models';
import { TailorNotificationService } from '../../services/tailor-notification.service';
import { tailorNotificationText } from '../../utils/tailor-order.utils';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';
import { MeasurementUpdatesComponent } from '../../../measurements/components/measurement-updates/measurement-updates.component';
import { formatMinor } from '../../../../shared/pipes/money.pipe';

const PAGE_SIZE = 20;
const ICON: Record<TailorNotificationType, AppIconName> = {
  order_request: 'inbox',
  order_cancelled: 'close',
  trial_reminder: 'calendar',
  delivery_due: 'truck',
  payout_sent: 'wallet',
  measurement_submitted: 'ruler',
  measurement_approved: 'check',
  measurement_correction: 'alert',
};

/** Notifications — /tailor/notifications. Tapping one marks it read and opens its order. */
@Component({
  selector: 'app-tailor-notifications',
  templateUrl: './tailor-notifications.page.html',
  styleUrls: ['./tailor-notifications.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, MeasurementUpdatesComponent],
})
export class TailorNotificationsPage {
  private readonly notifications = inject(TailorNotificationService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });

  public readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  public readonly loadError = signal<string | null>(null);
  public readonly items = signal<TailorNotificationDto[]>([]);
  public readonly pagination = signal<Pagination | null>(null);
  public readonly loadingMore = signal(false);
  public readonly message = signal<string | null>(null);

  public readonly unread = computed(() => this.items().filter((n) => !n.readAt).length);
  public readonly rows = computed(() =>
    this.items().map((n) => ({ n, icon: ICON[n.type] ?? ('bell' as AppIconName), ...tailorNotificationText(n, formatMinor) }))
  );

  constructor() {
    this.load();
  }

  public load(): void {
    this.status.set('loading');
    this.notifications.list(1, PAGE_SIZE).subscribe({
      next: (p) => {
        this.items.set(p.items);
        this.pagination.set(p.pagination);
        this.status.set('ready');
      },
      error: (err) => {
        this.loadError.set(errorMessage(err));
        this.status.set('error');
      },
    });
  }

  public onMore(): void {
    const p = this.pagination();
    if (!p?.hasNext || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.notifications.list(p.page + 1, PAGE_SIZE).subscribe({
      next: (next) => {
        this.items.update((list) => [...list, ...next.items.filter((n) => !list.some((o) => o.id === n.id))]);
        this.pagination.set(next.pagination);
        this.loadingMore.set(false);
      },
      error: (err) => {
        this.loadingMore.set(false);
        this.message.set(errorMessage(err));
      },
    });
  }

  public onOpen(n: TailorNotificationDto): void {
    if (!n.readAt) this.markLocal([n.id]);
    if (!n.readAt) this.notifications.markRead([n.id]).subscribe({ error: () => undefined });
    if (n.tailorOrderId) this.navCtrl.navigateForward(['/tailor/orders', n.tailorOrderId]);
    else if (n.type === 'payout_sent') this.navCtrl.navigateRoot('/tailor/earnings');
  }

  public onMarkAll(): void {
    const ids = this.items().filter((n) => !n.readAt).map((n) => n.id);
    if (!ids.length) return;
    this.message.set(null);
    this.notifications.markAllRead().subscribe({
      next: () => this.markLocal(ids),
      error: (err) => this.message.set(errorMessage(err)),
    });
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/tailor/dashboard');
  }

  private markLocal(ids: string[]): void {
    const now = new Date().toISOString();
    this.items.update((list) => list.map((n) => (ids.includes(n.id) && !n.readAt ? { ...n, readAt: now } : n)));
  }
}
