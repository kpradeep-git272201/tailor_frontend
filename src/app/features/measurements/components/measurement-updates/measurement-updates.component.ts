import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { merge, startWith, switchMap } from 'rxjs';
import { MeasurementNotificationDto } from '../../models/measurement-workflow.models';
import { MEASUREMENT_NOTIFICATION_TEXT, MeasurementNotificationService } from '../../services/measurement-notification.service';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { PartnerService } from '../../services/partner.service';

/**
 * Measurement updates: the signed-in user's measurement notifications for the active role
 * (customer, tailor, staff or partner), newest first, with Mark all read. Shows nothing
 * when there are none.
 */
@Component({
  selector: 'app-measurement-updates',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  template: `
    @if (items().length) {
      <section class="mu" aria-labelledby="mu-title">
        <div class="mu-head">
          <h2 id="mu-title">{{ title() }} @if (unread()) { <span class="mu-count">{{ unread() }}</span> }</h2>
          @if (unread()) {
            <button type="button" class="mu-read-btn" [disabled]="busy()" (click)="onMarkAll()">Mark all read</button>
          }
        </div>
        <ul class="mu-list">
          @for (n of shown(); track n.id) {
            <li class="mu-item" [class.unread]="!n.readAt" [attr.data-notification]="n.type">
              <strong>{{ text(n).title }}</strong>
              <span>{{ text(n).body }}</span>
              <em>Order {{ n.orderNumber }} · {{ n.createdAt | date: 'd MMM, h:mm a' }}</em>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styleUrls: ['./measurement-updates.component.scss'],
})
export class MeasurementUpdatesComponent {
  private readonly service = inject(MeasurementNotificationService);
  public readonly title = input<string>('Measurement updates');
  public readonly limit = input<number>(5);

  private readonly list = toSignal(
    merge(this.service.changes$, inject(MeasurementWorkflowService).changes$, inject(PartnerService).changes$).pipe(
      startWith(null),
      switchMap(() => this.service.listOrEmpty())
    ),
    { initialValue: [] as MeasurementNotificationDto[] }
  );
  public readonly items = computed(() => this.list());
  public readonly shown = computed(() => this.items().slice(0, this.limit()));
  public readonly unread = computed(() => this.items().filter((n) => !n.readAt).length);
  public readonly busy = signal(false);

  public text(n: MeasurementNotificationDto) {
    return MEASUREMENT_NOTIFICATION_TEXT[n.type](n.subject, n.recipientRole);
  }

  public onMarkAll(): void {
    const ids = this.items().filter((n) => !n.readAt).map((n) => n.id);
    if (!ids.length || this.busy()) return;
    this.busy.set(true);
    this.service.markRead(ids).subscribe({ next: () => this.busy.set(false), error: () => this.busy.set(false) });
  }
}
