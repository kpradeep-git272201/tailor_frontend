import { Component, ElementRef, HostListener, afterNextRender, computed, inject, input, output, signal } from '@angular/core';

/**
 * Confirmation dialog for actions that cannot be undone (logout, deleting an
 * address, measurements or the account). Render it with `@if` when needed.
 *
 * - `confirmText`: when set, the user must type it (e.g. "DELETE") to enable the confirm button.
 * - Escape or the backdrop cancels; focus starts on Cancel (or the text field).
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    <div class="dialog-backdrop" (click)="onCancel()"></div>
    <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-message">
      <h2 class="dialog-title" id="confirm-dialog-title">{{ title() }}</h2>
      <p class="dialog-message" id="confirm-dialog-message">{{ message() }}</p>
      @if (confirmText()) {
        <label class="dialog-field">
          <span>Type <strong>{{ confirmText() }}</strong> to confirm</span>
          <input type="text" autocomplete="off" autocapitalize="characters" [value]="typed()" (input)="onType($event)" />
        </label>
      }
      <div class="dialog-actions">
        <button type="button" class="dialog-btn cancel" (click)="onCancel()" [disabled]="busy()">{{ cancelLabel() }}</button>
        <button type="button" class="dialog-btn confirm" [class.danger]="danger()" (click)="onConfirm()" [disabled]="!canConfirm()">
          {{ busy() ? 'Please wait…' : confirmLabel() }}
        </button>
      </div>
    </div>
  `,
  styleUrls: ['./confirm-dialog.component.scss'],
})
export class ConfirmDialogComponent {
  private readonly host = inject(ElementRef<HTMLElement>);

  public readonly title = input.required<string>();
  public readonly message = input<string>('');
  public readonly confirmLabel = input<string>('Confirm');
  public readonly cancelLabel = input<string>('Cancel');
  public readonly danger = input<boolean>(false);
  public readonly confirmText = input<string | null>(null);
  public readonly busy = input<boolean>(false);

  public readonly confirmed = output<void>();
  public readonly cancelled = output<void>();

  public readonly typed = signal('');
  public readonly canConfirm = computed(
    () => !this.busy() && (!this.confirmText() || this.typed().trim().toUpperCase() === this.confirmText()!.toUpperCase())
  );

  constructor() {
    afterNextRender(() => {
      const el: HTMLElement = this.host.nativeElement;
      (el.querySelector<HTMLElement>('.dialog-field input') ?? el.querySelector<HTMLElement>('.dialog-btn.cancel'))?.focus();
    });
  }

  @HostListener('document:keydown.escape')
  public onEscape(): void {
    this.onCancel();
  }

  public onType(event: Event): void {
    this.typed.set((event.target as HTMLInputElement).value);
  }

  public onConfirm(): void {
    if (this.canConfirm()) this.confirmed.emit();
  }

  public onCancel(): void {
    if (!this.busy()) this.cancelled.emit();
  }
}
