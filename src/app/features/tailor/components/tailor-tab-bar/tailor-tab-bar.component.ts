import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { NavController } from '@ionic/angular';
import { catchError, filter, map, merge, of, startWith, switchMap } from 'rxjs';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';
import { TailorOrderService } from '../../services/tailor-order.service';

export type TailorTab = 'dashboard' | 'orders' | 'work' | 'earnings' | 'menu';

const TABS: { id: TailorTab; label: string; icon: AppIconName; route: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid', route: '/tailor/dashboard' },
  { id: 'orders', label: 'My Orders', icon: 'inbox', route: '/tailor/orders' },
  { id: 'work', label: 'My Work', icon: 'scissors', route: '/tailor/work' },
  { id: 'earnings', label: 'Earnings', icon: 'wallet', route: '/tailor/earnings' },
  { id: 'menu', label: 'Menu', icon: 'menu', route: '/tailor/menu' },
];

const pathOf = (url: string): string => url.split(/[?#]/)[0];

/** The tab a tailor route belongs to: sub-pages light up their parent tab. */
export function tailorTabForUrl(url: string): TailorTab {
  const path = pathOf(url);
  if (path.startsWith('/tailor/dashboard') || path.startsWith('/tailor/notifications')) return 'dashboard';
  if (path.startsWith('/tailor/orders')) return 'orders';
  if (path.startsWith('/tailor/work')) return 'work';
  if (path.startsWith('/tailor/earnings')) return 'earnings';
  return 'menu';
}

/** Tailor routes that show the bottom navigation: all of them except profile setup (registration). */
export function showsTailorTabBar(url: string): boolean {
  const path = pathOf(url);
  return path.startsWith('/tailor/') && !path.startsWith('/tailor/register');
}

/**
 * Bottom navigation of the tailor portal (separate from the customer tab bar).
 * Rendered once by the app shell on every tailor screen so the tabs are always reachable;
 * the active tab follows the URL and the My Orders badge counts new requests.
 */
@Component({
  selector: 'app-tailor-tab-bar',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="app-bottom-nav" aria-label="Tailor navigation">
      <div class="navbar-tabs-container">
        @for (t of tabs; track t.id) {
          <button
            type="button"
            class="nav-tab-btn"
            [class.active]="t.id === active()"
            [attr.data-tab]="t.id"
            [attr.aria-current]="t.id === active() ? 'page' : null"
            (click)="onSelect(t.id, t.route)"
          >
            <app-icon class="nav-tab-icon" [name]="t.icon" [size]="22" />
            <span class="nav-tab-label">{{ t.label }}</span>
            @if (t.id === 'orders' && newRequests() > 0) {
              <span class="nav-tab-badge" [attr.aria-label]="newRequests() + ' new requests'">{{ newRequests() > 9 ? '9+' : newRequests() }}</span>
            }
          </button>
        }
      </div>
    </nav>
  `,
  // Look and layout: the shared bottom navigation (src/app/shared/styles/_bottom-nav.scss).
})
export class TailorTabBarComponent {
  private readonly navCtrl = inject(NavController);
  private readonly router = inject(Router);
  private readonly orders = inject(TailorOrderService);
  public readonly tabs = TABS;

  private readonly navigated$ = this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd));
  private readonly url = toSignal(this.navigated$.pipe(map((e) => e.urlAfterRedirects)), { initialValue: this.router.url });

  public readonly active = computed(() => tailorTabForUrl(this.url()));

  /** New order requests (badge on My Orders), refreshed on navigation and after any order change. */
  public readonly newRequests = toSignal(
    merge(this.navigated$, this.orders.changes$).pipe(
      startWith(null),
      switchMap(() => this.orders.listGroup('new', 1, 1).pipe(map((p) => p.pagination.totalItems), catchError(() => of(0))))
    ),
    { initialValue: 0 }
  );

  /** Tapping a tab goes to its main screen, also from one of its sub-pages. */
  public onSelect(_id: TailorTab, route: string): void {
    if (pathOf(this.router.url) !== route) this.navCtrl.navigateRoot(route, { animated: false });
  }
}
