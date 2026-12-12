import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { StaffJobCard } from '../../utils/staff-dashboard.utils';
import { MEASUREMENT_STATUS_INFO, orderMeasurementStatus } from '../../utils/measurement-workflow.utils';

/**
 * One measurement job of the signed-in staff member: order, customer, area, assigned date,
 * visit time, articles with quantities and the measurement status. Tap to open the job.
 */
@Component({
  selector: 'app-staff-job-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, AppIconComponent],
  template: `
    @let c = card();
    <button type="button" class="sjc" [attr.data-assignment]="c.job.assignment.id" (click)="opened.emit()">
      <span class="sjc-head">
        <strong>Order {{ c.job.assignment.orderNumber }}</strong>
        <span class="status-pill tone-{{ status().tone }} sjc-status">{{ status().label }}</span>
      </span>
      <span class="sjc-line"><app-icon name="user" [size]="14" /> {{ c.job.customer.name }}</span>
      <span class="sjc-line muted"><app-icon name="pin" [size]="14" /> {{ area() }}</span>
      <span class="sjc-articles"><app-icon name="ruler" [size]="14" /> {{ c.articles }} · {{ c.quantity }} {{ c.quantity === 1 ? 'piece' : 'pieces' }}</span>
      @if (c.visit; as v) {
        <span class="sjc-visit" [class.correction]="v.purpose === 'correction'">
          <app-icon name="clock" [size]="14" /> {{ v.scheduledAt | date: 'EEE d MMM, h:mm a' }}{{ v.purpose === 'correction' ? ' · re-measurement' : '' }}
        </span>
      } @else {
        <span class="sjc-visit unscheduled"><app-icon name="clock" [size]="14" /> Visit not scheduled</span>
      }
      <span class="sjc-foot">
        <span>Assigned {{ c.job.assignment.assignedAt | date: 'd MMM' }}{{ c.job.tailorName ? ' · ' + c.job.tailorName : '' }}</span>
        <span class="sjc-open">{{ c.pending ? c.pending + ' to measure' : 'View job' }} <app-icon name="chevron" [size]="14" /></span>
      </span>
    </button>
  `,
  styleUrls: ['./staff-job-card.component.scss'],
})
export class StaffJobCardComponent {
  public readonly card = input.required<StaffJobCard>();
  public readonly opened = output<void>();

  public readonly status = computed(() => MEASUREMENT_STATUS_INFO[orderMeasurementStatus(this.card().job.items)]);
  public readonly area = computed(() => {
    const a = this.card().job.address;
    return [a.line2 || a.line1, a.city].filter(Boolean).join(', ');
  });
}
