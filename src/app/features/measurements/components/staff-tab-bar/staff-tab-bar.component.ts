import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { NavController } from '@ionic/angular';
import { catchError, filter, map, merge, of, startWith, switchMap } from 'rxjs';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { staffDashboard } from '../../utils/staff-dashboard.utils';

export type StaffTab = 'dashboard' | 'jobs' | 'completed' | 'profile';

const TABS: { id: StaffTab; label: string; icon: AppIconName; route: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid', route: '/staff/dashboard' },
  { id: 'jobs', label: 'My Jobs', icon: 'clipboard', route: '/staff/visits' },
  { id: 'completed', label: 'Completed', icon: 'check', route: '/staff/completed' },
  { id: 'profile', label: 'Profile', icon: 'user', route: '/staff/profile' },
];

const pathOf = (url: string): string => url.split(/[?#]/)[0];

/** The tab a staff route belongs to: sub-pages light up their parent tab. */
export function staffTabForUrl(url: string): StaffTab {
  const path = pathOf(url);
  if (path.startsWith('/staff/completed')) return 'completed';
  if (path.startsWith('/staff/profile')) return 'profile';
  if (path === '/staff/visits') return /[?&]tab=submitted\b/.test(url) ? 'completed' : 'jobs';
  if (path.startsWith('/staff/visits')) return 'jobs';
  return 'dashboard';
}

/** Staff routes that show the bottom navigation: every measurement staff screen. */
export function showsStaffTabBar(url: string): boolean {
  return pathOf(url).startsWith('/staff/');
}

/**
 * Bottom navigation of the measurement staff app (same look as the tailor portal's).
 * Rendered once by the app shell on every staff screen so the tabs are always reachable;
 * the active tab follows the URL and the My Jobs badge counts active jobs.
 */
@Component({
  selector: 'app-staff-tab-bar',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="app-bottom-nav" aria-label="Staff navigation">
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
            @if (t.id === 'jobs' && pending() > 0) {
              <span class="nav-tab-badge" [attr.aria-label]="pending() + ' jobs to do'">{{ pending() > 9 ? '9+' : pending() }}</span>
            }
          </button>
        }
      </div>
    </nav>
  `,
  // Look and layout: the shared bottom navigation (src/app/shared/styles/_bottom-nav.scss).
})
export class StaffTabBarComponent {
  private readonly navCtrl = inject(NavController);
  private readonly router = inject(Router);
  private readonly service = inject(MeasurementWorkflowService);
  public readonly tabs = TABS;

  private readonly navigated$ = this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd));
  private readonly url = toSignal(this.navigated$.pipe(map((e) => e.urlAfterRedirects)), { initialValue: this.router.url });

  public readonly active = computed(() => staffTabForUrl(this.url()));

  /** Active jobs still to measure (badge on My Jobs): the dashboard's today + upcoming + unscheduled. */
  public readonly pending = toSignal(
    merge(this.navigated$, this.service.changes$).pipe(
      startWith(null),
      switchMap(() =>
        this.service.listAssignments().pipe(
          map((jobs) => {
            const v = staffDashboard(jobs, new Date());
            return v.today.length + v.upcoming.length + v.unscheduled.length;
          }),
          catchError(() => of(0))
        )
      )
    ),
    { initialValue: 0 }
  );

  /** Tapping a tab goes to its main screen, also from one of its sub-pages. */
  public onSelect(id: StaffTab, route: string): void {
    if (id !== this.active() || pathOf(this.router.url) !== route) this.navCtrl.navigateRoot(route, { animated: false });
  }
}
