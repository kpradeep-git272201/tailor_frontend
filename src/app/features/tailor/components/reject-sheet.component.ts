import { ChangeDetectionStrategy, Component, HostListener, computed, input, output, signal } from '@angular/core';
import { RejectTailorOrderRequest, TailorLookupsDto } from '../../../core/models/tailor-portal.models';
import { NOTE_MAX_LENGTH, rejectErrors } from '../../../core/utils/tailor-order.utils';

/** Bottom sheet: why the tailor declines a request. */
@Component({
  selector: 'app-reject-sheet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-sheet-backdrop" (click)="onCancel()"></div>
    <form class="t-sheet reject-sheet" role="dialog" aria-modal="true" aria-labelledby="reject-title" (submit)="$event.preventDefault(); onSubmit()">
      <h2 id="reject-title">Decline order {{ orderNumber() }}?</h2>
      <p class="t-sheet-sub">The customer is told, and the order is offered to another tailor.</p>
      <fieldset class="reasons">
        <legend class="field-label">Reason</legend>
        <div class="chips">
          @for (r of lookups().rejectReasons; track r.code) {
            <button type="button" class="chip" [class.active]="reason() === r.code" [attr.aria-pressed]="reason() === r.code"
              [attr.data-reason]="r.code" (click)="reason.set(r.code)">{{ r.label }}</button>
          }
        </div>
        @if (error('reasonCode'); as e) { <p class="field-error">{{ e }}</p> }
      </fieldset>
      <label class="field">
        <span class="field-label">Note for the customer {{ noteRequired() ? '' : '(optional)' }}</span>
        <textarea rows="3" [maxLength]="max" [value]="note()" (input)="note.set($any($event.target).value)" class="note-input"></textarea>
        <span class="field-hint">{{ note().length }}/{{ max }}</span>
        @if (error('note'); as e) { <p class="field-error">{{ e }}</p> }
      </label>
      @if (serverError()) { <p class="notice error sheet-error" role="alert">{{ serverError() }}</p> }
      <div class="sheet-actions">
        <button type="button" class="btn-secondary" [disabled]="busy()" (click)="onCancel()">Keep request</button>
        <button type="submit" class="btn-danger-outline confirm-decline" [disabled]="busy()">{{ busy() ? 'Please wait…' : 'Decline' }}</button>
      </div>
    </form>
  `,
  styleUrls: ['./sheet.component.scss'],
})
export class RejectSheetComponent {
  public readonly orderNumber = input.required<string>();
  public readonly lookups = input.required<TailorLookupsDto>();
  public readonly busy = input<boolean>(false);
  /** Error from the server (shown under the form). */
  public readonly serverError = input<string | null>(null);
  public readonly serverFieldErrors = input<Record<string, string>>({});

  public readonly submitted = output<RejectTailorOrderRequest>();
  public readonly cancelled = output<void>();

  public readonly max = NOTE_MAX_LENGTH;
  public readonly reason = signal<string | null>(null);
  public readonly note = signal('');
  private readonly tried = signal(false);
  public readonly noteRequired = computed(() => !!this.lookups().rejectReasons.find((r) => r.code === this.reason())?.requiresNote);
  private readonly errors = computed(() => rejectErrors({ reasonCode: this.reason() ?? '', note: this.note() }, this.lookups()));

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
    this.submitted.emit({ reasonCode: this.reason()!, note: this.note().trim() || null });
  }
}
