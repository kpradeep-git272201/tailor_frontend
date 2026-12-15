import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { MeasurementField } from '../../../customer/models/account.models';
import { GuideMark, GuideView, MeasurementGuideConfig, guideMark } from '../../models/measurement-guide.models';
import { isChoiceField } from '../../utils/measurement-workflow.utils';

/**
 * Visual measurement guide beside the measurement form: the article's body figure (front /
 * back), the selected field highlighted, and the field's instruction. Fields can be picked
 * here or by focusing them in the form. Points whose value is entered (`doneFields`) are marked
 * as measured, so the measurer can confirm each point while filling the form. Optional: without
 * a config it shows nothing, and it never blocks submitting.
 */
@Component({
  selector: 'app-measurement-guide',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (figure(); as f) {
      <section class="mg" aria-labelledby="mg-title">
        <div class="mg-head">
          <h3 id="mg-title">Measurement guide</h3>
          @if (views().length > 1) {
            <div class="mg-views" role="radiogroup" aria-label="View">
              @for (v of views(); track v) {
                <button type="button" role="radio" class="mg-view-btn" [class.active]="view() === v" [attr.aria-checked]="view() === v"
                  [attr.data-view]="v" (click)="manualView.set(v)">{{ v === 'front' ? 'Front' : 'Back' }}</button>
              }
            </div>
          }
        </div>

        <svg class="mg-figure" [attr.viewBox]="f.viewBox" role="img" [attr.aria-label]="ariaLabel()">
          @if (figureView(); as fv) {
            @if (fv.head) { <circle class="mg-body" [attr.cx]="fv.head.cx" [attr.cy]="fv.head.cy" [attr.r]="fv.head.r" /> }
            <path class="mg-body" [attr.d]="fv.outline" />
            @for (d of fv.details; track d) { <path class="mg-detail" [attr.d]="d" /> }
          }
          @for (m of visibleMarks(); track m.id) {
            @if (m.mark.shape === 'loop') {
              <ellipse class="mg-mark" [class.active]="m.id === selectedId()" [class.done]="isDone(m.id)" [attr.data-mark]="m.id"
                [attr.cx]="m.mark.cx" [attr.cy]="m.mark.cy" [attr.rx]="m.mark.rx" [attr.ry]="m.mark.ry" (click)="onPick(m.id)" />
            } @else {
              <line class="mg-mark" [class.active]="m.id === selectedId()" [class.done]="isDone(m.id)" [attr.data-mark]="m.id"
                [attr.x1]="m.mark.x1" [attr.y1]="m.mark.y1" [attr.x2]="m.mark.x2" [attr.y2]="m.mark.y2" (click)="onPick(m.id)" />
            }
          }
        </svg>

        @if (selectedField(); as sf) {
          <p class="mg-tip" aria-live="polite">
            <strong>{{ sf.label }}</strong>
            @if (!selectedMark()) { <em> · no illustration</em> }
            <span>{{ sf.hint }}</span>
          </p>
        } @else {
          <p class="mg-tip muted">Tap a field below or in the form to see where to measure.</p>
        }

        @if (doneFields()?.length) {
          <p class="mg-progress" aria-live="polite">{{ doneCount() }} of {{ numberFields().length }} points measured</p>
        }
        <div class="mg-chips" role="listbox" aria-label="Measurements">
          @for (fd of numberFields(); track fd.id) {
            <button type="button" class="mg-chip" role="option" [class.active]="fd.id === selectedId()" [class.done]="isDone(fd.id)" [attr.aria-selected]="fd.id === selectedId()"
              [attr.data-guide-field]="fd.id" (click)="onPick(fd.id)">@if (isDone(fd.id)) {<span class="mg-check" aria-label="measured">✓ </span>}{{ fd.label }}</button>
          }
        </div>
      </section>
    }
  `,
  styleUrls: ['./measurement-guide.component.scss'],
})
export class MeasurementGuideComponent {
  public readonly config = input<MeasurementGuideConfig | null>(null);
  public readonly articleId = input.required<string>();
  public readonly fields = input.required<readonly MeasurementField[]>();
  /** The field focused in the form. */
  public readonly activeField = input<string | null>(null);
  /** Fields that already have a value (marked as measured); null for a read-only guide. */
  public readonly doneFields = input<readonly string[] | null>(null);

  public readonly fieldSelected = output<string>();

  private readonly picked = signal<string | null>(null);
  public readonly manualView = signal<GuideView | null>(null);

  public readonly numberFields = computed(() => this.fields().filter((f) => !isChoiceField(f)));
  public readonly selectedId = computed(() => this.picked() ?? this.numberFields()[0]?.id ?? null);
  public readonly selectedField = computed(() => this.fields().find((f) => f.id === this.selectedId()) ?? null);
  public readonly selectedMark = computed(() => (this.selectedId() ? guideMark(this.config(), this.articleId(), this.selectedId()!) : null));

  private readonly marks = computed(() =>
    this.numberFields()
      .map((f) => ({ id: f.id, mark: guideMark(this.config(), this.articleId(), f.id) }))
      .filter((m): m is { id: string; mark: GuideMark } => !!m.mark)
  );
  /** The figure of the selected field (or of most fields). */
  private readonly figureId = computed(() => this.selectedMark()?.figure ?? mostCommon(this.marks().map((m) => m.mark.figure)));
  public readonly figure = computed(() => (this.figureId() ? (this.config()?.figures[this.figureId()!] ?? null) : null));
  public readonly views = computed(() => Object.keys(this.figure()?.views ?? {}) as GuideView[]);
  public readonly view = computed<GuideView>(() => {
    const views = this.views();
    const wanted = this.manualView() ?? this.selectedMark()?.view ?? 'front';
    return views.includes(wanted) ? wanted : (views[0] ?? 'front');
  });
  public readonly figureView = computed(() => this.figure()?.views[this.view()] ?? null);
  public readonly visibleMarks = computed(() => this.marks().filter((m) => m.mark.figure === this.figureId() && m.mark.view === this.view()));
  public readonly doneCount = computed(() => this.numberFields().filter((f) => this.isDone(f.id)).length);
  public readonly ariaLabel = computed(() => `${this.figure()?.label ?? 'Body'} figure, ${this.view()} view${this.selectedField() ? `, ${this.selectedField()!.label} highlighted` : ''}`);

  constructor() {
    // Focusing a field in the form selects it here (and shows the view it is measured on).
    effect(() => {
      const id = this.activeField();
      if (id && this.numberFields().some((f) => f.id === id)) {
        this.picked.set(id);
        this.manualView.set(null);
      }
    });
  }

  public isDone(id: string): boolean {
    return !!this.doneFields()?.includes(id);
  }

  public onPick(id: string): void {
    this.picked.set(id);
    this.manualView.set(null);
    this.fieldSelected.emit(id);
  }
}

function mostCommon(values: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
