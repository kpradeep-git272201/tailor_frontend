import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { merge, startWith, switchMap } from 'rxjs';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { ItemMeasurementView, OrderWorkflowDto } from '../../models/measurement-workflow.models';
import { MEASUREMENT_STATUS_INFO, customerItemHint, customerMeasurementStatus, openVisit, workflowSteps } from '../../utils/measurement-workflow.utils';
import { WorkflowStepsComponent } from '../workflow-steps/workflow-steps.component';

/**
 * Order Details › Measurements: for each tailor of the order, where acceptance and the
 * measurements are (awaiting acceptance, staff and visit, approval, approved), each
 * article with its next step, and the progress timeline.
 */
@Component({
  selector: 'app-order-measurements-panel',
  standalone: true,
  imports: [DatePipe, RouterLink, WorkflowStepsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-measurements-panel.component.html',
  styleUrls: ['./order-measurements-panel.component.scss'],
})
export class OrderMeasurementsPanelComponent {
  private readonly service = inject(MeasurementWorkflowService);
  /** The customer order id. */
  public readonly orderId = input.required<string>();
  /** Tailor names by tailorId (from the order). */
  public readonly tailorNames = input<Record<string, string>>({});

  public readonly state = toSignal(
    toObservable(this.orderId).pipe(
      switchMap((id) => loadOnEach(merge(this.service.changes$).pipe(startWith(null)), () => this.service.workflowsOfOrder(id)))
    ),
    { initialValue: LOADING }
  );
  public readonly workflows = computed(() => dataOf(this.state()) ?? []);

  public info(w: OrderWorkflowDto | ItemMeasurementView) {
    return MEASUREMENT_STATUS_INFO['measurementStatus' in w ? w.measurementStatus : w.status];
  }

  /** The customer's primary status: Measurement Pending / Under Review / Approved / Update Pending. */
  public customerStatus(w: OrderWorkflowDto) {
    return customerMeasurementStatus(w.measurementStatus, w.assignment?.method ?? null);
  }

  public itemHint(i: ItemMeasurementView): string {
    return customerItemHint(i.status);
  }

  public steps(w: OrderWorkflowDto) {
    return workflowSteps(w, 'customer');
  }

  public visit(w: OrderWorkflowDto) {
    return openVisit(w.assignment);
  }

  public tailorName(w: OrderWorkflowDto): string {
    return this.tailorNames()[w.tailorId] ?? (w.tailorName || 'Your tailor');
  }

  /** The item's call to action on the customer side. */
  public action(w: OrderWorkflowDto, i: ItemMeasurementView): { label: string; primary: boolean } {
    // Review only: the tailor approves.
    if (i.status === 'approval_pending') return { label: 'View (under review)', primary: false };
    if ((w.orderStatus === 'requested' || w.orderStatus === 'accepted') && !i.latest && !i.draft && !i.method) {
      return { label: 'Choose how to measure', primary: true };
    }
    return { label: i.versions.length ? 'View' : 'Details', primary: false };
  }
}
