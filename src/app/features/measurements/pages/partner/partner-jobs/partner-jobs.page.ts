import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Observable, Subject, catchError, merge, of, startWith } from 'rxjs';
import { ApiError, errorMessage } from '../../../../../core/api/api.models';
import { LOADING, dataOf, loadOnEach } from '../../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { PARTNER_JOB_GROUPS, PartnerJobGroup, PartnerService, inPartnerGroup } from '../../../services/partner.service';
import { MeasurementStaffDto, PartnerJobDto } from '../../../models/measurement-workflow.models';
import { NOTE_MAX, openVisit } from '../../../utils/measurement-workflow.utils';
import { PARTNER_REQUEST_STATUS_INFO, declineErrors } from '../../../utils/staff-management.utils';
import { VisitSheetComponent, VisitSheetResult } from '../../../components/visit-sheet/visit-sheet.component';

/**
 * Measurement company › Jobs — /partner/jobs?tab=incoming|assigned|completed|history.
 * Incoming: accept or decline (with a reason) a tailor's request. Assigned: assign (or
 * change) one of the company's active staff, with the visit. The tailor keeps the order.
 */
@Component({
  selector: 'app-partner-jobs',
  templateUrl: './partner-jobs.page.html',
  styleUrls: ['./partner-jobs.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, ConfirmDialogComponent, VisitSheetComponent],
})
export class PartnerJobsPage {
  private readonly service = inject(PartnerService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly reload$ = new Subject<void>();

  public readonly groups = PARTNER_JOB_GROUPS;
  public readonly tab = signal<PartnerJobGroup>(toGroup(inject(ActivatedRoute).snapshot.queryParamMap.get('tab')));
  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.service.changes$).pipe(startWith(null)), () => this.service.listJobs()),
    { initialValue: LOADING }
  );
  public readonly staff = toSignal(this.service.listActiveStaff().pipe(catchError(() => of([] as MeasurementStaffDto[]))), { initialValue: [] });
  public readonly jobs = computed(() => dataOf(this.state()) ?? []);
  public readonly visible = computed(() => this.jobs().filter((j) => inPartnerGroup(j, this.tab())));
  public readonly counts = computed(() => Object.fromEntries(this.groups.map((g) => [g.id, this.jobs().filter((j) => inPartnerGroup(j, g.id)).length])) as Record<PartnerJobGroup, number>);

  public readonly busy = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly accepting = signal<PartnerJobDto | null>(null);
  public readonly declining = signal<PartnerJobDto | null>(null);
  public readonly assigning = signal<PartnerJobDto | null>(null);
  public readonly sheetError = signal<ApiError | null>(null);
  public readonly reason = signal('');
  private readonly triedDecline = signal(false);
  public readonly noteMax = NOTE_MAX;

  public statusInfo(j: PartnerJobDto) {
    return PARTNER_REQUEST_STATUS_INFO[j.request.status];
  }

  public visit(j: PartnerJobDto) {
    return openVisit(j.assignment) ?? j.assignment?.visits.at(-1) ?? null;
  }

  public declineError(): string | null {
    return (this.triedDecline() ? declineErrors(this.reason())[0]?.message : null) ?? this.sheetError()?.fieldErrors['reason'] ?? null;
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/partner/dashboard');
  }

  public onTab(tab: PartnerJobGroup): void {
    this.tab.set(tab);
    this.navCtrl.navigateRoot(['/partner/jobs'], { queryParams: { tab }, replaceUrl: true, animated: false });
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onConfirmAccept(): void {
    const j = this.accepting();
    this.accepting.set(null);
    if (j) this.run(this.service.accept(j.request.id), 'Request accepted. Assign one of your staff now.', false, () => this.tab.set('assigned'));
  }

  public onOpenDecline(j: PartnerJobDto): void {
    this.reason.set('');
    this.triedDecline.set(false);
    this.sheetError.set(null);
    this.declining.set(j);
  }

  public onSendDecline(): void {
    const j = this.declining();
    this.triedDecline.set(true);
    if (!j || declineErrors(this.reason()).length) return;
    this.run(this.service.decline(j.request.id, { reason: this.reason().trim() }), 'Request declined. The tailor has been told.', true);
  }

  public onOpenAssign(j: PartnerJobDto): void {
    this.sheetError.set(null);
    this.assigning.set(j);
  }

  public onAssign(result: VisitSheetResult): void {
    const j = this.assigning();
    if (!j || !result.staffId) return;
    this.run(this.service.assignStaff(j.request.id, { staffId: result.staffId, visitAt: result.scheduledAt, note: result.note }), 'Staff assigned. They see the job in their visits.', true);
  }

  public onManageStaff(): void {
    this.navCtrl.navigateForward('/partner/staff');
  }

  private run(action: Observable<unknown>, success: string, inSheet = false, after?: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    action.subscribe({
      next: () => {
        this.busy.set(false);
        this.declining.set(null);
        this.assigning.set(null);
        this.message.set({ text: success, error: false });
        after?.();
      },
      error: (err) => {
        this.busy.set(false);
        if (inSheet && err instanceof ApiError && err.code === 'VALIDATION_FAILED') this.sheetError.set(err);
        else {
          this.declining.set(null);
          this.assigning.set(null);
          this.message.set({ text: errorMessage(err), error: true });
        }
      },
    });
  }
}

function toGroup(v: string | null): PartnerJobGroup {
  return v === 'assigned' || v === 'completed' || v === 'history' ? v : 'incoming';
}
