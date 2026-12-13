import { Component, input, output } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { IMAGE_TYPES } from '../../../../shared/utils/image.utils';

/**
 * One photo slot of the tailor profile (profile picture = circle, shop logo = square):
 * preview, choose from the gallery or take a photo, replace and remove. The page uploads
 * the chosen file; this only reports it.
 */
@Component({
  selector: 'app-image-field',
  standalone: true,
  imports: [AsyncPipe, AppIconComponent, MediaUrlPipe],
  template: `
    <div class="image-field" [class.circle]="shape() === 'circle'" [attr.data-slot]="slot()">
      <div class="preview" [class.empty]="!url()">
        @if (url()) {
          <img [src]="(url() | mediaUrl | async) ?? ''" [alt]="label()" />
        } @else {
          <app-icon [name]="shape() === 'circle' ? 'user' : 'scissors'" [size]="30" />
        }
        @if (busy()) {
          <span class="busy" role="status" aria-label="Uploading"><span class="spinner" aria-hidden="true"></span></span>
        }
      </div>
      <div class="actions">
        <span class="label">{{ label() }} @if (!required()) { <em>(optional)</em> }</span>
        <span class="hint">{{ hint() }}</span>
        <div class="buttons">
          <label class="pick-btn gallery-btn" [class.disabled]="busy()">
            <app-icon name="grid" [size]="16" /> {{ url() ? 'Replace' : 'Gallery' }}
            <input type="file" class="gallery-input" [attr.accept]="accept" [disabled]="busy()" (change)="onFile($event)" />
          </label>
          <label class="pick-btn camera-btn" [class.disabled]="busy()">
            <app-icon name="camera" [size]="16" /> Camera
            <input type="file" class="camera-input" [attr.accept]="accept" [attr.capture]="shape() === 'circle' ? 'user' : 'environment'" [disabled]="busy()" (change)="onFile($event)" />
          </label>
          @if (url() && !busy()) {
            <button type="button" class="pick-btn remove-btn" (click)="removed.emit()"><app-icon name="trash" [size]="16" /> Remove</button>
          }
        </div>
      </div>
    </div>
    @if (error()) {
      <p class="field-error image-error" role="alert">{{ error() }}</p>
    }
  `,
  styleUrls: ['./image-field.component.scss'],
})
export class ImageFieldComponent {
  public readonly slot = input.required<string>();
  public readonly label = input.required<string>();
  public readonly hint = input<string>('');
  public readonly shape = input<'circle' | 'square'>('square');
  public readonly url = input<string | null>(null);
  public readonly busy = input<boolean>(false);
  public readonly error = input<string | null>(null);
  public readonly required = input<boolean>(false);
  public readonly picked = output<File>();
  public readonly removed = output<void>();

  public readonly accept = IMAGE_TYPES.join(',');

  public onFile(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = ''; // choosing the same file again fires change again
    if (file) this.picked.emit(file);
  }
}
