import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { IonContent } from '@ionic/angular';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { DevDataResetService, ResetReport } from '../../../../core/dev/dev-data-reset.service';

/**
 * Development only — /dev/reset-data (the route exists only with mock data and test login on).
 * Shows what will be cleared and kept, asks for confirmation (type RESET), clears the
 * transactional test data, reloads the app and shows the summary.
 */
@Component({
  selector: 'app-reset-data',
  standalone: true,
  imports: [IonContent, DatePipe, ConfirmDialogComponent],
  templateUrl: './reset-data.page.html',
  styleUrls: ['./reset-data.page.scss'],
})
export class ResetDataPage {
  private readonly reset = inject(DevDataResetService);

  /** The summary of a reset that just ran (after the reload). */
  public readonly done = signal<ResetReport | null>(this.reset.takeLastReport());
  public readonly preview = signal<ResetReport>(this.reset.preview());
  public readonly confirming = signal(false);

  public onRefresh(): void {
    this.preview.set(this.reset.preview());
  }

  public onConfirm(): void {
    this.confirming.set(false);
    this.reset.resetAndReload();
  }

  public onStart(): void {
    location.replace('/login');
  }
}
