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
    <nav class="tailor-tabbar" aria-label="Tailor navigation">
      <div class="tabs">
        @for (t of tabs; track t.id) {
          <button
            type="button"
            class="tab"
            [class.active]="t.id === active()"
            [attr.data-tab]="t.id"
            [attr.aria-current]="t.id === active() ? 'page' : null"
            (click)="onSelect(t.id, t.route)"
          >
            @if (t.id === active()) { <span class="indicator" aria-hidden="true"></span> }
            <app-icon [name]="t.icon" [size]="22" />
            <span class="label">{{ t.label }}</span>
            @if (t.id === 'orders' && newRequests() > 0) {
              <span class="badge" [attr.aria-label]="newRequests() + ' new requests'">{{ newRequests() > 9 ? '9+' : newRequests() }}</span>
            }
          </button>
        }
      </div>
    </nav>
  `,
  styles: `
    .tailor-tabbar {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 50;
      background: var(--app-color-primary);
      box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.22);
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    .tabs {
      max-width: 480px;
      height: 60px;
      margin: 0 auto;
      display: flex;
    }
    .tab {
      position: relative;
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      border: none;
      background: transparent;
      color: var(--app-color-text-light, #8da2b5);
      font-family: var(--font-body);
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .tab.active {
      color: var(--app-color-teal-on-dark, #2dd4bf);
    }
    .label {
      font-size: 10.5px;
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
    }
    .tab.active .label {
      font-weight: 700;
    }
    .indicator {
      position: absolute;
      top: 0;
      left: 50%;
      width: 26px;
      height: 3px;
      transform: translateX(-50%);
      border-radius: 0 0 3px 3px;
      background: var(--app-color-teal-on-dark, #2dd4bf);
    }
    .badge {
      position: absolute;
      top: 5px;
      left: calc(50% + 6px);
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      border-radius: 8px;
      background: var(--app-color-marigold);
      color: var(--app-color-primary);
      font-size: 10px;
      font-weight: 800;
      line-height: 16px;
      text-align: center;
      box-shadow: 0 0 0 2px var(--app-color-primary);
    }
  `,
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
