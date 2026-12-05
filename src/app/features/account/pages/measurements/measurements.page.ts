import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { BehaviorSubject, combineLatest, map, startWith, switchMap } from 'rxjs';
import { MeasurementProfile } from '../../../../core/models/account.models';
import { MeasurementService } from '../../../../core/services/measurement.service';
import { measurementSummary } from '../../../../core/utils/account.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';

/**
 * My Measurements — /account/measurements (signed-in users)
 *
 * Saved measurement sets grouped by article (fields from
 * measurements/measurement-templates.json, data from MeasurementService).
 * Add a set per article, edit it, or delete it after confirming.
 */
@Component({
  selector: 'app-measurements',
  templateUrl: './measurements.page.html',
  styleUrls: ['./measurements.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, ConfirmDialogComponent],
})
export class MeasurementsPage {
  private readonly service = inject(MeasurementService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  /** undefined while loading; templates null when they could not be loaded. */
  private readonly data = toSignal(
    this.reload$.pipe(
      switchMap(() =>
        combineLatest([this.service.getTemplates(), this.service.getMeasurements()]).pipe(
          map(([templates, saved]) => ({ templates, saved })),
          startWith(undefined)
        )
      )
    ),
    { initialValue: undefined }
  );

  public readonly isLoading = computed(() => this.data() === undefined);
  public readonly loadFailed = computed(() => this.data()?.templates === null);
  public readonly pendingDelete = signal<MeasurementProfile | null>(null);
  public readonly message = signal<string | null>(null);

  /** One group per article, in the order of the templates. */
  public readonly groups = computed(() => {
    const d = this.data();
    if (!d?.templates) return [];
    return d.templates.map((t) => ({
      template: t,
      sets: d.saved
        .filter((m) => m.articleId === t.articleId)
        .map((m) => ({ profile: m, summary: measurementSummary(t, m.values, m.unit) })),
    }));
  });
  public readonly total = computed(() => this.data()?.saved.length ?? 0);

  public onAdd(articleId: string): void {
    this.message.set(null);
    this.navCtrl.navigateForward(['/account/measurements/new'], { queryParams: { article: articleId } });
  }

  public onEdit(profile: MeasurementProfile): void {
    this.message.set(null);
    this.navCtrl.navigateForward(['/account/measurements', profile.id]);
  }

  public onAskDelete(profile: MeasurementProfile): void {
    this.pendingDelete.set(profile);
  }

  public onCancelDelete(): void {
    this.pendingDelete.set(null);
  }

  public onConfirmDelete(): void {
    const target = this.pendingDelete();
    this.pendingDelete.set(null);
    if (!target) return;
    this.message.set(this.service.deleteMeasurement(target.id) ? `"${target.name}" was deleted.` : 'These measurements were already deleted.');
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account');
  }
}
