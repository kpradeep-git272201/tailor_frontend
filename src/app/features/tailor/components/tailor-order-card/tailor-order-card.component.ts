import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TailorOrderDto } from '../../models/tailor-portal.models';
import { TAILOR_STATUS_INFO, daysUntil, dueLabel, isOverdue, itemsSummary } from '../../utils/tailor-order.utils';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { MEASUREMENT_STATUS_INFO } from '../../../measurements/utils/measurement-workflow.utils';

/** An order in the tailor's lists. Tapping the body opens it; requests can be accepted/declined inline. */
@Component({
  selector: 'app-tailor-order-card',
  standalone: true,
  imports: [DatePipe, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tailor-order-card.component.html',
  styleUrls: ['./tailor-order-card.component.scss'],
})
export class TailorOrderCardComponent {
  public readonly order = input.required<TailorOrderDto>();
  /** yyyy-MM-dd (local). */
  public readonly today = input.required<string>();
  /** Show Accept / Decline for requests. */
  public readonly showActions = input<boolean>(false);
  public readonly busy = input<boolean>(false);

  public readonly opened = output<TailorOrderDto>();
  public readonly accepted = output<TailorOrderDto>();
  public readonly declined = output<TailorOrderDto>();

  public readonly status = computed(() => TAILOR_STATUS_INFO[this.order().status]);
  public readonly items = computed(() => itemsSummary(this.order()));
  public readonly measurement = computed(() => MEASUREMENT_STATUS_INFO[this.order().measurement.status]);
  public readonly image = computed(() => this.order().items.find((i) => i.imageUrl)?.imageUrl ?? 'assets/images/articles/shirt_front.png');
  public readonly isOpen = computed(() => !['delivered', 'rejected', 'expired', 'cancelled'].includes(this.order().status));
  public readonly due = computed(() => dueLabel(this.order().dueDate, this.today()));
  public readonly overdue = computed(() => isOverdue(this.order(), this.today()));
  public readonly soon = computed(() => !this.overdue() && daysUntil(this.order().dueDate, this.today()) <= 1);

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) img.src = fallback;
  }
}
