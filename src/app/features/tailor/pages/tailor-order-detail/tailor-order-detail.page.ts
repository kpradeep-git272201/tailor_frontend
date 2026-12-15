import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Observable, Subject, catchError, merge, of, startWith, switchMap } from 'rxjs';
import { ApiError, errorMessage } from '../../../../core/api/api.models';
import {
  RejectTailorOrderRequest,
  ScheduleTrialRequest,
  TailorProgressStatus,
} from '../../models/tailor-portal.models';
import { TailorAccountService } from '../../services/tailor-account.service';
import { TailorOrderService } from '../../services/tailor-order.service';
import { toLocalDateString } from '../../../../shared/utils/date.utils';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import {
  PROGRESS_LABEL,
  PROGRESS_TRANSITIONS,
  TAILOR_STATUS_INFO,
  TRIAL_STATUSES,
  dueLabel,
  isOverdue,
  itemCount,
} from '../../utils/tailor-order.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { RejectSheetComponent } from '../../components/reject-sheet/reject-sheet.component';
import { TrialSheetComponent } from '../../components/trial-sheet/trial-sheet.component';
import { AlterationSheetComponent, AlterationSheetResult } from '../../components/alteration-sheet/alteration-sheet.component';
import { VisitSheetComponent, VisitSheetResult } from '../../../measurements/components/visit-sheet/visit-sheet.component';
import { WorkflowStepsComponent } from '../../../measurements/components/workflow-steps/workflow-steps.component';
import { MeasurementHistoryComponent } from '../../../measurements/components/measurement-history/measurement-history.component';
import {
  MEASUREMENT_STATUS_INFO,
  METHOD_LABEL,
  STITCHING_STATUS_INFO,
  SUBMISSION_METHOD_INFO,
  collectorText,
  openVisit,
  stitchingEligibility,
  workflowSteps,
} from '../../../measurements/utils/measurement-workflow.utils';
import { PARTNER_REQUEST_STATUS_INFO } from '../../../measurements/utils/staff-management.utils';
import {
  ItemMeasurementView,
  MeasurementStatus,
  OrderMeasurementRecordDto,
  PartnerRequestDto,
} from '../../../measurements/models/measurement-workflow.models';

const PROGRESS_CONFIRM: Record<TailorProgressStatus, string> = {
  in_progress: 'You approved the measurements of every item. The customer will see that stitching has started.',
  stitching_completed: 'The customer will see that stitching is completed. Schedule a trial next, or mark the order ready for delivery.',
  trial_completed: 'The fitting is right. The customer will see Trial Completed; mark the order ready for delivery next.',
  alteration_required: '',
  ready: 'The customer will see that the order is ready for delivery.',
  out_for_delivery: 'The customer will see that the order is on its way.',
  delivered: 'The order is completed and your earning is added to the pending payout.',
};

/**
 * Tailor order details — /tailor/orders/:id.
 * Customer, delivery address, items, trial, progress and the next action. Three
 * independent statuses: the order (accept/decline), the measurements (Measurement
 * Management: assign staff, schedule the visit, versions; each article's submitted
 * measurements are reviewed and approved by the tailor on its review page) and stitching
 * (Start stitching only once the tailor has approved every item's measurements).
 */
