import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, input, output, signal } from '@angular/core';
import { ScheduleTrialRequest, TailorAvailabilityDto, TailorLookupsDto, TrialAppointmentDto, TrialLocation } from '../../../core/models/tailor-portal.models';
import { toLocalDateString } from '../../../core/utils/delivery-schedule.utils';
import { NOTE_MAX_LENGTH, trialErrors } from '../../../core/utils/tailor-order.utils';

/** Bottom sheet: schedule (or move) the trial of an order. */
@Component({
  selector: 'app-trial-sheet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-sheet-backdrop" (click)="onCancel()"></div>
    <form class="t-sheet trial-sheet" role="dialog" aria-modal="true" aria-labelledby="trial-title" (submit)="$event.preventDefault(); onSubmit()">
      <h2 id="trial-title">{{ current() ? 'Reschedule trial' : 'Schedule a trial' }}</h2>
      <p class="t-sheet-sub">The customer tries the garment before you finish it. Due {{ dueDate() }}.</p>
      <div class="row-2">
        <label class="field">
          <span class="field-label">Date</span>
          <input type="date" class="trial-date" [min]="today" [max]="dueDate()" [value]="date()" (input)="date.set($any($event.target).value)" />
        </label>
        <label class="field">
          <span class="field-label">Time</span>
          <input type="time" class="trial-time" step="900" [value]="time()" (input)="time.set($any($event.target).value)" />
        </label>
      </div>
      @if (error('scheduledAt'); as e) { <p class="field-error trial-error">{{ e }}</p> }
      @if (availability(); as a) {
        <p class="field-hint">Shop hours {{ a.workingHours.start }}–{{ a.workingHours.end }}</p>
      }
      <fieldset>
        <legend class="field-label">Where</legend>
        <div class="chips">
          @for (l of lookups().trialLocations; track l.code) {
            <button type="button" class="chip" [class.active]="location() === l.code" [attr.aria-pressed]="location() === l.code"
              [attr.data-location]="l.code" (click)="location.set(l.code)">{{ l.label }}</button>
          }
        </div>
      </fieldset>
      <label class="field">
        <span class="field-label">Note for the customer (optional)</span>
        <textarea rows="2" [maxLength]="max" [value]="note()" (input)="note.set($any($event.target).value)"></textarea>
        @if (error('note'); as e) { <p class="field-error">{{ e }}</p> }
      </label>
      @if (serverError()) { <p class="notice error sheet-error" role="alert">{{ serverError() }}</p> }
      <div class="sheet-actions">
        <button type="button" class="btn-secondary" [disabled]="busy()" (click)="onCancel()">Cancel</button>
        <button type="submit" class="btn-primary confirm-trial" [disabled]="busy()">{{ busy() ? 'Please wait…' : 'Save trial' }}</button>
      </div>
    </form>
  `,
  styleUrls: ['./sheet.component.scss'],
})
export class TrialSheetComponent implements OnInit {
  public readonly dueDate = input.required<string>();
  public readonly lookups = input.required<TailorLookupsDto>();
  public readonly availability = input<TailorAvailabilityDto | null>(null);
  public readonly current = input<TrialAppointmentDto | null>(null);
  public readonly busy = input<boolean>(false);
  public readonly serverError = input<string | null>(null);
  public readonly serverFieldErrors = input<Record<string, string>>({});

  public readonly submitted = output<ScheduleTrialRequest>();
  public readonly cancelled = output<void>();

  public readonly max = NOTE_MAX_LENGTH;
  public readonly today = toLocalDateString(new Date());
  public readonly date = signal('');
  public readonly time = signal('11:00');
  public readonly location = signal<TrialLocation>('tailor_shop');
  public readonly note = signal('');
  private readonly tried = signal(false);

  private readonly request = computed<ScheduleTrialRequest>(() => {
    const local = this.date() && this.time() ? new Date(`${this.date()}T${this.time()}:00`) : null;
    return {
      scheduledAt: local && !Number.isNaN(local.getTime()) ? local.toISOString() : '',
      location: this.location(),
      note: this.note().trim() || null,
    };
  });
  private readonly errors = computed(() => trialErrors(this.request(), { dueDate: this.dueDate() }, this.availability(), new Date()));

  public ngOnInit(): void {
    const current = this.current();
    if (current) {
      const at = new Date(current.scheduledAt);
      this.date.set(toLocalDateString(at));
      this.time.set(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`);
      this.location.set(current.location);
      this.note.set(current.note ?? '');
    }
  }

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
    this.submitted.emit(this.request());
  }
}
