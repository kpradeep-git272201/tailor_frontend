import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { combineLatest, merge, take } from 'rxjs';
import { MeasurementField, MeasurementTemplate, MeasurementUnit } from '../../../../core/models/account.models';
import { MeasurementService, MeasurementValidationError } from '../../../../core/services/measurement.service';
import { MEASUREMENT_UNIT_LABEL, convertMeasurement, fieldRange, measurementErrors } from '../../../../core/utils/account.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

type ValuesGroup = FormGroup<Record<string, FormControl<number | null>>>;

/**
 * Add / edit measurements — /account/measurements/new?article=<articleId> and
 * /account/measurements/:id (signed-in users).
 *
 * The fields, hints and allowed ranges come from the article's template; the
 * unit can be switched between inches and centimetres (values are converted).
 */
@Component({
  selector: 'app-measurement-form',
  templateUrl: './measurement-form.page.html',
  styleUrls: ['./measurement-form.page.scss'],
  standalone: true,
  imports: [IonContent, ReactiveFormsModule, AppIconComponent],
})
export class MeasurementFormPage implements OnInit {
  private readonly service = inject(MeasurementService);
  private readonly route = inject(ActivatedRoute);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  public readonly state = signal<'loading' | 'ready' | 'error' | 'not_found'>('loading');
  public readonly template = signal<MeasurementTemplate | null>(null);
  public readonly editingId = signal<string | null>(null);
  public readonly unit = signal<MeasurementUnit>('in');
  public readonly submitted = signal(false);
  public readonly saving = signal(false);
  public readonly saveError = signal<string | null>(null);

  public readonly nameControl = new FormControl('', { nonNullable: true });
  public readonly notesControl = new FormControl('', { nonNullable: true });
  public values: ValuesGroup = new FormGroup({});
  private readonly tick = signal(0);

  public readonly unitLabel = computed(() => MEASUREMENT_UNIT_LABEL[this.unit()]);
  public readonly errors = computed(() => {
    this.tick();
    const t = this.template();
    return t ? measurementErrors(t, this.input()) : {};
  });

  public ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    const articleId = this.route.snapshot.queryParamMap.get('article');
    combineLatest([this.service.getTemplates(), this.service.getMeasurements()])
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(([templates, saved]) => {
        if (!templates) {
          this.state.set('error');
          return;
        }
        const existing = id ? saved.find((m) => m.id === id) : undefined;
        const template = templates.find((t) => t.articleId === (existing?.articleId ?? articleId));
        if ((id && !existing) || !template) {
          this.state.set('not_found');
          return;
        }
        this.template.set(template);
        this.values = new FormGroup(
          Object.fromEntries(template.fields.map((f) => [f.id, new FormControl<number | null>(existing?.values[f.id] ?? null)]))
        );
        if (existing) {
          this.editingId.set(existing.id);
          this.unit.set(existing.unit);
          this.nameControl.setValue(existing.name);
          this.notesControl.setValue(existing.notes);
        } else {
          this.nameControl.setValue(saved.some((m) => m.articleId === template.articleId) ? '' : 'Me');
        }
        merge(this.values.valueChanges, this.nameControl.valueChanges, this.notesControl.valueChanges)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(() => this.tick.update((n) => n + 1));
        this.tick.update((n) => n + 1);
        this.state.set('ready');
      });
  }

  public range(field: MeasurementField): string {
    const { min, max } = fieldRange(field, this.unit());
    return `${min}–${max} ${this.unitLabel()}`;
  }

  public error(key: string): string | null {
    const touched = key === 'name' ? this.nameControl.touched : key === 'notes' ? this.notesControl.touched : this.values.controls[key]?.touched;
    return this.submitted() || touched ? (this.errors()[key] ?? null) : null;
  }

  /** Switches the unit and converts the values already entered. */
  public onSelectUnit(unit: MeasurementUnit): void {
    const from = this.unit();
    if (unit === from) return;
    for (const control of Object.values(this.values.controls)) {
      const v = control.value;
      if (typeof v === 'number' && Number.isFinite(v)) control.setValue(convertMeasurement(v, from, unit));
    }
    this.unit.set(unit);
    this.tick.update((n) => n + 1);
  }

  public onSave(): void {
    const template = this.template();
    if (!template || this.saving()) return;
    this.submitted.set(true);
    this.saveError.set(null);
    if (Object.keys(this.errors()).length) return;
    this.saving.set(true);
    this.service.saveMeasurement(this.input(), this.editingId() ?? undefined).subscribe({
      next: () => {
        this.saving.set(false);
        this.leave();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.saveError.set(err instanceof MeasurementValidationError ? err.message : 'Your measurements could not be saved.');
      },
    });
  }

  public onBack(): void {
    this.leave();
  }

  private input() {
    return {
      articleId: this.template()?.articleId ?? '',
      name: this.nameControl.value,
      unit: this.unit(),
      values: this.values.getRawValue(),
      notes: this.notesControl.value,
    };
  }

  private leave(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account/measurements');
  }
}