@Component({
  selector: 'app-tailor-order-detail',
  templateUrl: './tailor-order-detail.page.html',
  styleUrls: ['./tailor-order-detail.page.scss'],
  standalone: true,
  imports: [
    IonContent,
    DatePipe,
    AppIconComponent,
    MoneyPipe,
    ConfirmDialogComponent,
    RejectSheetComponent,
    TrialSheetComponent,
    AlterationSheetComponent,
    VisitSheetComponent,
    WorkflowStepsComponent,
    MeasurementHistoryComponent,
  ],
})
export class TailorOrderDetailPage {
  private readonly orders = inject(TailorOrderService);
  private readonly account = inject(TailorAccountService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly id = this.route.paramMap.get('id') ?? '';
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.orders.changes$).pipe(startWith(null)), () => this.orders.getOrderDetail(this.id)),
    { initialValue: LOADING }
  );
  public readonly detail = computed(() => dataOf(this.state()));
  public readonly order = computed(() => this.detail()?.order ?? null);
  public readonly lookups = toSignal(this.account.getLookups().pipe(catchError(() => of(null))), { initialValue: null });
  public readonly availability = toSignal(this.account.getAvailability().pipe(catchError(() => of(null))), { initialValue: null });
  /** Reloaded with the order, so each staff member's availability (open jobs, visits) is current in the assign sheet. */
  public readonly staff = toSignal(
    merge(this.reload$, this.orders.changes$).pipe(
      startWith(null),
      switchMap(() => this.orders.listStaff().pipe(catchError(() => of([]))))
    ),
    { initialValue: [] }
  );
  public readonly partners = toSignal(this.orders.listPartners().pipe(catchError(() => of([]))), { initialValue: [] });
  /** Staff Management › Assign job opens this page with ?assign=<staffId>. */
  public readonly preselectStaffId = signal<string | null>(this.route.queryParamMap.get('assign'));
  public readonly methodLabel = METHOD_LABEL;
  public readonly pendingRemeasurement = signal<string | null>(null);

  public readonly workflow = computed(() => this.detail()?.workflow ?? null);
  public readonly pendingIsReschedule = computed(() => this.workflow()?.remeasurements.find((r) => r.id === this.pendingRemeasurement())?.kind === 'reschedule');
  public readonly templates = computed(() => this.detail()?.templates ?? []);
  public readonly steps = computed(() => (this.workflow() ? workflowSteps(this.workflow()!) : []));
  public readonly measurement = computed(() => (this.workflow() ? MEASUREMENT_STATUS_INFO[this.workflow()!.measurementStatus] : null));
  public readonly stitching = computed(() => (this.workflow() ? STITCHING_STATUS_INFO[this.workflow()!.stitchingStatus] : null));
  public readonly visit = computed(() => openVisit(this.workflow()?.assignment ?? null));
  public readonly lastVisit = computed(() => this.workflow()?.assignment?.visits.at(-1) ?? null);
  /** Measurement Management is shown once the order is accepted (and kept for the record afterwards). */
  public readonly showMeasurements = computed(() => !!this.order() && !['requested', 'rejected', 'expired'].includes(this.order()!.status));
  /** Staff and visits can be arranged while the order is accepted and some item is not approved. */
  public readonly canArrange = computed(() => this.order()?.status === 'accepted' && !this.workflow()?.canStartStitching);
  public readonly approvedCount = computed(() => this.workflow()?.items.filter((i) => i.latest?.status === 'approved').length ?? 0);
  public readonly waitingForStitching = computed(() => this.order()?.status === 'accepted' && !this.workflow()?.canStartStitching);
  /** Why stitching cannot start yet (the central eligibility rule). */
  public readonly eligibility = computed(() => (this.workflow() ? stitchingEligibility(this.workflow()!.orderStatus, this.workflow()!.items) : null));
  public readonly remeasurementPending = computed(() => !!this.workflow()?.remeasurements.some((r) => r.status === 'requested'));

  public readonly today = toLocalDateString(new Date());
  public readonly status = computed(() => (this.order() ? TAILOR_STATUS_INFO[this.order()!.status] : null));
  /** Next steps; Start stitching only once every item's measurements are approved. */
  public readonly progress = computed(() =>
    this.order() ? (PROGRESS_TRANSITIONS[this.order()!.status] ?? []).filter((p) => p !== 'in_progress' || !!this.workflow()?.canStartStitching) : []
  );
  public readonly canTrial = computed(() => !!this.order() && TRIAL_STATUSES.includes(this.order()!.status));
  public readonly showContact = computed(() => !!this.order() && !['requested', 'rejected', 'expired', 'cancelled'].includes(this.order()!.status));
  public readonly due = computed(() => (this.order() ? dueLabel(this.order()!.dueDate, this.today) : ''));
  public readonly overdue = computed(() => !!this.order() && isOverdue(this.order()!, this.today));
  public readonly rejectReason = computed(() => {
    const r = this.order()?.rejection;
    return r ? (this.lookups()?.rejectReasons.find((x) => x.code === r.reasonCode)?.label ?? r.reasonCode) : null;
  });
  public readonly timeline = computed(() =>
    [...(this.order()?.statusHistory ?? [])].reverse().map((e) => ({ ...e, label: TAILOR_STATUS_INFO[e.status].label }))
  );
  public readonly progressLabel = PROGRESS_LABEL;

  public readonly busy = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly sheet = signal<'reject' | 'trial' | 'alteration' | 'assign' | 'visit' | 'partner' | null>(this.route.queryParamMap.get('assign') ? 'assign' : null);
  public readonly sheetError = signal<ApiError | null>(null);
  public readonly pendingProgress = signal<TailorProgressStatus | null>(null);

  public count(): number {
    return this.order() ? itemCount(this.order()!) : 0;
  }

  public confirmMessage(status: TailorProgressStatus): string {
    return PROGRESS_CONFIRM[status];
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/tailor/orders');
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onAccept(): void {
    this.run(this.orders.accept(this.id), 'Order accepted. Assign measurement staff next — stitching starts after you approve the measurements.');
  }

  public onOpenSheet(sheet: 'reject' | 'trial' | 'alteration' | 'assign' | 'visit' | 'partner'): void {
    this.sheetError.set(null);
    this.sheet.set(sheet);
  }

  public onDecline(request: RejectTailorOrderRequest): void {
    this.run(this.orders.reject(this.id, request), 'Order declined.', true);
  }

  public onScheduleTrial(request: ScheduleTrialRequest): void {
    this.run(this.orders.scheduleTrial(this.id, request), 'Trial scheduled. The customer can see it in their order.', true);
  }

  public onAssign(result: VisitSheetResult): void {
    if (!result.staffId && !result.self) return;
    this.preselectStaffId.set(null);
    this.run(
      this.orders.assignStaff(this.id, { staffId: result.self ? null : result.staffId, visitAt: result.scheduledAt, note: result.note }),
      result.self ? 'You will take the measurements. Use “Take measurements” on each article.' : 'Measurement job assigned.',
      true
    );
  }

  public onRequestPartner(result: VisitSheetResult): void {
    if (!result.partnerCompanyId) return;
    this.run(
      this.orders.requestPartner(this.id, { partnerCompanyId: result.partnerCompanyId, note: result.note, preferredVisitAt: result.scheduledAt }),
      'Request sent. The company accepts it and assigns one of its staff.',
      true
    );
  }

  public onCancelPartner(): void {
    this.run(this.orders.cancelPartnerRequest(this.id), 'Request cancelled.');
  }

  public onAcceptRemeasurement(): void {
    const id = this.pendingRemeasurement();
    this.pendingRemeasurement.set(null);
    if (id) this.run(this.orders.acceptRemeasurement(this.id, id), 'Re-measurement accepted. Arrange the new measurements.');
  }

  /** The tailor measures this item (self measurement) while it still needs measurements. */
  public canMeasureSelf(item: ItemMeasurementView): boolean {
    const w = this.workflow();
    if (!w || w.assignment?.method !== 'tailor_self' || !this.canArrange() || this.remeasurementPending()) return false;
    return item.status !== 'approved' && item.status !== 'approval_pending';
  }

  /** Opens the article's submitted measurements (approve or request a correction there). */
  public onReview(itemId: string): void {
    this.navCtrl.navigateForward(['/tailor/orders', this.id, 'items', itemId, 'review']);
  }

  public submissionLabel(record: OrderMeasurementRecordDto): string {
    return SUBMISSION_METHOD_INFO[record.submissionMethod].label.toLowerCase();
  }

  public onMeasure(itemId: string): void {
    this.navCtrl.navigateForward(['/tailor/orders', this.id, 'items', itemId, 'measure']);
  }

  public partnerInfo(status: PartnerRequestDto['status']) {
    return PARTNER_REQUEST_STATUS_INFO[status];
  }

  public collector(record: OrderMeasurementRecordDto): string {
    return collectorText(record);
  }

  public onScheduleVisit(result: VisitSheetResult): void {
    if (!result.scheduledAt) return;
    this.run(this.orders.scheduleVisit(this.id, { scheduledAt: result.scheduledAt, note: result.note }), 'Measurement visit scheduled. The customer can see it.', true);
  }

  public statusInfo(status: MeasurementStatus) {
    return MEASUREMENT_STATUS_INFO[status];
  }

  public onAskProgress(status: TailorProgressStatus): void {
    // An alteration needs its details and ready-by date (a sheet, not a confirm dialog).
    if (status === 'alteration_required') this.onOpenSheet('alteration');
    else this.pendingProgress.set(status);
  }

  public onRecordAlteration(result: AlterationSheetResult): void {
    this.run(this.orders.reportProgress(this.id, 'alteration_required', null, result), 'Alteration recorded. Schedule another trial or mark the order ready once it is done.', true);
  }

  public onConfirmProgress(): void {
    const status = this.pendingProgress();
    this.pendingProgress.set(null);
    if (status) this.run(this.orders.reportProgress(this.id, status), `${TAILOR_STATUS_INFO[status].label}. The customer has been updated.`);
  }

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) img.src = fallback;
  }

  private run(action: Observable<unknown>, success: string, inSheet = false): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    action.subscribe({
      next: () => {
        this.busy.set(false);
        this.sheet.set(null);
        this.message.set({ text: success, error: false });
      },
      error: (err) => {
        this.busy.set(false);
        if (inSheet && err instanceof ApiError && err.code === 'VALIDATION_FAILED') this.sheetError.set(err);
        else {
          this.sheet.set(null);
          this.message.set({ text: errorMessage(err), error: true });
        }
      },
    });
  }
}
