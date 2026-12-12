import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Subject, merge, startWith } from 'rxjs';
import { LOADING, dataOf, loadOnEach } from '../../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../../shared/components/app-icon/app-icon.component';
import { StaffManagementService } from '../../../services/staff-management.service';
import { StaffMemberSummaryDto } from '../../../models/measurement-workflow.models';
import { staffBaseUrl, staffHomeUrl, staffScope } from '../staff-scope';

type StaffFilter = 'active' | 'inactive' | 'all';

/**
 * Staff Management › Staff list — /tailor/staff and /partner/staff. Every measurement staff
 * member of the employer with their status and job counts; Add staff.
 */
@Component({
  selector: 'app-staff-list',
  templateUrl: './staff-list.page.html',
  styleUrls: ['./staff-list.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent],
})
export class StaffListPage {
  private readonly service = inject(StaffManagementService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  public readonly scope = staffScope(inject(ActivatedRoute).snapshot);
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.service.changes$).pipe(startWith(null)), () => this.service.list(this.scope)),
    { initialValue: LOADING }
  );
  public readonly staff = computed(() => dataOf(this.state()) ?? []);
  public readonly filter = signal<StaffFilter>('active');
  public readonly filters: { id: StaffFilter; label: string }[] = [
    { id: 'active', label: 'Active' },
    { id: 'inactive', label: 'Inactive' },
    { id: 'all', label: 'All' },
  ];
  public readonly counts = computed(() => ({
    active: this.staff().filter((s) => s.isActive).length,
    inactive: this.staff().filter((s) => !s.isActive).length,
    all: this.staff().length,
  }));
  public readonly visible = computed(() =>
    this.staff().filter((s) => (this.filter() === 'all' ? true : this.filter() === 'active' ? s.isActive : !s.isActive))
  );

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack(staffHomeUrl(this.scope));
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onAdd(): void {
    this.navCtrl.navigateForward(`${staffBaseUrl(this.scope)}/new`);
  }

  public onOpen(s: StaffMemberSummaryDto): void {
    this.navCtrl.navigateForward([staffBaseUrl(this.scope), s.id]);
  }
}
