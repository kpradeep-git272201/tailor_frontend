import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { ApiError, errorMessage } from '../../../../../core/api/api.models';
import { AppIconComponent } from '../../../../../shared/components/app-icon/app-icon.component';
import { StaffManagementService } from '../../../services/staff-management.service';
import { StaffInput } from '../../../models/measurement-workflow.models';
import { STAFF_NAME_MAX, localMobile, staffInputErrors } from '../../../utils/staff-management.utils';
import { staffBaseUrl, staffScope } from '../staff-scope';

/**
 * Staff Management › Add staff (/…/staff/new) and Edit staff (/…/staff/:id/edit).
 * Name, mobile number, optional email and status. The role (MEASUREMENT_STAFF) and the
 * employer are set by the server, never entered here; the mobile number is fixed once invited.
 */
@Component({
  selector: 'app-staff-form',
  templateUrl: './staff-form.page.html',
  styleUrls: ['./staff-form.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent],
})
export class StaffFormPage {
  private readonly service = inject(StaffManagementService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly route = inject(ActivatedRoute).snapshot;
  public readonly scope = staffScope(this.route);
  public readonly id = this.route.paramMap.get('id');
  public readonly editing = !!this.id;
  public readonly nameMax = STAFF_NAME_MAX;

  public readonly loading = signal(this.editing);
  public readonly loadError = signal<string | null>(null);
  public readonly name = signal('');
  public readonly mobile = signal('');
  public readonly email = signal('');
  public readonly active = signal(true);
  public readonly busy = signal(false);
  public readonly message = signal<string | null>(null);
  private readonly tried = signal(false);
  private readonly serverErrors = signal<Record<string, string>>({});

  private readonly input = computed<StaffInput>(() => ({ name: this.name(), mobileNumber: this.mobile(), email: this.email() || null, isActive: this.active() }));
  /** The duplicate-number check runs on the server (it sees every employer's staff). */
  private readonly localErrors = computed(() => staffInputErrors(this.input(), [], this.id));

  constructor() {
    if (this.id) this.load(this.id);
  }

  public error(field: string): string | null {
    return (this.tried() ? this.localErrors().find((e) => e.field === field)?.message : null) ?? this.serverErrors()[field] ?? null;
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack(this.id ? [staffBaseUrl(this.scope), this.id] : [staffBaseUrl(this.scope)]);
  }

  public onMobile(raw: string): void {
    this.mobile.set(raw.replace(/\D/g, '').slice(0, 10));
  }

  public onSubmit(): void {
    this.tried.set(true);
    this.serverErrors.set({});
    if (this.localErrors().length || this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    const request = this.id ? this.service.update(this.scope, this.id, this.input()) : this.service.create(this.scope, this.input());
    request.subscribe({
      next: (staff) => {
        this.busy.set(false);
        this.navCtrl.navigateBack([staffBaseUrl(this.scope), staff.id], { replaceUrl: true });
      },
      error: (err) => {
        this.busy.set(false);
        if (err instanceof ApiError && err.code === 'VALIDATION_FAILED') this.serverErrors.set(err.fieldErrors);
        this.message.set(errorMessage(err));
      },
    });
  }

  private load(id: string): void {
    this.service.get(this.scope, id).subscribe({
      next: ({ staff }) => {
        this.name.set(staff.name);
        this.mobile.set(localMobile(staff.phoneNumber));
        this.email.set(staff.email ?? '');
        this.active.set(staff.isActive);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(errorMessage(err));
      },
    });
  }
}
