import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AsyncPipe, DatePipe } from '@angular/common';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, catchError, merge, of, startWith, switchMap } from 'rxjs';
import { ApiError, errorMessage } from '../../../../core/api/api.models';
import { TailorOrderDto, RejectTailorOrderRequest } from '../../models/tailor-portal.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { TailorAccountService } from '../../services/tailor-account.service';
import { TailorDashboardService } from '../../services/tailor-dashboard.service';
import { TailorOrderService } from '../../services/tailor-order.service';
import { initials } from '../../../customer/utils/account.utils';
import { toLocalDateString } from '../../../../shared/utils/date.utils';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { itemsSummary } from '../../utils/tailor-order.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { RejectSheetComponent } from '../../components/reject-sheet/reject-sheet.component';
import { TailorOrderCardComponent } from '../../components/tailor-order-card/tailor-order-card.component';
import { TailorTabBarComponent } from '../../components/tailor-tab-bar/tailor-tab-bar.component';
import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { TailorProfileService } from '../../services/tailor-profile.service';
import { missingOptionalDetails, profileCompletion } from '../../utils/tailor-profile.utils';

/**
 * Tailor Dashboard — /tailor/dashboard.
 * Welcome and Online/Offline, today's numbers, earnings, new requests (accept /
 * decline), today's work, stitching, trials, ready orders, deadlines, quick actions.
 */
@Component({
  selector: 'app-tailor-dashboard',
  templateUrl: './tailor-dashboard.page.html',
  styleUrls: ['./tailor-dashboard.page.scss'],
  standalone: true,
  imports: [IonContent, AsyncPipe, DatePipe, MediaUrlPipe, AppIconComponent, MoneyPipe, TailorTabBarComponent, TailorOrderCardComponent, RejectSheetComponent],
})
export class TailorDashboardPage {
  private readonly dashboard = inject(TailorDashboardService);
  private readonly orders = inject(TailorOrderService);
  private readonly account = inject(TailorAccountService);
  private readonly auth = inject(AuthService);
  private readonly tailorProfile = inject(TailorProfileService);
  private readonly navCtrl = inject(NavController);
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.dashboard.changes$).pipe(startWith(null)), () => this.dashboard.getDashboard()),
    { initialValue: LOADING }
  );
  public readonly view = computed(() => dataOf(this.state()));
  /** The tailor's own profile and shop (registration), for the shop name, logo and completeness. */
  public readonly ownProfile = toSignal(this.tailorProfile.changes$.pipe(
      startWith(null),
      switchMap(() => this.tailorProfile.getMine().pipe(catchError(() => of(null))))
    ),
    { initialValue: null }
  );
  public readonly shopName = computed(() => this.ownProfile()?.shop?.shopName ?? this.view()?.profile.tailor?.shopName ?? null);
  public readonly logo = computed(() => this.ownProfile()?.shop?.logo?.url ?? this.view()?.profile.tailor?.shopLogoUrl ?? null);
  public readonly completion = computed(() => {
    const s = this.ownProfile();
    if (!s?.profile || !s.shop) return null;
    return { percent: profileCompletion(s.profile, s.shop), missing: missingOptionalDetails(s.profile, s.shop) };
  });
  public readonly lookups = toSignal(this.account.getLookups().pipe(catchError(() => of(null))), { initialValue: null });

  public readonly today = toLocalDateString(new Date());
  public readonly greeting = greetingFor(new Date());
  public readonly name = computed(() => this.ownProfile()?.profile?.fullName ?? this.view()?.profile.tailor?.name ?? this.auth.currentUser()?.name ?? 'Tailor');
  public readonly photo = computed(() => this.ownProfile()?.profile?.profileImage?.url ?? this.view()?.profile.tailor?.imageUrl ?? null);
  public readonly initials = computed(() => initials(this.name()));
  public readonly online = computed(() => this.view()?.availability.isAcceptingOrders ?? false);

  public readonly togglingOnline = signal(false);
  public readonly busyOrderId = signal<string | null>(null);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly rejectTarget = signal<TailorOrderDto | null>(null);
  public readonly rejectError = signal<ApiError | null>(null);

  public summary(order: TailorOrderDto): string {
    return itemsSummary(order);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onToggleOnline(): void {
    if (this.togglingOnline() || !this.view()) return;
    const next = !this.online();
    this.togglingOnline.set(true);
    this.message.set(null);
    this.account.setOnline(next).subscribe({
      next: () => {
        this.togglingOnline.set(false);
        this.message.set({ text: next ? 'You are online. Customers can book you.' : 'You are offline. You will get no new orders.', error: false });
      },
      error: (err) => {
        this.togglingOnline.set(false);
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }

  public onAccept(order: TailorOrderDto): void {
    if (this.busyOrderId()) return;
    this.busyOrderId.set(order.id);
    this.message.set(null);
    this.orders.accept(order.id).subscribe({
      next: () => {
        this.busyOrderId.set(null);
        this.message.set({ text: `Order ${order.orderNumber} accepted. It is now in My Work.`, error: false });
      },
      error: (err) => {
        this.busyOrderId.set(null);
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }

  public onDecline(order: TailorOrderDto): void {
    this.rejectError.set(null);
    this.rejectTarget.set(order);
  }

  public onCancelDecline(): void {
    this.rejectTarget.set(null);
  }

  public onConfirmDecline(request: RejectTailorOrderRequest): void {
    const order = this.rejectTarget();
    if (!order) return;
    this.busyOrderId.set(order.id);
    this.orders.reject(order.id, request).subscribe({
      next: () => {
        this.busyOrderId.set(null);
        this.rejectTarget.set(null);
        this.message.set({ text: `Order ${order.orderNumber} declined.`, error: false });
      },
      error: (err) => {
        this.busyOrderId.set(null);
        this.rejectError.set(err instanceof ApiError ? err : new ApiError(500, 'SERVER_ERROR', errorMessage(err)));
      },
    });
  }

  public onOpen(order: TailorOrderDto): void {
    this.navCtrl.navigateForward(['/tailor/orders', order.id]);
  }

  public onGo(path: string, tab?: string): void {
    if (path === '/tailor/orders' || path === '/tailor/work' || path === '/tailor/earnings') {
      this.navCtrl.navigateRoot(path, { animated: false, queryParams: tab ? { tab } : undefined });
    } else {
      this.navCtrl.navigateForward(path);
    }
  }

  public onSwitchRole(): void {
    this.navCtrl.navigateRoot('/select-role');
  }
}

function greetingFor(date: Date): string {
  const h = date.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
