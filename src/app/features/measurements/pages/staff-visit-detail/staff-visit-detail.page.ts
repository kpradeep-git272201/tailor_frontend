import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Observable, Subject, combineLatest, merge, startWith } from 'rxjs';
import { ApiError, errorMessage } from '../../../../core/api/api.models';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { ItemMeasurementView } from '../../models/measurement-workflow.models';
import { MEASUREMENT_STATUS_INFO, openVisit } from '../../utils/measurement-workflow.utils';
import { MeasurementHistoryComponent } from '../../components/measurement-history/measurement-history.component';
import { VisitSheetComponent, VisitSheetResult } from '../../components/visit-sheet/visit-sheet.component';
import { needsWork } from '../staff-visits/staff-visits.page';

/**
 * Visit details — /staff/visits/:id. The customer's name, phone and address (only
 * what the visit needs), the visit (confirm, start, reschedule) and each article
 * to measure, with its submitted versions.
 */
@Component({
  selector: 'app-staff-visit-detail',
  templateUrl: './staff-visit-detail.page.html',
  styleUrls: ['./staff-visit-detail.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, ConfirmDialogComponent, MeasurementHistoryComponent, VisitSheetComponent],
})
export class StaffVisitDetailPage {
  private readonly service = inject(MeasurementWorkflowService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  public readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.service.changes$).pipe(startWith(null)), () =>
      combineLatest([this.service.getAssignment(this.id), this.service.templates()])
    ),
    { initialValue: LOADING }
  );
  public readonly view = computed(() => dataOf(this.state())?.[0] ?? null);
  public readonly templates = computed(() => dataOf(this.state())?.[1] ?? []);
  public readonly visit = computed(() => openVisit(this.view()?.assignment ?? null));
  public readonly lastVisit = computed(() => this.view()?.assignment.visits.at(-1) ?? null);
  public readonly measuring = computed(() => this.view()?.orderStatus === 'accepted');

  public readonly busy = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly sheet = signal(false);
  public readonly sheetError = signal<ApiError | null>(null);
  public readonly confirming = signal<'confirm' | 'start' | null>(null);

  public info(i: ItemMeasurementView) {
    return MEASUREMENT_STATUS_INFO[i.status];
  }

  public canMeasure(i: ItemMeasurementView): boolean {
    return this.measuring() && needsWork(i);
  }

  public address(): string {
    const a = this.view()?.address;
    return a ? [a.line1, a.line2, a.landmark, a.city, `${a.state} ${a.postalCode}`].filter(Boolean).join(', ') : '';
  }

  public mapsUrl(): string | null {
    const c = this.view()?.address.coordinates;
    return c ? `https://www.google.com/maps/search/?api=1&query=${c.latitude},${c.longitude}` : null;
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/staff/visits');
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onMeasure(i: ItemMeasurementView): void {
    this.navCtrl.navigateForward(['/staff/visits', this.id, 'items', i.orderItemId, 'measure']);
  }

  public onConfirmed(): void {
    const action = this.confirming();
    this.confirming.set(null);
    if (action === 'confirm') this.run(this.service.confirmVisit(this.id), 'Visit confirmed. The customer can see it.');
    if (action === 'start') this.run(this.service.startVisit(this.id), 'Visit started. Measure each article and submit it.');
  }

  public onSchedule(result: VisitSheetResult): void {
    if (!result.scheduledAt) return;
    this.run(this.service.scheduleVisit(this.id, { scheduledAt: result.scheduledAt, note: result.note }), 'Visit scheduled. The customer and tailor can see it.', true);
  }

  private run(action: Observable<unknown>, success: string, inSheet = false): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    action.subscribe({
      next: () => {
        this.busy.set(false);
        this.sheet.set(false);
        this.message.set({ text: success, error: false });
      },
      error: (err) => {
        this.busy.set(false);
        if (inSheet && err instanceof ApiError && err.code === 'VALIDATION_FAILED') this.sheetError.set(err);
        else {
          this.sheet.set(false);
          this.message.set({ text: errorMessage(err), error: true });
        }
      },
    });
  }
}
