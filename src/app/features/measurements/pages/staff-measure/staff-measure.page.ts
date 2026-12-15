import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Observable, Subject, catchError, combineLatest, concatMap, from, of, startWith } from 'rxjs';
import { ApiError, errorMessage } from '../../../../core/api/api.models';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { MeasurementPhotoDto, MeasurementSubmissionMethod, SaveMeasurementsRequest, StaffAssignmentDto } from '../../models/measurement-workflow.models';
import { MeasurementGuideComponent } from '../../components/measurement-guide/measurement-guide.component';
import { MeasurementPhotosComponent } from '../../components/measurement-photos/measurement-photos.component';
import { MeasurementGuideService } from '../../services/measurement-guide.service';
import { TailorOrderService } from '../../../tailor/services/tailor-order.service';
import {
  MEASUREMENT_PHOTOS_MAX,
  SUBMISSION_METHODS,
  SUBMISSION_METHOD_INFO,
  currentTemplate,
  submissionErrors,
  templateForRecord,
  valuesRequired,
} from '../../utils/measurement-workflow.utils';
import { MeasurementFormComponent } from '../../components/measurement-form/measurement-form.component';
import { needsWork } from '../staff-visits/staff-visits.page';

/**
 * Measurement form — /staff/visits/:id/items/:itemId/measure (measurement staff, `:id` the
 * assignment) and /tailor/orders/:id/items/:itemId/measure (the tailor measuring themself,
 * `:id` the tailor order; route data `collector: 'tailor'`).
 *
 * Two ways to submit, alone or together (the chosen mode is always shown):
 * - Enter manually: the article's form from its current template (a draft keeps the template it
 *   was started with), with the visual guide marking each point as its value is entered;
 * - Sheet photos: photos of the measurements written on paper — camera or gallery, a page per
 *   photo, with preview, retake, replace and remove;
 * - Both: typed values plus the sheet as support.
 * Save draft keeps it private; Submit sends a new version to the tailor, who alone approves it
 * (the customer can view it, read-only).
 */
