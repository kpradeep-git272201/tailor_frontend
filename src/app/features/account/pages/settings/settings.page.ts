import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { BehaviorSubject, combineLatest, map, startWith, switchMap } from 'rxjs';
import { LanguageOption, NotificationCategory } from '../../../../core/models/account.models';
import { PreferencesService } from '../../../../core/services/preferences.service';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

/**
 * Settings — /account/settings
 *
 * Language (options from settings/app-preferences.json; only languages the app
 * is translated into can be chosen) and which in-app updates to show.
 * Changes are saved immediately (PreferencesService).
 */
@Component({
  selector: 'app-settings',
  templateUrl: './settings.page.html',
  styleUrls: ['./settings.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent],
})
export class SettingsPage {
  private readonly preferences = inject(PreferencesService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  /** undefined while loading; settings null on error. */
  public readonly data = toSignal(
    this.reload$.pipe(
      switchMap(() =>
        combineLatest([this.preferences.getSettings(), this.preferences.getPreferences()]).pipe(
          map(([settings, prefs]) => ({ settings, prefs })),
          startWith(undefined)
        )
      )
    ),
    { initialValue: undefined }
  );
  public readonly saved = signal<string | null>(null);
  public readonly loadFailed = computed(() => this.data() !== undefined && !this.data()!.settings);

  public onSelectLanguage(lang: LanguageOption): void {
    if (!lang.isAvailable || this.data()?.prefs.language === lang.code) return;
    this.preferences.update({ language: lang.code });
    this.saved.set(`Language set to ${lang.label}.`);
  }

  public onToggle(id: NotificationCategory, label: string): void {
    const on = !this.data()?.prefs.notifications[id];
    this.preferences.update({ notifications: { [id]: on } });
    this.saved.set(`${label} turned ${on ? 'on' : 'off'}.`);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account');
  }
}
