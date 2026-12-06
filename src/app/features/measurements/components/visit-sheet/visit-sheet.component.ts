import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, input, output, signal } from '@angular/core';
import { MeasurementStaffDto, MeasurementVisitDto } from '../../models/measurement-workflow.models';
import { toLocalDateString } from '../../../../shared/utils/date.utils';
import { NOTE_MAX, VISIT_MAX_DAYS_AHEAD, visitErrors } from '../../utils/measurement-workflow.utils';

/** What the sheet sends: the staff member (assign mode only), the visit time and a note. */
export interface VisitSheetResult {
  staffId: string | null;
  scheduledAt: string | null;
  note: string | null;
}

/**
 * Bottom sheet to assign measurement staff (with an optional first visit) or to
 * schedule / reschedule the measurement visit. Used by the tailor and by the staff member.
 */
@Component({
  selector: 'app-visit-sheet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-sheet-backdrop" (click)="onCancel()"></div>
    <form class="t-sheet visit-sheet" novalidate role="dialog" aria-modal="true" aria-labelledby="visit-title" (submit)="$event.preventDefault(); onSubmit()">
      <h2 id="visit-title">{{ title() }}</h2>
      <p class="t-sheet-sub">{{ subtitle() }}</p>

      @if (mode() === 'assign') {
        <fieldset>
          <legend class="field-label">Measurement staff</legend>
          @if (!staff().length) {
            <p class="notice warn no-staff">You have no active measurement staff.</p>
          }
          <div class="staff-list" role="radiogroup">
            @for (s of staff(); track s.id) {
              <button type="button" class="staff-option" role="radio" [attr.aria-checked]="staffId() === s.id" [attr.data-staff]="s.id"
                [class.active]="staffId() === s.id" (click)="staffId.set(s.id)">
                <span class="staff-avatar" aria-hidden="true">{{ s.name.charAt(0) }}</span>
                <span class="staff-text"><strong>{{ s.name }}</strong><span>{{ s.phoneNumber }}</span></span>
                <span class="staff-check" aria-hidden="true"></span>
              </button>
            }
          </div>
          @if (error('staffId'); as e) { <p class="field-error">{{ e }}</p> }
        </fieldset>
        <label class="plan-visit">
          <input type="checkbox" class="plan-visit-toggle" [checked]="withVisit()" (change)="withVisit.set($any($event.target).checked)" />
          Schedule the visit now
        </label>
      }

      @if (mode() === 'visit' || withVisit()) {
        <div class="row-2">
          <label class="field">
            <span class="field-label">Date</span>
            <input type="date" class="visit-date" [min]="today" [max]="maxDate()" [value]="date()" (input)="date.set($any($event.target).value)" />
          </label>
          <label class="field">
            <span class="field-label">Time</span>
            <input type="time" class="visit-time" step="900" min="08:00" max="20:00" [value]="time()" (input)="time.set($any($event.target).value)" />
          </label>
        </div>
        @if (error('scheduledAt'); as e) { <p class="field-error visit-error">{{ e }}</p> }
        <p class="field-hint">Between 8 AM and 8 PM, before the delivery date ({{ dueDate() }}).</p>
      }

      <label class="field">
        <span class="field-label">Note for the visit (optional)</span>
        <textarea rows="2" class="visit-note" [maxLength]="max" [value]="note()" (input)="note.set($any($event.target).value)"
          placeholder="e.g. Call the customer before arriving"></textarea>
        @if (error('note'); as e) { <p class="field-error">{{ e }}</p> }
      </label>
      @if (serverError()) { <p class="notice error sheet-error" role="alert">{{ serverError() }}</p> }
      <div class="sheet-actions">
        <button type="button" class="btn-secondary" [disabled]="busy()" (click)="onCancel()">Cancel</button>
        <button type="submit" class="btn-primary confirm-visit" [disabled]="busy() || (mode() === 'assign' && !staff().length)">
          {{ busy() ? 'Please wait…' : confirmLabel() }}
        </button>
      </div>
    </form>
  `,
  styleUrls: ['./visit-sheet.component.scss'],
})
export class VisitSheetComponent implements OnInit {
  /** `assign`: choose staff (+ optional visit); `visit`: schedule / reschedule the visit. */
  public readonly mode = input<'assign' | 'visit'>('visit');
  public readonly dueDate = input.required<string>();
  public readonly staff = input<MeasurementStaffDto[]>([]);
  public readonly currentStaffId = input<string | null>(null);
  public readonly currentVisit = input<MeasurementVisitDto | null>(null);
  public readonly busy = input<boolean>(false);
  public readonly serverError = input<string | null>(null);
  public readonly serverFieldErrors = input<Record<string, string>>({});

  public readonly submitted = output<VisitSheetResult>();
  public readonly cancelled = output<void>();

  public readonly max = NOTE_MAX;
  public readonly today = toLocalDateString(new Date());
  public readonly staffId = signal<string | null>(null);
  public readonly withVisit = signal(true);
  public readonly date = signal('');
  public readonly time = signal('11:00');
  public readonly note = signal('');
  private readonly tried = signal(false);

  public readonly title = computed(() =>
    this.mode() === 'assign' ? (this.currentStaffId() ? 'Change measurement staff' : 'Assign measurement staff') : this.currentVisit() ? 'Reschedule visit' : 'Schedule visit'
  );
  public readonly subtitle = computed(() =>
    this.mode() === 'assign' ? 'They visit the customer and take the measurements of every item.' : 'The customer sees the visit time in their order.'
  );
  public readonly confirmLabel = computed(() => (this.mode() === 'assign' ? 'Assign' : 'Save visit'));
  public readonly maxDate = computed(() => {
    const limit = toLocalDateString(new Date(Date.now() + VISIT_MAX_DAYS_AHEAD * 86_400_000));
    return this.dueDate() < limit ? this.dueDate() : limit;
  });

  private readonly scheduledAt = computed(() => {
    const local = this.date() && this.time() ? new Date(`${this.date()}T${this.time()}:00`) : null;
    return local && !Number.isNaN(local.getTime()) ? local.toISOString() : '';
  });
  private readonly visitPlanned = computed(() => this.mode() === 'visit' || this.withVisit());
  private readonly errors = computed(() => {
    const errors = this.visitPlanned() ? visitErrors(this.scheduledAt(), new Date(), this.dueDate(), this.note()) : [];
    if (this.mode() === 'assign' && !this.staffId()) errors.push({ field: 'staffId', message: 'Choose a staff member' });
    if (!this.visitPlanned() && this.note().length > NOTE_MAX) errors.push({ field: 'note', message: `Use up to ${NOTE_MAX} characters` });
    return errors;
  });

  public ngOnInit(): void {
    this.staffId.set(this.currentStaffId() ?? (this.staff().length === 1 ? this.staff()[0].id : null));
    const visit = this.currentVisit();
    if (visit) {
      const at = new Date(visit.scheduledAt);
      this.date.set(toLocalDateString(at));
      this.time.set(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`);
      this.note.set(visit.note ?? '');
      if (this.mode() === 'assign') this.withVisit.set(false);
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
    this.submitted.emit({
      staffId: this.mode() === 'assign' ? this.staffId() : null,
      scheduledAt: this.visitPlanned() ? this.scheduledAt() : null,
      note: this.note().trim() || null,
    });
  }
}