@Component({
  selector: 'app-staff-measure',
  templateUrl: './staff-measure.page.html',
  styleUrls: ['./staff-measure.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent, ConfirmDialogComponent, MeasurementFormComponent, MeasurementGuideComponent, MeasurementPhotosComponent],
})
export class StaffMeasurePage {
  private readonly service = inject(MeasurementWorkflowService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly params = this.route.paramMap;
  private readonly tailorOrders = inject(TailorOrderService);
  /** The tailor measures (self measurement) instead of a staff member. */
  public readonly asTailor = this.route.data['collector'] === 'tailor';
  private readonly id = this.params.get('id') ?? '';
  private readonly itemId = this.params.get('itemId') ?? '';
  private readonly reload$ = new Subject<void>();

  /** Loaded once (and on Retry): later changes must not reset what the staff member is typing. */
  public readonly state = toSignal(
    loadOnEach(this.reload$.pipe(startWith(null)), () => combineLatest([this.job(), this.service.templates()])),
    { initialValue: LOADING }
  );
  public readonly guide = toSignal(inject(MeasurementGuideService).getGuide().pipe(catchError(() => of(null))), { initialValue: null });
  /** The field focused in the form (highlighted in the guide). */
  public readonly focusedField = signal<string | null>(null);
  /** Fields with a value (their points are marked as measured in the guide). */
  public readonly filledFields = signal<string[]>([]);
  public readonly view = computed(() => dataOf(this.state())?.[0] ?? null);
  public readonly item = computed(() => this.view()?.items.find((i) => i.orderItemId === this.itemId) ?? null);
  public readonly template = computed(() => {
    const i = this.item();
    const templates = dataOf(this.state())?.[1] ?? [];
    if (!i) return null;
    return i.draft ? templateForRecord(templates, i.draft) : currentTemplate(templates, i.articleId);
  });
  /** Start from the draft, or from the version the tailor asked to correct. */
  public readonly initial = computed(() => this.item()?.draft ?? (this.item()?.latest?.status === 'correction_requested' ? this.item()!.latest : null));
  /** The tailor's correction request (reason) for the latest version. */
  public readonly correction = computed(() => (this.item()?.latest?.status === 'correction_requested' ? this.item()!.latest!.review : null));
  public readonly editable = computed(() => this.view()?.orderStatus === 'accepted' && !!this.item() && needsWork(this.item()!));

  /* ------------------------------------------------------ Submission mode */

  public readonly methods = SUBMISSION_METHODS;
  public readonly methodInfo = SUBMISSION_METHOD_INFO;
  public readonly photosMax = MEASUREMENT_PHOTOS_MAX;
  public readonly method = signal<MeasurementSubmissionMethod>('manual');
  public readonly photos = signal<MeasurementPhotoDto[]>([]);
  public readonly uploading = signal(0);
  public readonly photoError = signal<string | null>(null);
  public readonly usesPhotos = computed(() => this.method() !== 'manual');
  public readonly usesValues = computed(() => valuesRequired(this.method()));

  public readonly busy = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly fieldErrors = signal<Record<string, string>>({});
  public readonly pendingSubmit = signal<SaveMeasurementsRequest | null>(null);

  constructor() {
    // A draft continues with its mode and photos; a correction starts from the corrected version
    // (mode and sheet pages, which the measurer can retake, replace or remove).
    effect(() => {
      const start = this.initial();
      untracked(() => {
        if (!start) return;
        this.method.set(start.submissionMethod ?? 'manual');
        this.photos.set([...(start.photos ?? [])]);
      });
    });
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack(this.backUrl());
  }

  /** Picking a measurement in the guide focuses its input. */
  public onGuidePick(fieldId: string): void {
    document.querySelector<HTMLInputElement>(`app-measurement-form [data-field="${fieldId}"] input`)?.focus();
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onMethod(method: MeasurementSubmissionMethod): void {
    this.method.set(method);
    this.photoError.set(null);
    this.message.set(null);
  }

  /** New pages, uploaded one after the other (in the order chosen) up to the limit. */
  public onAddPhotos(files: File[]): void {
    const room = this.photosMax - this.photos().length - this.uploading();
    this.photoError.set(files.length > room ? `You can add up to ${this.photosMax} photos.` : null);
    from(files.slice(0, Math.max(room, 0)))
      .pipe(concatMap((file) => this.upload(file)))
      .subscribe((photo) => photo && this.photos.update((p) => [...p, photo]));
  }

  /** Retake (camera) or replace (gallery) one page; it keeps its place. */
  public onReplacePhoto(change: { index: number; file: File }): void {
    this.photoError.set(null);
    this.upload(change.file).subscribe((photo) => photo && this.photos.update((p) => p.map((x, i) => (i === change.index ? photo : x))));
  }

  public onRemovePhoto(index: number): void {
    this.photoError.set(null);
    this.photos.update((p) => p.filter((_, i) => i !== index));
  }

  public onDraft(request: SaveMeasurementsRequest): void {
    this.save(this.withSubmission(request), false);
  }

  /** The form passed its own checks; the photos of the chosen mode are checked here, then confirmed. */
  public onSubmit(request: SaveMeasurementsRequest): void {
    const full = this.withSubmission(request);
    const problem = this.uploading() ? 'Please wait for the photo upload to finish.' : submissionErrors(full, true)[0]?.message;
    if (problem) {
      this.photoError.set(problem);
      this.message.set({ text: problem, error: true });
      return;
    }
    this.pendingSubmit.set(full);
  }

  public onConfirmSubmit(): void {
    const request = this.pendingSubmit();
    this.pendingSubmit.set(null);
    if (request) this.save(request, true);
  }

  public confirmMessage(): string {
    const r = this.pendingSubmit();
    const what = r ? SUBMISSION_METHOD_INFO[r.submissionMethod ?? 'manual'].label.toLowerCase() : '';
    const pages = r?.photoIds?.length ? ` (${r.photoIds.length} ${r.photoIds.length === 1 ? 'photo' : 'photos'})` : '';
    return `Submitting: ${what}${pages}. The tailor reviews and approves them; the customer can view them. Submitted versions cannot be edited — changes need a new version.`;
  }

  /** The request with the chosen mode and photos; a photos-only version sends no typed values. */
  private withSubmission(request: SaveMeasurementsRequest): SaveMeasurementsRequest {
    const method = this.method();
    return {
      ...request,
      ...(this.usesValues() ? {} : { values: {}, choices: {} }),
      submissionMethod: method,
      photoIds: this.usesPhotos() ? this.photos().map((p) => p.id) : [],
    };
  }

  private upload(file: File): Observable<MeasurementPhotoDto | null> {
    this.uploading.update((n) => n + 1);
    return new Observable<MeasurementPhotoDto | null>((sub) => {
      const s = this.service.uploadSheetPhoto(file).subscribe({
        next: (image) => {
          this.uploading.update((n) => n - 1);
          sub.next({ id: image.id, url: image.url });
          sub.complete();
        },
        error: (err) => {
          this.uploading.update((n) => n - 1);
          this.photoError.set(errorMessage(err));
          sub.next(null);
          sub.complete();
        },
      });
      return () => s.unsubscribe();
    });
  }

  private save(request: SaveMeasurementsRequest, submit: boolean): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    this.fieldErrors.set({});
    this.write(request, submit).subscribe({
      next: () => {
        this.busy.set(false);
        if (submit) this.navCtrl.navigateBack(this.backUrl());
        else this.message.set({ text: this.asTailor ? 'Draft saved. The customer does not see it yet.' : 'Draft saved. Only you and the tailor can see it.', error: false });
      },
      error: (err) => {
        this.busy.set(false);
        if (err instanceof ApiError && err.code === 'VALIDATION_FAILED') {
          this.fieldErrors.set(err.fieldErrors);
          if (err.fieldErrors['photos']) this.photoError.set(err.fieldErrors['photos']);
        }
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }

  private job(): Observable<StaffAssignmentDto> {
    return this.asTailor ? this.tailorOrders.getSelfJob(this.id) : this.service.getAssignment(this.id);
  }

  private write(request: SaveMeasurementsRequest, submit: boolean): Observable<StaffAssignmentDto> {
    if (this.asTailor) return submit ? this.tailorOrders.submitSelf(this.id, this.itemId, request) : this.tailorOrders.saveSelfDraft(this.id, this.itemId, request);
    return submit ? this.service.submit(this.id, this.itemId, request) : this.service.saveDraft(this.id, this.itemId, request);
  }

  private backUrl(): string[] {
    return this.asTailor ? ['/tailor/orders', this.id] : ['/staff/visits', this.id];
  }
}
