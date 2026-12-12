import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Observable, Subject, catchError, combineLatest, merge, of, startWith } from 'rxjs';
import { ApiError, errorMessage } from '../../../../core/api/api.models';
import { MeasurementProfile } from '../../../customer/models/account.models';
import { MeasurementService } from '../../../customer/services/measurement.service';
import { MEASUREMENT_UNIT_LABEL } from '../../../customer/utils/account.utils';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { MeasurementRecordComponent } from '../../components/measurement-record/measurement-record.component';
import { MeasurementHistoryComponent } from '../../components/measurement-history/measurement-history.component';
import { MeasurementGuideComponent } from '../../components/measurement-guide/measurement-guide.component';
import { MeasurementGuideService } from '../../services/measurement-guide.service';
import { RescheduleReasonCode } from '../../models/measurement-workflow.models';
import {
  METHOD_ORDER_STATUSES,
  NOTE_MAX,
  collectorText,
  compatibleProfiles,
  correctionErrors,
  currentTemplate,
  customerMeasurementStatus,
  openVisit,
  preferredVisitErrors,
  RESCHEDULE_REASONS,
  rescheduleErrors,
  templateForRecord,
} from '../../utils/measurement-workflow.utils';

/**
 * Customer › one article's measurements — /orders/:id/measurements/:tailorOrderId/:itemId.
 *
 * - Before measurements exist: choose Option 1 "Use saved measurements" (only sets that fit
 *   the article's current form; the saved set is copied, never changed) or Option 2
 *   "Schedule a new visit".
 * - Submitted (read-only): who collected them, when, unit, version and the values (changes
 *   from the previous version highlighted); Approve Measurements, or Request Re-measurement
 *   with a reason. The customer never edits measurement values.
 * - Approved: approval date, version and the full history.
 * - Visit did not happen: Request reschedule (reason + preferred time); the tailor accepts
 *   and arranges a new visit. Re-measurement can carry a preferred time too.
 * - The article's measurement guide (the same figures and instructions the staff use) shows
 *   where each value was measured.
 */
