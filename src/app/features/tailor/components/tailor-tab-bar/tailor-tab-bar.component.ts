import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { NavController } from '@ionic/angular';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';

export type TailorTab = 'dashboard' | 'orders' | 'work' | 'earnings' | 'menu';

const TABS: { id: TailorTab; label: string; icon: AppIconName; route: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid', route: '/tailor/dashboard' },
  { id: 'orders', label: 'My Orders', icon: 'inbox', route: '/tailor/orders' },
  { id: 'work', label: 'My Work', icon: 'scissors', route: '/tailor/work' },
  { id: 'earnings', label: 'Earnings', icon: 'wallet', route: '/tailor/earnings' },
  { id: 'menu', label: 'Menu', icon: 'menu', route: '/tailor/menu' },
];

/** Bottom navigation of the tailor portal (separate from the customer tab bar). */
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
  public readonly active = input.required<TailorTab>();
  /** New order requests (badge on My Orders). */
  public readonly newRequests = input<number>(0);
  public readonly tabs = TABS;

  public onSelect(id: TailorTab, route: string): void {
    if (id !== this.active()) this.navCtrl.navigateRoot(route, { animated: false });
  }
}
