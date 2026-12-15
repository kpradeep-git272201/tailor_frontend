import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Observable, Subject, catchError, merge, of, startWith } from 'rxjs';
import { ApiError, errorMessage } from '../../../../core/api/api.models';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { TailorOrderService } from '../../services/tailor-order.service';
import { MeasurementRecordComponent } from '../../../measurements/components/measurement-record/measurement-record.component';
import { MeasurementHistoryComponent } from '../../../measurements/components/measurement-history/measurement-history.component';
import { MeasurementGuideComponent } from '../../../measurements/components/measurement-guide/measurement-guide.component';
import { MeasurementPhotosComponent } from '../../../measurements/components/measurement-photos/measurement-photos.component';
import { MeasurementGuideService } from '../../../measurements/services/measurement-guide.service';
import {
  MEASUREMENT_STATUS_INFO,
  NOTE_MAX,
  SUBMISSION_METHOD_INFO,
  collectorText,
  correctionErrors,
  currentTemplate,
  templateForRecord,
} from '../../../measurements/utils/measurement-workflow.utils';

/**
 * Tailor › review an article's submitted measurements — /tailor/orders/:id/items/:itemId/review.
 *
 * Only the tailor has approval authority. The page shows what was submitted — who collected
 * it, how (typed values, photos of the written sheet, or both), the values with the changes
 * from the previous version, the sheet photos and the article's visual guide — and, while the
 * latest version waits ("Measurement Approval Pending"):
 * - Approve measurements → Measurement Approved (the customer is informed; stitching can start
 *   once every article is approved);
 * - Request correction → back to the same measurer through their job; a new version follows.
 * Earlier versions stay in the history; nothing is overwritten.
 */
@Component({
  selector: 'app-tailor-measurement-review',
  templateUrl: './tailor-measurement-review.page.html',
  styleUrls: ['./tailor-measurement-review.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, ConfirmDialogComponent, MeasurementRecordComponent, MeasurementHistoryComponent, MeasurementGuideComponent, MeasurementPhotosComponent],
})
export class TailorMeasurementReviewPage {
  private readonly orders = inject(TailorOrderService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  private readonly id = this.params.get('id') ?? '';
  private readonly itemId = this.params.get('itemId') ?? '';
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.orders.changes$).pipe(startWith(null)), () => this.orders.getOrderDetail(this.id)),
    { initialValue: LOADING }
  );
  public readonly guide = toSignal(inject(MeasurementGuideService).getGuide().pipe(catchError(() => of(null))), { initialValue: null });

  public readonly detail = computed(() => dataOf(this.state()));
  public readonly workflow = computed(() => this.detail()?.workflow ?? null);
  public readonly templates = computed(() => this.detail()?.templates ?? []);
  public readonly item = computed(() => this.workflow()?.items.find((i) => i.orderItemId === this.itemId) ?? null);
  public readonly latest = computed(() => this.item()?.latest ?? null);
  public readonly previous = computed(() => {
    const v = this.item()?.versions ?? [];
    return v.length > 1 ? v[v.length - 2] : null;
  });
  public readonly template = computed(() => {
    const l = this.latest();
    const i = this.item();
    return l ? templateForRecord(this.templates(), l) : i ? currentTemplate(this.templates(), i.articleId) : null;
  });
  public readonly statusInfo = computed(() => (this.item() ? MEASUREMENT_STATUS_INFO[this.item()!.status] : null));
  /** The latest version waits for the tailor's decision while the order is before stitching. */
  public readonly canDecide = computed(() => this.workflow()?.orderStatus === 'accepted' && this.latest()?.status === 'approval_pending');
  /** Articles of the order still waiting for approval (stitching needs all of them). */
  public readonly remaining = computed(() => (this.workflow()?.items ?? []).filter((i) => i.latest?.status !== 'approved').map((i) => i.articleName));

  public readonly methodInfo = SUBMISSION_METHOD_INFO;
  public readonly noteMax = NOTE_MAX;
  public readonly busy = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly confirmApprove = signal(false);
  public readonly correcting = signal(false);
  public readonly reason = signal('');
  private readonly tried = signal(false);
  private readonly serverErrors = signal<Record<string, string>>({});

  public reasonError(): string | null {
    return (this.tried() ? correctionErrors({ reason: this.reason() })[0]?.message : null) ?? this.serverErrors()['reason'] ?? null;
  }

  public collector(record: Parameters<typeof collectorText>[0]): string {
    return record.source === 'saved_profile' ? "the customer's saved measurements" : collectorText(record);
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack(['/tailor/orders', this.id]);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onApprove(): void {
    const r = this.latest();
    this.confirmApprove.set(false);
    if (!r) return;
    this.run(this.orders.approveMeasurement(this.id, r.id), `Version ${r.version} approved. The customer has been informed.`);
  }

  public onStartCorrection(): void {
    this.correcting.set(true);
    this.reason.set('');
    this.tried.set(false);
    this.serverErrors.set({});
  }

  public onSendCorrection(): void {
    const r = this.latest();
    this.tried.set(true);
    if (!r || correctionErrors({ reason: this.reason() }).length || this.busy()) return;
    this.run(this.orders.requestMeasurementCorrection(this.id, r.id, { reason: this.reason().trim() }), 'Correction requested. The measurer will submit a new version for your approval.');
  }

  private run(action: Observable<unknown>, success: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    action.subscribe({
      next: () => {
        this.busy.set(false);
        this.correcting.set(false);
        this.message.set({ text: success, error: false });
      },
      error: (err) => {
        this.busy.set(false);
        if (err instanceof ApiError && err.code === 'VALIDATION_FAILED') this.serverErrors.set(err.fieldErrors);
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }
}
