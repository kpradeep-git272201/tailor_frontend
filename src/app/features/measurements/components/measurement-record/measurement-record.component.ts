import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MeasurementTemplate } from '../../../customer/models/account.models';
import { OrderMeasurementRecordDto } from '../../models/measurement-workflow.models';
import { measurementRowsOf, versionDiff } from '../../utils/measurement-workflow.utils';

/**
 * One measurement version as a grouped table. With `previous`, changed values are
 * highlighted and the earlier value shown ("was 40 in").
 */
@Component({
  selector: 'app-measurement-record',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (g of groups(); track g.group) {
      <p class="mr-group">{{ g.group }}</p>
      <table class="mr-table">
        <tbody>
          @for (r of g.rows; track r.id) {
            <tr [class.changed]="changed().has(r.id)" [attr.data-field]="r.id">
              <th scope="row">{{ r.label }}@if (r.required) {<span class="req" aria-label="required">*</span>}</th>
              <td>
                {{ r.value }}
                @if (changed().get(r.id); as was) { <span class="was">was {{ was }}</span> }
              </td>
            </tr>
          }
        </tbody>
      </table>
    }
    @if (removed().length) {
      <p class="mr-removed">Removed since the previous version: {{ removed().join(', ') }}</p>
    }
    @if (record().notes) {
      <p class="mr-notes"><strong>Notes:</strong> {{ record().notes }}</p>
    }
  `,
  styles: `
    :host { display: block; }
    .mr-group { margin: 10px 0 4px; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--app-color-text-muted); }
    .mr-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .mr-table th, .mr-table td { padding: 7px 0; border-bottom: 1px solid var(--app-color-border-subtle); text-align: left; }
    .mr-table th { font-weight: 500; color: var(--app-color-text-body); }
    .mr-table td { text-align: right; font-weight: 700; color: var(--app-color-text-title); }
    .req { margin-left: 2px; color: var(--app-color-danger); }
    tr.changed td { color: var(--app-color-teal); }
    tr.changed th::before { content: ''; display: inline-block; width: 6px; height: 6px; margin-right: 6px; border-radius: 50%; background: var(--app-color-teal); vertical-align: middle; }
    .was { display: block; font-size: 11px; font-weight: 500; color: var(--app-color-text-muted); text-decoration: line-through; }
    .mr-removed, .mr-notes { margin: 10px 0 0; font-size: 12.5px; line-height: 1.45; color: var(--app-color-text-body); }
  `,
})
export class MeasurementRecordComponent {
  public readonly record = input.required<OrderMeasurementRecordDto>();
  public readonly template = input<MeasurementTemplate | null>(null);
  /** The version before it, to show what changed. */
  public readonly previous = input<OrderMeasurementRecordDto | null>(null);

  private readonly rows = computed(() => measurementRowsOf(this.record(), this.template()));
  public readonly groups = computed(() => {
    const groups: { group: string; rows: ReturnType<typeof measurementRowsOf> }[] = [];
    for (const r of this.rows()) {
      let g = groups.find((x) => x.group === r.group);
      if (!g) groups.push((g = { group: r.group, rows: [] }));
      g.rows.push(r);
    }
    return groups;
  });
  private readonly diff = computed(() => (this.previous() ? versionDiff(this.previous(), this.record(), this.template()) : []));
  /** field id → the previous value, for changed fields that still have a value. */
  public readonly changed = computed(() => new Map(this.diff().filter((d) => d.changed && d.after !== null).map((d) => [d.id, d.before ?? '—'])));
  public readonly removed = computed(() => this.diff().filter((d) => d.changed && d.after === null).map((d) => d.label));
}
