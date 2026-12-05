import { describe, it, expect, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmDialogComponent } from './confirm-dialog.component';

describe('ConfirmDialogComponent', () => {
  let fixture: ComponentFixture<ConfirmDialogComponent>;
  let confirmed: ReturnType<typeof vi.fn<() => void>>;
  let cancelled: ReturnType<typeof vi.fn<() => void>>;

  async function open(inputs: Record<string, unknown>) {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [ConfirmDialogComponent] }).compileComponents();
    fixture = TestBed.createComponent(ConfirmDialogComponent);
    fixture.componentRef.setInput('title', 'Log out?');
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    confirmed = vi.fn<() => void>();
    cancelled = vi.fn<() => void>();
    fixture.componentInstance.confirmed.subscribe(() => confirmed());
    fixture.componentInstance.cancelled.subscribe(() => cancelled());
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const btn = (sel: string) => el().querySelector(sel) as HTMLButtonElement;

  it('should show the texts and emit on confirm and cancel', async () => {
    await open({ message: 'You will need to sign in again.', confirmLabel: 'Log out' });
    expect(el().querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(el().querySelector('.dialog-message')!.textContent).toContain('sign in again');
    expect(btn('.dialog-btn.confirm').textContent!.trim()).toBe('Log out');
    btn('.dialog-btn.confirm').click();
    btn('.dialog-btn.cancel').click();
    (el().querySelector('.dialog-backdrop') as HTMLElement).click();
    expect(confirmed).toHaveBeenCalledTimes(1);
    expect(cancelled).toHaveBeenCalledTimes(2);
  });

  it('should cancel on Escape', async () => {
    await open({});
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(cancelled).toHaveBeenCalled();
  });

  it('should only confirm once the confirmation text is typed', async () => {
    await open({ confirmText: 'DELETE', danger: true });
    const input = el().querySelector('.dialog-field input') as HTMLInputElement;
    expect(btn('.dialog-btn.confirm').disabled).toBe(true);
    expect(btn('.dialog-btn.confirm').classList).toContain('danger');
    input.value = 'delet';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    btn('.dialog-btn.confirm').click();
    expect(confirmed).not.toHaveBeenCalled();
    input.value = 'delete';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(btn('.dialog-btn.confirm').disabled).toBe(false);
    btn('.dialog-btn.confirm').click();
    expect(confirmed).toHaveBeenCalled();
  });

  it('should block both buttons while busy', async () => {
    await open({ busy: true });
    expect(btn('.dialog-btn.confirm').textContent!.trim()).toBe('Please wait…');
    fixture.componentInstance.onCancel();
    fixture.componentInstance.onConfirm();
    expect(cancelled).not.toHaveBeenCalled();
    expect(confirmed).not.toHaveBeenCalled();
  });
});
