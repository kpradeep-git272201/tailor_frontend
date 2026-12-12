import { ChangeDetectionStrategy, Component, HostListener, computed, input, output, signal } from '@angular/core';
import { toLocalDateString } from '../../../../shared/utils/date.utils';
import { ALTERATION_MAX_DAYS, alterationErrors } from '../../utils/tailor-order.utils';

export interface AlterationSheetResult {
  details: string;
  /** yyyy-MM-dd */
  readyBy: string;
}

/**
 * Bottom sheet after a trial that did not fit: what to alter and by when. The customer sees
 * "Alteration Required" with the ready-by date; the tailor then schedules another trial or
 * marks the order ready for delivery.
 */
@Component({
  selector: 'app-alteration-sheet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-sheet-backdrop" (click)="onCancel()"></div>
    <form class="t-sheet alteration-sheet" novalidate role="dialog" aria-modal="true" aria-labelledby="alt-title" (submit)="$event.preventDefault(); onSubmit()">
      <h2 id="alt-title">Alteration required</h2>
      <p class="t-sheet-sub">Record what needs changing after the trial. The customer sees the ready-by date.</p>
      <label class="field">
        <span class="field-label">What needs to be altered</span>
        <textarea rows="3" class="alteration-details" maxlength="300" [value]="details()" [attr.aria-invalid]="!!error('details')"
          (input)="details.set($any($event.target).value)" placeholder="e.g. Take in the waist by 1 inch, shorten sleeves by half an inch"></textarea>
        @if (error('details'); as e) { <p class="field-error">{{ e }}</p> }
      </label>
      <label class="field">
        <span class="field-label">Ready by</span>
        <input type="date" class="alteration-ready-by" [min]="today" [max]="maxDate" [value]="readyBy()" [attr.aria-invalid]="!!error('readyBy')"
          (input)="readyBy.set($any($event.target).value)" />
        <span class="field-hint">Within {{ maxDays }} days.</span>
        @if (error('readyBy'); as e) { <p class="field-error">{{ e }}</p> }
      </label>
      @if (serverError()) { <p class="notice error sheet-error" role="alert">{{ serverError() }}</p> }
      <div class="sheet-actions">
        <button type="button" class="btn-secondary" [disabled]="busy()" (click)="onCancel()">Cancel</button>
        <button type="submit" class="btn-primary confirm-alteration" [disabled]="busy()">{{ busy() ? 'Please wait…' : 'Save alteration' }}</button>
      </div>
    </form>
  `,
  styleUrls: ['../trial-sheet/trial-sheet.component.scss'],
})
export class AlterationSheetComponent {
  public readonly busy = input<boolean>(false);
  public readonly serverError = input<string | null>(null);
  public readonly serverFieldErrors = input<Record<string, string>>({});

  public readonly submitted = output<AlterationSheetResult>();
  public readonly cancelled = output<void>();

  public readonly maxDays = ALTERATION_MAX_DAYS;
  public readonly today = toLocalDateString(new Date());
  public readonly maxDate = toLocalDateString(new Date(Date.now() + ALTERATION_MAX_DAYS * 86_400_000));
  public readonly details = signal('');
  public readonly readyBy = signal(toLocalDateString(new Date(Date.now() + 3 * 86_400_000)));
  private readonly tried = signal(false);
  private readonly errors = computed(() => alterationErrors({ details: this.details(), readyBy: this.readyBy() }, this.today));

  public error(field: string): string | null {
    return (this.tried() ? this.errors().find((e) => e.field === field)?.message : null) ?? this.serverFieldErrors()[field] ?? null;
  }

  @HostListener('document:keydown.escape')
  public onCancel(): void {
    if (!this.busy()) this.cancelled.emit();
  }

  public onSubmit(): void {
    this.tried.set(true);
    if (this.errors().length || this.busy()) return;
    this.submitted.emit({ details: this.details().trim(), readyBy: this.readyBy() });
  }
}
