import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { merge, startWith, switchMap } from 'rxjs';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { MeasurementUpdatesComponent } from '../../components/measurement-updates/measurement-updates.component';
import { MeasurementNotificationService } from '../../services/measurement-notification.service';

/** Measurement staff › Notifications — /staff/notifications: job assigned, visit scheduled, approval, reschedule… */
@Component({
  selector: 'app-staff-notifications',
  standalone: true,
  imports: [IonContent, AppIconComponent, MeasurementUpdatesComponent],
  template: `
    <ion-content [fullscreen]="true" class="page-ion-content">
      <div class="page-viewport">
        <header class="page-topbar">
          <button type="button" class="back-btn" (click)="onBack()" aria-label="Go back"><app-icon name="back" [size]="22" /></button>
          <h1 class="topbar-title">Notifications</h1>
        </header>
        <app-measurement-updates title="Job updates" [limit]="50" />
        @if (!count()) {
          <section class="state-block">
            <span class="state-icon"><app-icon name="bell" [size]="26" /></span>
            <h2>No notifications</h2>
            <p>New jobs, visit changes, approvals and correction requests from the tailor show here.</p>
          </section>
        }
      </div>
    </ion-content>
  `,
  styleUrls: ['../staff-profile/staff-profile.page.scss'],
})
export class StaffNotificationsPage {
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly service = inject(MeasurementNotificationService);

  private readonly list = toSignal(
    merge(this.service.changes$).pipe(
      startWith(null),
      switchMap(() => this.service.listOrEmpty())
    ),
    { initialValue: [] }
  );

  public count(): number {
    return this.list().length;
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/staff/dashboard');
  }
}
