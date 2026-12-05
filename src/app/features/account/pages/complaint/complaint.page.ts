import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { combineLatest, map } from 'rxjs';
import { SupportTicket } from '../../../../core/models/account.models';
import { OrderService } from '../../../../core/services/order.service';
import { COMPLAINT_MAX_LENGTH, COMPLAINT_MIN_LENGTH, SupportService, SupportValidationError } from '../../../../core/services/support.service';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

type ComplaintField = 'orderId' | 'categoryId' | 'description';

/**
 * Raise a complaint — /account/help/complaint (signed-in users; `?order=<id>` preselects an order)
 *
 * Choose the order and what went wrong, describe it; SupportService validates
 * and records it with a reference number.
 */
@Component({
  selector: 'app-complaint',
  templateUrl: './complaint.page.html',
  styleUrls: ['./complaint.page.scss'],
  standalone: true,
  imports: [IonContent, ReactiveFormsModule, DatePipe, AppIconComponent],
})
export class ComplaintPage {
  private readonly support = inject(SupportService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });

  public readonly minLength = COMPLAINT_MIN_LENGTH;
  public readonly maxLength = COMPLAINT_MAX_LENGTH;

  /** undefined while loading. */
  public readonly data = toSignal(
    combineLatest([inject(OrderService).getMyOrders(), this.support.getHelpCenter()]).pipe(map(([mine, help]) => ({ orders: mine.orders, help }))),
    { initialValue: undefined }
  );

  public readonly form = new FormGroup({
    orderId: new FormControl(inject(ActivatedRoute).snapshot.queryParamMap.get('order') ?? '', { nonNullable: true }),
    categoryId: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
  });

  public readonly submitted = signal(false);
  public readonly submitting = signal(false);
  public readonly errors = signal<SupportValidationError['errors']>({});
  public readonly created = signal<SupportTicket | null>(null);
  public readonly length = signal(0);

  public readonly loadFailed = computed(() => this.data() !== undefined && !this.data()!.help);

  constructor() {
    this.form.controls.description.valueChanges.subscribe((v) => this.length.set(v.trim().length));
  }

  public error(field: ComplaintField): string | null {
    return this.submitted() ? (this.errors()[field] ?? null) : null;
  }

  public onSelectCategory(id: string): void {
    this.form.controls.categoryId.setValue(id);
    if (this.submitted()) this.errors.update(({ categoryId, ...rest }) => rest);
  }

  public onSubmit(): void {
    if (this.submitting()) return;
    this.submitted.set(true);
    this.submitting.set(true);
    this.support.createTicket(this.form.getRawValue()).subscribe({
      next: (ticket) => {
        this.submitting.set(false);
        this.errors.set({});
        this.created.set(ticket);
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        this.errors.set(err instanceof SupportValidationError ? err.errors : { description: 'The complaint could not be submitted. Please try again.' });
      },
    });
  }

  public onDone(): void {
    this.onBack();
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account/help');
  }
}