@Component({
  selector: 'app-item-measurements',
  templateUrl: './item-measurements.page.html',
  styleUrls: ['./item-measurements.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, ConfirmDialogComponent, MeasurementRecordComponent, MeasurementHistoryComponent, MeasurementGuideComponent],
})
export class ItemMeasurementsPage {
  private readonly service = inject(MeasurementWorkflowService);
  private readonly saved = inject(MeasurementService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  public readonly orderId = this.params.get('id') ?? '';
  private readonly tailorOrderId = this.params.get('tailorOrderId') ?? '';
  private readonly itemId = this.params.get('itemId') ?? '';
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.service.changes$).pipe(startWith(null)), () =>
      combineLatest([this.service.getOrderWorkflow(this.tailorOrderId), this.service.templates()])
    ),
    { initialValue: LOADING }
  );
  private readonly profiles = toSignal(this.saved.getMeasurements().pipe(catchError(() => of([] as MeasurementProfile[]))), { initialValue: [] });

  public readonly workflow = computed(() => dataOf(this.state())?.[0] ?? null);
  public readonly templates = computed(() => dataOf(this.state())?.[1] ?? []);
  public readonly item = computed(() => this.workflow()?.items.find((i) => i.orderItemId === this.itemId) ?? null);
  public readonly latest = computed(() => this.item()?.latest ?? null);
  public readonly previous = computed(() => {
    const v = this.item()?.versions ?? [];
    return v.length > 1 ? v[v.length - 2] : null;
  });
  public readonly latestTemplate = computed(() => (this.latest() ? templateForRecord(this.templates(), this.latest()!) : null));
  public readonly currentTemplate = computed(() => (this.item() ? currentTemplate(this.templates(), this.item()!.articleId) : null));
  /** The customer-facing stage (Measurement Pending / Staff Assigned / Submitted / Approved …). */
  public readonly statusInfo = computed(() => (this.item() ? customerMeasurementStatus(this.item()!.status, this.workflow()?.assignment?.method ?? null) : null));
  /** The measurement guide shared with the staff screen (optional). */
  public readonly guide = toSignal(inject(MeasurementGuideService).getGuide().pipe(catchError(() => of(null))), { initialValue: null });
  /** The guide follows the form of the version shown (or the current form before anything is taken). */
  public readonly guideTemplate = computed(() => this.latestTemplate() ?? this.currentTemplate());
  /** The customer's open reschedule request of this order's visit. */
  public readonly reschedule = computed(() => this.workflow()?.remeasurements.find((r) => r.kind === 'reschedule') ?? null);
  /** The visit can be rescheduled while this article still waits for measurements. */
  public readonly canReschedule = computed(() => {
    const w = this.workflow();
    const i = this.item();
    if (!w || !i || w.orderStatus !== 'accepted' || !w.assignment || w.assignment.status === 'cancelled' || this.reschedule()) return false;
    if (this.visit()?.status === 'in_progress') return false;
    return !i.latest || i.latest.status === 'correction_requested';
  });
  public readonly rescheduleReasons = RESCHEDULE_REASONS;
  public readonly visit = computed(() => openVisit(this.workflow()?.assignment ?? null));
  public readonly unitLabel = MEASUREMENT_UNIT_LABEL;
  public readonly noteMax = NOTE_MAX;

  /** The customer can still pick a method: nothing taken yet and stitching not started. */
  public readonly canChoose = computed(() => {
    const w = this.workflow();
    const i = this.item();
    return !!w && !!i && METHOD_ORDER_STATUSES.includes(w.orderStatus) && !i.draft && (!i.latest || i.latest.status === 'correction_requested') && i.status !== 'in_progress';
  });
  public readonly canReview = computed(() => this.workflow()?.orderStatus === 'accepted' && this.latest()?.status === 'approval_pending');
  public readonly compatible = computed(() => compatibleProfiles(this.profiles(), this.currentTemplate()));
  public readonly otherProfiles = computed(() =>
    this.profiles().filter((p) => p.articleId === this.item()?.articleId && !this.compatible().some((c) => c.id === p.id))
  );

  public readonly selectedProfile = signal<string | null>(null);
  public readonly busy = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly dialog = signal<'approve' | 'use-saved' | 'visit' | null>(null);
  public readonly correcting = signal(false);
  public readonly reason = signal('');
  /** Preferred time of the new visit (datetime-local value, optional). */
  public readonly preferredAt = signal('');
  public readonly rescheduling = signal(false);
  public readonly rescheduleCode = signal<RescheduleReasonCode | null>(null);
  private readonly triedReschedule = signal(false);
  private readonly triedCorrection = signal(false);
  public readonly correctionServerErrors = signal<Record<string, string>>({});

  private readonly preferredIso = computed(() => {
    const t = this.preferredAt() ? new Date(this.preferredAt()) : null;
    return t && !Number.isNaN(t.getTime()) ? t.toISOString() : null;
  });
  private readonly correctionRequest = computed(() => ({ reason: this.reason().trim(), requestedValues: null, preferredVisitAt: this.preferredIso() }));
  private readonly correctionErrorList = computed(() =>
    this.latest() ? [...correctionErrors(this.correctionRequest(), this.latestTemplate(), this.latest()!.unit), ...preferredVisitErrors(this.preferredIso(), new Date())] : []
  );
  private readonly rescheduleRequest = computed(() => ({ reasonCode: this.rescheduleCode() as RescheduleReasonCode, reason: this.reason().trim(), preferredVisitAt: this.preferredIso() }));
  private readonly rescheduleErrorList = computed(() => rescheduleErrors(this.rescheduleRequest(), new Date()));

  public selectedName(): string {
    return this.compatible().find((p) => p.id === this.selectedProfile())?.name ?? '';
  }

  public correctionError(field: string): string | null {
    return (this.triedCorrection() ? this.correctionErrorList().find((e) => e.field === field)?.message : null) ?? this.correctionServerErrors()[field] ?? null;
  }

  public rescheduleError(field: string): string | null {
    return (this.triedReschedule() ? this.rescheduleErrorList().find((e) => e.field === field)?.message : null) ?? this.correctionServerErrors()[field] ?? null;
  }

  public onStartReschedule(): void {
    this.rescheduling.set(true);
    this.triedReschedule.set(false);
    this.rescheduleCode.set(null);
    this.reason.set('');
    this.preferredAt.set('');
    this.correctionServerErrors.set({});
  }

  public onSendReschedule(): void {
    this.triedReschedule.set(true);
    if (this.rescheduleErrorList().length || this.busy()) return;
    this.run(this.service.requestReschedule(this.tailorOrderId, this.rescheduleRequest()), 'Reschedule requested. Your tailor will arrange a new visit and share the time.', true);
  }

  public collector(record: Parameters<typeof collectorText>[0]): string {
    return collectorText(record);
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack(['/orders', this.orderId]);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onConfirmApprove(): void {
    const r = this.latest();
    this.dialog.set(null);
    if (r) this.run(this.service.approve(r.id), `Approved. Version ${r.version} is final for this ${this.item()?.articleName.toLowerCase()}.`);
  }

  public onStartCorrection(): void {
    this.correcting.set(true);
    this.preferredAt.set('');
    this.triedCorrection.set(false);
    this.correctionServerErrors.set({});
  }

  public onSendCorrection(): void {
    const r = this.latest();
    this.triedCorrection.set(true);
    if (!r || this.correctionErrorList().length || this.busy()) return;
    this.run(this.service.requestCorrection(r.id, this.correctionRequest()), 'Re-measurement requested. Your tailor will review it and arrange new measurements.', true);
  }

  public onConfirmUseSaved(): void {
    const id = this.selectedProfile();
    this.dialog.set(null);
    if (id) this.run(this.service.chooseMethod(this.tailorOrderId, this.itemId, { method: 'saved', savedProfileId: id }), `Your saved measurements “${this.selectedName()}” will be used.`);
  }

  public onConfirmVisit(): void {
    this.dialog.set(null);
    this.run(this.service.chooseMethod(this.tailorOrderId, this.itemId, { method: 'visit', savedProfileId: null }), 'Your tailor will send someone to take your measurements.');
  }

  public onManageSaved(): void {
    this.navCtrl.navigateForward('/account/measurements');
  }

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) img.src = fallback;
  }

  private run(action: Observable<unknown>, success: string, correction = false): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    action.subscribe({
      next: () => {
        this.busy.set(false);
        this.correcting.set(false);
        this.rescheduling.set(false);
        this.reason.set('');
        this.preferredAt.set('');
        this.message.set({ text: success, error: false });
      },
      error: (err) => {
        this.busy.set(false);
        if (correction && err instanceof ApiError && err.code === 'VALIDATION_FAILED') this.correctionServerErrors.set(err.fieldErrors);
        else this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }
}
