import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Subject, combineLatest, startWith } from 'rxjs';
import { ApiError, errorMessage } from '../../../../core/api/api.models';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { SaveMeasurementsRequest } from '../../models/measurement-workflow.models';
import { currentTemplate, templateForRecord } from '../../utils/measurement-workflow.utils';
import { MeasurementFormComponent } from '../../components/measurement-form/measurement-form.component';
import { needsWork } from '../staff-visits/staff-visits.page';

/**
 * Measurement form — /staff/visits/:id/items/:itemId/measure. The article's form from
 * its current template (a draft keeps the template it was started with). Save draft
 * keeps it private; Submit sends a new version to the customer for approval.
 */
@Component({
  selector: 'app-staff-measure',
  templateUrl: './staff-measure.page.html',
  styleUrls: ['./staff-measure.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent, ConfirmDialogComponent, MeasurementFormComponent],
})
export class StaffMeasurePage {
  private readonly service = inject(MeasurementWorkflowService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  private readonly id = this.params.get('id') ?? '';
  private readonly itemId = this.params.get('itemId') ?? '';
  private readonly reload$ = new Subject<void>();

  /** Loaded once (and on Retry): later changes must not reset what the staff member is typing. */
  public readonly state = toSignal(
    loadOnEach(this.reload$.pipe(startWith(null)), () => combineLatest([this.service.getAssignment(this.id), this.service.templates()])),
    { initialValue: LOADING }
  );
  public readonly view = computed(() => dataOf(this.state())?.[0] ?? null);
  public readonly item = computed(() => this.view()?.items.find((i) => i.orderItemId === this.itemId) ?? null);
  public readonly template = computed(() => {
    const i = this.item();
    const templates = dataOf(this.state())?.[1] ?? [];
    if (!i) return null;
    return i.draft ? templateForRecord(templates, i.draft) : currentTemplate(templates, i.articleId);
  });
  /** Start from the draft, or from the version the customer asked to correct. */
  public readonly initial = computed(() => this.item()?.draft ?? (this.item()?.latest?.status === 'correction_requested' ? this.item()!.latest : null));
  public readonly correction = computed(() => (this.item()?.latest?.status === 'correction_requested' ? this.item()!.latest!.customerApproval : null));
  public readonly editable = computed(() => this.view()?.orderStatus === 'accepted' && !!this.item() && needsWork(this.item()!));

  public readonly busy = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly fieldErrors = signal<Record<string, string>>({});
  public readonly pendingSubmit = signal<SaveMeasurementsRequest | null>(null);

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack(['/staff/visits', this.id]);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onDraft(request: SaveMeasurementsRequest): void {
    this.save(request, false);
  }

  public onConfirmSubmit(): void {
    const request = this.pendingSubmit();
    this.pendingSubmit.set(null);
    if (request) this.save(request, true);
  }

  private save(request: SaveMeasurementsRequest, submit: boolean): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    this.fieldErrors.set({});
    (submit ? this.service.submit(this.id, this.itemId, request) : this.service.saveDraft(this.id, this.itemId, request)).subscribe({
      next: () => {
        this.busy.set(false);
        if (submit) this.navCtrl.navigateBack(['/staff/visits', this.id]);
        else this.message.set({ text: 'Draft saved. Only you and the tailor can see it.', error: false });
      },
      error: (err) => {
        this.busy.set(false);
        if (err instanceof ApiError && err.code === 'VALIDATION_FAILED') this.fieldErrors.set(err.fieldErrors);
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }
}
