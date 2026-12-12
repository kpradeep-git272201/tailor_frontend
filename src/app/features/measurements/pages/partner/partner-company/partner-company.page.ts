import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Subject, startWith } from 'rxjs';
import { LOADING, dataOf, loadOnEach } from '../../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../../shared/components/app-icon/app-icon.component';
import { PartnerService } from '../../../services/partner.service';

/**
 * Measurement company › Company Profile — /partner/company. Read-only: the company is
 * registered and verified by the platform (changes go through support).
 */
@Component({
  selector: 'app-partner-company',
  templateUrl: './partner-company.page.html',
  styleUrls: ['./partner-company.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent],
})
export class PartnerCompanyPage {
  private readonly service = inject(PartnerService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(loadOnEach(this.reload$.pipe(startWith(null)), () => this.service.getCompany()), { initialValue: LOADING });
  public readonly company = computed(() => dataOf(this.state()));

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/partner/dashboard');
  }

  public onRetry(): void {
    this.reload$.next();
  }
}
