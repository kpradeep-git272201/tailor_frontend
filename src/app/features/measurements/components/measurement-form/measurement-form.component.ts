import { ChangeDetectionStrategy, Component, OnInit, computed, input, output, signal } from '@angular/core';
import { MeasurementField, MeasurementTemplate, MeasurementUnit } from '../../../customer/models/account.models';
import { MEASUREMENT_UNIT_LABEL, convertMeasurement, fieldRange } from '../../../customer/utils/account.utils';
import { OrderMeasurementRecordDto, SaveMeasurementsRequest } from '../../models/measurement-workflow.models';
import { NOTE_MAX, groupFields, isChoiceField, recordInputErrors } from '../../utils/measurement-workflow.utils';

/**
 * The measurement form of one article, built from its template: unit switch, fields
 * grouped by section (numbers and choices), required marks, ranges, notes, and
 * Save draft / Submit. Adding an article only needs a template — no code.
 */
@Component({
  selector: 'app-measurement-form',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './measurement-form.component.html',
  styleUrls: ['./measurement-form.component.scss'],
})
export class MeasurementFormComponent implements OnInit {
  public readonly template = input.required<MeasurementTemplate>();
  /** A draft (or the version being corrected) to start from. */
  public readonly initial = input<Pick<OrderMeasurementRecordDto, 'unit' | 'values' | 'choices' | 'notes'> | null>(null);
  /** Values the customer said are right, shown next to the fields. */
  public readonly suggested = input<Record<string, number> | null>(null);
  public readonly suggestedUnit = input<MeasurementUnit>('in');
  public readonly busy = input<boolean>(false);
  public readonly serverFieldErrors = input<Record<string, string>>({});
  public readonly submitLabel = input<string>('Submit for approval');
  /** Show the measurement fields (off when only photos of the written sheet are sent: notes and actions remain). */
  public readonly showFields = input<boolean>(true);
  /** Required fields must be filled to submit (off when the sheet photos carry the values). */
  public readonly requireValues = input<boolean>(true);

  public readonly draftSaved = output<SaveMeasurementsRequest>();
  public readonly submitted = output<SaveMeasurementsRequest>();
  /** A number field got focus (the visual guide highlights it). */
  public readonly fieldFocused = output<string>();
  /** The fields that have a value (the guide marks those points as measured). */
  public readonly filledChanged = output<string[]>();

  public readonly units: MeasurementUnit[] = ['in', 'cm'];
  public readonly unitLabel = MEASUREMENT_UNIT_LABEL;
  public readonly noteMax = NOTE_MAX;
  public readonly unit = signal<MeasurementUnit>('in');
  public readonly values = signal<Record<string, number | null>>({});
  public readonly choices = signal<Record<string, string | null>>({});
  public readonly notes = signal('');
  private readonly tried = signal<'draft' | 'submit' | null>(null);

  public readonly groups = computed(() => groupFields(this.template().fields));
  public readonly requiredCount = computed(() => this.template().fields.filter((f) => f.required).length);
  public readonly filledRequired = computed(
    () => this.template().fields.filter((f) => f.required && (isChoiceField(f) ? !!this.choices()[f.id] : this.values()[f.id] != null)).length
  );

  private readonly request = computed<SaveMeasurementsRequest>(() => ({
    unit: this.unit(),
    values: this.values(),
    choices: this.choices(),
    notes: this.notes().trim(),
  }));
  private readonly submitErrors = computed(() => (this.requireValues() ? recordInputErrors(this.template(), this.request()) : this.draftErrors()));
  private readonly draftErrors = computed(() =>
    recordInputErrors({ ...this.template(), fields: this.template().fields.map((f) => ({ ...f, required: false })) }, this.request())
  );

  public ngOnInit(): void {
    const start = this.initial();
    if (start) {
      this.unit.set(start.unit);
      this.values.set({ ...start.values });
      this.choices.set({ ...start.choices });
      this.notes.set(start.notes ?? '');
    }
    this.emitFilled();
  }

  public isChoice(f: MeasurementField): boolean {
    return isChoiceField(f);
  }

  public range(f: MeasurementField): string {
    const r = fieldRange(f, this.unit());
    return `${r.min}–${r.max} ${MEASUREMENT_UNIT_LABEL[this.unit()]}`;
  }

  public placeholder(f: MeasurementField): string {
    const p = Number(f.placeholder);
    if (!f.placeholder || !Number.isFinite(p)) return f.placeholder ?? '';
    return String(convertMeasurement(p, 'in', this.unit()));
  }

  /** The customer's suggested value for the field, in the form's unit. */
  public suggestion(f: MeasurementField): string | null {
    const v = this.suggested()?.[f.id];
    return v === undefined ? null : `${convertMeasurement(v, this.suggestedUnit(), this.unit())} ${MEASUREMENT_UNIT_LABEL[this.unit()]}`;
  }

  public error(id: string): string | null {
    const tried = this.tried();
    const local = tried === 'submit' ? this.submitErrors()[id] : tried === 'draft' ? this.draftErrors()[id] : undefined;
    return local ?? this.serverFieldErrors()[id] ?? this.serverFieldErrors()[`values.${id}`] ?? null;
  }

  /** Switching the unit converts the values entered so far. */
  public onUnit(unit: MeasurementUnit): void {
    if (unit === this.unit()) return;
    const from = this.unit();
    this.values.update((v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x == null ? null : convertMeasurement(x, from, unit)])));
    this.unit.set(unit);
  }

  public onValue(id: string, raw: string): void {
    const n = raw.trim() === '' ? null : Number(raw);
    this.values.update((v) => ({ ...v, [id]: n === null || Number.isNaN(n) ? null : n }));
    this.emitFilled();
  }

  public onChoice(id: string, option: string): void {
    this.choices.update((c) => ({ ...c, [id]: c[id] === option ? null : option }));
    this.emitFilled();
  }

  private emitFilled(): void {
    this.filledChanged.emit([...Object.entries(this.values()), ...Object.entries(this.choices())].filter(([, v]) => v != null && v !== '').map(([k]) => k));
  }

  public onDraft(): void {
    this.tried.set('draft');
    if (Object.keys(this.draftErrors()).length || this.busy()) return;
    this.draftSaved.emit(this.request());
  }

  public onSubmit(): void {
    this.tried.set('submit');
    if (Object.keys(this.submitErrors()).length || this.busy()) {
      queueMicrotask(() => document.querySelector<HTMLElement>('app-measurement-form [aria-invalid="true"]')?.focus());
      return;
    }
    this.submitted.emit(this.request());
  }
}
