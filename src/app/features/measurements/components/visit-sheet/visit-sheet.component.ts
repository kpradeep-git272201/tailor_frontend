import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, input, output, signal } from '@angular/core';
import { MeasurementStaffDto, MeasurementVisitDto, PartnerCompanyDto } from '../../models/measurement-workflow.models';
import { toLocalDateString } from '../../../../shared/utils/date.utils';
import { NOTE_MAX, VISIT_MAX_DAYS_AHEAD, visitErrors } from '../../utils/measurement-workflow.utils';
import { visitClash } from '../../utils/staff-management.utils';
import { DatePipe } from '@angular/common';

/** The "measure myself" option of the assign sheet. */
export const SELF_COLLECTOR = '__self__';

/**
 * What the sheet sends: the staff member (assign mode; `self` when the tailor measures),
 * the company (partner mode), the visit time and a note.
 */
export interface VisitSheetResult {
  staffId: string | null;
  self: boolean;
  partnerCompanyId: string | null;
  scheduledAt: string | null;
  note: string | null;
}

/**
 * Bottom sheet to choose who measures and when:
 * - `assign`: a staff member — or, with `allowSelf`, the tailor — with an optional first visit
 *   (the tailor, and a partner admin assigning company staff);
 * - `partner`: a third-party measurement company, with a preferred visit time (the tailor);
 * - `visit`: schedule / reschedule the visit (the tailor and the staff member).
 */
