import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MeasurementTemplate } from '../../../customer/models/account.models';
import { OrderMeasurementRecordDto } from '../../models/measurement-workflow.models';
import { RECORD_STATUS_INFO, templateForRecord } from '../../utils/measurement-workflow.utils';
import { MeasurementRecordComponent } from '../measurement-record/measurement-record.component';

/**
 * Every submitted version of an item, newest first: who took it, when, the customer's
 * decision and (expanded) the values with the changes from the version before.
 * Versions are never edited: a correction is always a new version.
 */
@Component({
  selector: 'app-measurement-history',
  standalone: true,
  imports: [DatePipe, MeasurementRecordComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!entries().length) {
      <p class="mh-empty">No measurements submitted yet.</p>
    }
    <ol class="mh-list">
      @for (e of entries(); track e.record.id) {
        <li class="mh-item" [attr.data-version]="e.record.version">
          <button type="button" class="mh-head" [attr.aria-expanded]="open() === e.record.id" (click)="toggle(e.record.id)">
            <span class="mh-version">v{{ e.record.version }}</span>
            <span class="mh-meta">
              <strong>{{ e.record.source === 'saved_profile' ? 'Saved measurements reused' : 'Taken by ' + e.record.collectedBy.name }}</strong>
              <span>{{ (e.record.submittedAt ?? e.record.createdAt) | date: 'd MMM y, h:mm a' }} · {{ e.record.unit === 'in' ? 'inches' : 'cm' }}</span>
            </span>
            <span class="status-pill tone-{{ info(e.record).tone }}">{{ info(e.record).label }}</span>
          </button>
          @if (e.record.customerApproval.status === 'correction_requested') {
            <p class="mh-reason">Correction asked {{ e.record.customerApproval.at | date: 'd MMM, h:mm a' }}: “{{ e.record.customerApproval.reason }}”</p>
          } @else if (e.record.customerApproval.status === 'approved' && e.record.customerApproval.at) {
            <p class="mh-approved">Approved {{ e.record.customerApproval.at | date: 'd MMM y, h:mm a' }}</p>
          }
          @if (open() === e.record.id) {
            <div class="mh-body">
              @if (e.previous) { <p class="mh-diff-note">Changes from v{{ e.previous.version }} are highlighted.</p> }
              <app-measurement-record [record]="e.record" [previous]="e.previous" [template]="e.template" />
            </div>
          }
        </li>
      }
    </ol>
  `,
  styleUrls: ['./measurement-history.component.scss'],
})
export class MeasurementHistoryComponent {
  /** Submitted versions, oldest first. */
  public readonly versions = input.required<OrderMeasurementRecordDto[]>();
  public readonly templates = input<MeasurementTemplate[]>([]);
  public readonly open = signal<string | null>(null);

  public readonly entries = computed(() =>
    this.versions()
      .map((record, i, all) => ({ record, previous: i > 0 ? all[i - 1] : null, template: templateForRecord(this.templates(), record) }))
      .reverse()
  );

  public info(r: OrderMeasurementRecordDto) {
    return RECORD_STATUS_INFO[r.status];
  }

  public toggle(id: string): void {
    this.open.update((v) => (v === id ? null : id));
  }
}
