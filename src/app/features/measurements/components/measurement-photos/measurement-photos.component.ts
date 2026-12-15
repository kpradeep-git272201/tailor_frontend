import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { IMAGE_TYPES } from '../../../../shared/utils/image.utils';
import { MeasurementPhotoDto } from '../../models/measurement-workflow.models';

/**
 * Photos of a handwritten measurement sheet, one per page.
 * - Read-only (customer, tailor, history): thumbnails; tapping one opens it full size.
 * - Editable (the measurer): add pages with the camera or from the gallery, and per page
 *   retake (camera), replace (gallery) or remove. The page uploads the files; this only
 *   reports them.
 */
@Component({
  selector: 'app-measurement-photos',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AsyncPipe, AppIconComponent, MediaUrlPipe],
  template: `
    <div class="mp" [class.editable]="editable()">
      <div class="mp-grid">
        @for (p of photos(); track p.id; let i = $index) {
          <figure class="mp-tile" [attr.data-photo]="p.id">
            <button type="button" class="mp-thumb" [attr.aria-label]="'Open page ' + (i + 1)" (click)="viewing.set(i)">
              <img [src]="(p.url | mediaUrl | async) ?? ''" [alt]="'Measurement sheet page ' + (i + 1)" />
              <span class="mp-page">Page {{ i + 1 }}</span>
            </button>
            @if (editable()) {
              <figcaption class="mp-actions">
                <label class="mp-act retake-btn" [class.disabled]="busy()">
                  <app-icon name="camera" [size]="14" /> Retake
                  <input type="file" class="mp-retake-input" [attr.accept]="accept" capture="environment" [disabled]="busy()" (change)="onReplace(i, $event)" />
                </label>
                <label class="mp-act replace-btn" [class.disabled]="busy()">
                  <app-icon name="grid" [size]="14" /> Replace
                  <input type="file" class="mp-replace-input" [attr.accept]="accept" [disabled]="busy()" (change)="onReplace(i, $event)" />
                </label>
                <button type="button" class="mp-act remove-btn" [disabled]="busy()" [attr.aria-label]="'Remove page ' + (i + 1)" (click)="removed.emit(i)">
                  <app-icon name="trash" [size]="14" />
                </button>
              </figcaption>
            }
          </figure>
        }
        @if (uploading()) {
          <div class="mp-tile mp-uploading" role="status" aria-label="Uploading photo"><span class="spinner" aria-hidden="true"></span></div>
        }
      </div>

      @if (editable() && !full()) {
        <div class="mp-add">
          <label class="pick-btn mp-camera-btn" [class.disabled]="busy()">
            <app-icon name="camera" [size]="16" /> {{ photos().length ? 'Add page (camera)' : 'Take photo' }}
            <input type="file" class="mp-camera-input" [attr.accept]="accept" capture="environment" [disabled]="busy()" (change)="onAdd($event)" />
          </label>
          <label class="pick-btn mp-gallery-btn" [class.disabled]="busy()">
            <app-icon name="grid" [size]="16" /> Upload from gallery
            <input type="file" class="mp-gallery-input" [attr.accept]="accept" multiple [disabled]="busy()" (change)="onAdd($event)" />
          </label>
        </div>
      }
      @if (editable()) {
        <p class="mp-hint">{{ photos().length }}/{{ max() }} pages · JPG, PNG or WebP. Keep the whole sheet in frame and the writing sharp.</p>
      }
    </div>

    @if (viewing() !== null && photos()[viewing()!]; as p) {
      <div class="mp-viewer" role="dialog" aria-modal="true" [attr.aria-label]="'Measurement sheet page ' + (viewing()! + 1)" (click)="viewing.set(null)">
        <img [src]="(p.url | mediaUrl | async) ?? ''" [alt]="'Measurement sheet page ' + (viewing()! + 1)" (click)="$event.stopPropagation()" />
        <div class="mp-viewer-bar" (click)="$event.stopPropagation()">
          <button type="button" class="mp-nav" [disabled]="viewing() === 0" (click)="viewing.set(viewing()! - 1)" aria-label="Previous page"><app-icon name="back" [size]="18" /></button>
          <span>Page {{ viewing()! + 1 }} of {{ photos().length }}</span>
          <button type="button" class="mp-nav mp-next" [disabled]="viewing() === photos().length - 1" (click)="viewing.set(viewing()! + 1)" aria-label="Next page">
            <app-icon name="back" [size]="18" />
          </button>
          <button type="button" class="mp-close" (click)="viewing.set(null)">Close</button>
        </div>
      </div>
    }
  `,
  styleUrls: ['./measurement-photos.component.scss'],
})
export class MeasurementPhotosComponent {
  public readonly photos = input<readonly MeasurementPhotoDto[]>([]);
  public readonly editable = input(false);
  public readonly busy = input(false);
  /** An upload is running (a placeholder tile is shown). */
  public readonly uploading = input(false);
  public readonly max = input(6);

  public readonly added = output<File[]>();
  public readonly replaced = output<{ index: number; file: File }>();
  public readonly removed = output<number>();

  public readonly viewing = signal<number | null>(null);
  public readonly full = computed(() => this.photos().length >= this.max());
  public readonly accept = IMAGE_TYPES.join(',');

  public onAdd(event: Event): void {
    const files = take(event);
    if (files.length) this.added.emit(files);
  }

  public onReplace(index: number, event: Event): void {
    const [file] = take(event);
    if (file) this.replaced.emit({ index, file });
  }
}

/** The chosen files; the input is cleared so choosing the same file again fires again. */
function take(event: Event): File[] {
  const el = event.target as HTMLInputElement;
  const files = [...(el.files ?? [])];
  el.value = '';
  return files;
}
