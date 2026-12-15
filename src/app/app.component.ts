import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { filter, map } from 'rxjs';
import { TailorTabBarComponent, showsTailorTabBar } from './features/tailor/components/tailor-tab-bar/tailor-tab-bar.component';
import { StaffTabBarComponent, showsStaffTabBar } from './features/measurements/components/staff-tab-bar/staff-tab-bar.component';

type ShellTabBar = 'tailor' | 'staff' | null;

/** The bottom navigation a route gets from the app shell, so it stays on every screen of that role. */
function tabBarFor(url: string): ShellTabBar {
  if (showsTailorTabBar(url)) return 'tailor';
  if (showsStaffTabBar(url)) return 'staff';
  return null;
}

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet, TailorTabBarComponent, StaffTabBarComponent],
})
export class AppComponent {
  private readonly router = inject(Router);

  public readonly tabBar = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => tabBarFor(e.urlAfterRedirects))
    ),
    { initialValue: tabBarFor(this.router.url) }
  );
}
