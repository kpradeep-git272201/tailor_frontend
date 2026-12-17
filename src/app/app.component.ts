import { DOCUMENT } from '@angular/common';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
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
  host: {
    // Ionic's keyboard events (Capacitor / mobile browsers): the bottom navigation hides while typing.
    '(window:ionKeyboardDidShow)': 'onKeyboard(true)',
    '(window:ionKeyboardDidHide)': 'onKeyboard(false)',
  },
})
export class AppComponent {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  public readonly tabBar = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => tabBarFor(e.urlAfterRedirects))
    ),
    { initialValue: tabBarFor(this.router.url) }
  );

  constructor() {
    // The app is light-themed (ivory behind the status bar): dark status bar icons, also in the
    // device's dark mode. Background colour applies on Android versions that are not edge-to-edge.
    if (Capacitor.isNativePlatform()) {
      StatusBar.setStyle({ style: Style.Light }).catch(() => undefined);
      if (Capacitor.getPlatform() === 'android') StatusBar.setBackgroundColor({ color: '#F8F6F0' }).catch(() => undefined);
    }
  }

  public onKeyboard(open: boolean): void {
    this.document.body.classList.toggle('keyboard-open', open);
  }
}