@Component({
  selector: 'app-visit-sheet',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-sheet-backdrop" (click)="onCancel()"></div>
    <form class="t-sheet visit-sheet" novalidate role="dialog" aria-modal="true" aria-labelledby="visit-title" (submit)="$event.preventDefault(); onSubmit()">
      <h2 id="visit-title">{{ title() }}</h2>
      <p class="t-sheet-sub">{{ subtitle() }}</p>

      @if (mode() === 'partner') {
        <fieldset>
          <legend class="field-label">Measurement company</legend>
          @if (!partners().length) {
            <p class="notice warn no-staff">No measurement company is available right now.</p>
          }
          <div class="staff-list" role="radiogroup">
            @for (p of partners(); track p.id) {
              <button type="button" class="staff-option" role="radio" [attr.aria-checked]="partnerId() === p.id" [attr.data-partner]="p.id"
                [class.active]="partnerId() === p.id" (click)="partnerId.set(p.id)">
                <span class="staff-avatar" aria-hidden="true">{{ p.name.charAt(0) }}</span>
                <span class="staff-text"><strong>{{ p.name }}</strong><span>{{ p.serviceAreas.join(', ') }}</span></span>
                <span class="staff-check" aria-hidden="true"></span>
              </button>
            }
          </div>
          @if (error('partnerCompanyId'); as e) { <p class="field-error">{{ e }}</p> }
        </fieldset>
        <label class="plan-visit">
          <input type="checkbox" class="plan-visit-toggle" [checked]="withVisit()" (change)="withVisit.set($any($event.target).checked)" />
          Suggest a visit time
        </label>
      }

      @if (mode() === 'assign') {
        <fieldset>
          <legend class="field-label">{{ staffLabel() }}</legend>
          @if (!staff().length && !allowSelf()) {
            <p class="notice warn no-staff">You have no active measurement staff.</p>
          }
          <div class="staff-list" role="radiogroup">
            @if (allowSelf()) {
              <button type="button" class="staff-option self-option" role="radio" [attr.aria-checked]="staffId() === self" data-staff="self"
                [class.active]="staffId() === self" (click)="staffId.set(self)">
                <span class="staff-avatar" aria-hidden="true">✂</span>
                <span class="staff-text"><strong>I'll measure myself</strong><span>You take the measurements and submit them</span></span>
                <span class="staff-check" aria-hidden="true"></span>
              </button>
            }
            @for (s of staff(); track s.id) {
              <button type="button" class="staff-option" role="radio" [attr.aria-checked]="staffId() === s.id" [attr.data-staff]="s.id"
                [class.active]="staffId() === s.id" (click)="staffId.set(s.id)">
                <span class="staff-avatar" aria-hidden="true">{{ s.name.charAt(0) }}</span>
                <span class="staff-text">
                  <strong>{{ s.name }}</strong>
                  <span>{{ s.phoneNumber }}</span>
                  @if (s.availability; as av) {
                    <span class="staff-availability" [class.free]="!av.openJobs" [attr.data-availability]="s.id">
                      {{ av.openJobs ? av.openJobs + (av.openJobs === 1 ? ' open job' : ' open jobs') : 'Available — no open jobs' }}{{ av.upcomingVisits.length ? ' · next visit ' + (av.upcomingVisits[0] | date: 'EEE d MMM, h:mm a') : '' }}
                    </span>
                  }
                </span>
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
        @if (clash(); as c) { <p class="notice warn visit-clash">{{ selectedStaffName() }} already has a visit at {{ c | date: 'EEE d MMM, h:mm a' }}. Pick another time or staff member.</p> }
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
        <button type="submit" class="btn-primary confirm-visit"
          [disabled]="busy() || (mode() === 'assign' && !staff().length && !allowSelf()) || (mode() === 'partner' && !partners().length)">
          {{ busy() ? 'Please wait…' : confirmLabel() }}
        </button>
      </div>
    </form>
  `,
  styleUrls: ['./visit-sheet.component.scss'],
})
export class VisitSheetComponent implements OnInit {
  /** `assign`: choose who measures (+ optional visit); `partner`: choose a company; `visit`: schedule / reschedule the visit. */
  public readonly mode = input<'assign' | 'visit' | 'partner'>('visit');
  public readonly dueDate = input.required<string>();
  public readonly staff = input<MeasurementStaffDto[]>([]);
  public readonly currentStaffId = input<string | null>(null);
  /** Offer "I'll measure myself" (the tailor). */
  public readonly allowSelf = input<boolean>(false);
  /** The tailor measures now (preselects the self option). */
  public readonly currentIsSelf = input<boolean>(false);
  public readonly staffLabel = input<string>('Who takes the measurements');
  public readonly partners = input<PartnerCompanyDto[]>([]);
  public readonly currentVisit = input<MeasurementVisitDto | null>(null);
  public readonly busy = input<boolean>(false);
  public readonly serverError = input<string | null>(null);
  public readonly serverFieldErrors = input<Record<string, string>>({});

  public readonly submitted = output<VisitSheetResult>();
  public readonly cancelled = output<void>();

  public readonly max = NOTE_MAX;
  public readonly today = toLocalDateString(new Date());
  public readonly self = SELF_COLLECTOR;
  public readonly staffId = signal<string | null>(null);
  public readonly partnerId = signal<string | null>(null);
  public readonly withVisit = signal(true);
  public readonly date = signal('');
  public readonly time = signal('11:00');
  public readonly note = signal('');
  private readonly tried = signal(false);

  public readonly title = computed(() => {
    if (this.mode() === 'partner') return 'Request a measurement company';
    if (this.mode() === 'assign') return this.currentStaffId() || this.currentIsSelf() ? 'Change who measures' : 'Assign measurement job';
    return this.currentVisit() ? 'Reschedule visit' : 'Schedule visit';
  });
  public readonly subtitle = computed(() => {
    if (this.mode() === 'partner') return 'The company accepts the request and sends one of its staff. You stay responsible for the order.';
    if (this.mode() === 'assign') return 'They visit the customer and take the measurements of every item.';
    return 'The customer sees the visit time in their order.';
  });
  public readonly confirmLabel = computed(() => (this.mode() === 'assign' ? 'Assign' : this.mode() === 'partner' ? 'Send request' : 'Save visit'));
  public readonly maxDate = computed(() => {
    const limit = toLocalDateString(new Date(Date.now() + VISIT_MAX_DAYS_AHEAD * 86_400_000));
    return this.dueDate() < limit ? this.dueDate() : limit;
  });

  private readonly scheduledAt = computed(() => {
    const local = this.date() && this.time() ? new Date(`${this.date()}T${this.time()}:00`) : null;
    return local && !Number.isNaN(local.getTime()) ? local.toISOString() : '';
  });
  private readonly visitPlanned = computed(() => this.mode() === 'visit' || this.withVisit());
  private readonly selectedStaff = computed(() => this.staff().find((x) => x.id === this.staffId()) ?? null);
  public readonly selectedStaffName = computed(() => this.selectedStaff()?.name ?? '');
  /** A visit of the chosen staff member close to the chosen time (a warning, not a block). */
  public readonly clash = computed(() => (this.mode() === 'assign' && this.visitPlanned() ? visitClash(this.selectedStaff()?.availability, this.scheduledAt()) : null));
  private readonly errors = computed(() => {
    const errors = this.visitPlanned() ? visitErrors(this.scheduledAt(), new Date(), this.dueDate(), this.note()) : [];
    if (this.mode() === 'assign' && !this.staffId()) errors.push({ field: 'staffId', message: 'Choose who takes the measurements' });
    if (this.mode() === 'partner' && !this.partnerId()) errors.push({ field: 'partnerCompanyId', message: 'Choose a measurement company' });
    if (!this.visitPlanned() && this.note().length > NOTE_MAX) errors.push({ field: 'note', message: `Use up to ${NOTE_MAX} characters` });
    return errors;
  });

  public ngOnInit(): void {
    this.staffId.set(
      this.currentIsSelf() ? SELF_COLLECTOR : (this.currentStaffId() ?? (this.staff().length === 1 && !this.allowSelf() ? this.staff()[0].id : null))
    );
    this.partnerId.set(this.partners().length === 1 ? this.partners()[0].id : null);
    if (this.mode() === 'partner') this.withVisit.set(false);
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
    const self = this.mode() === 'assign' && this.staffId() === SELF_COLLECTOR;
    this.submitted.emit({
      staffId: this.mode() === 'assign' && !self ? this.staffId() : null,
      self,
      partnerCompanyId: this.mode() === 'partner' ? this.partnerId() : null,
      scheduledAt: this.visitPlanned() ? this.scheduledAt() : null,
      note: this.note().trim() || null,
    });
  }
}
