import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AsyncPipe, DatePipe, DecimalPipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { map, switchMap } from 'rxjs';
import { PaymentMethodId } from '../../../orders/models/order.models';
import { CheckoutValidationError, OrderService } from '../../../orders/services/order.service';
import { PaymentService } from '../../../payments/services/payment.service';
import { confirmationIssues } from '../../../orders/utils/order.utils';
import { DeliveryAddressCardComponent } from '../../../customer/components/delivery-address-card/delivery-address-card.component';

/**
 * Order Review — /checkout/review
 *
 * Shows the checkout draft from OrderService (products, delivery address,
 * tailors with distance and delivery date, bill) and the payment options from
 * PaymentService. Confirm Order is enabled only when nothing blocks the order;
 * a submit in progress cannot be repeated. All checkout rules live in the
 * services and order.utils.
 */
@Component({
  selector: 'app-order-review',
  templateUrl: './order-review.page.html',
  styleUrls: ['./order-review.page.scss'],
  standalone: true,
  imports: [AsyncPipe, IonContent, DecimalPipe, DatePipe, DeliveryAddressCardComponent, MediaUrlPipe],
})
export class OrderReviewPage {
  private readonly orderService = inject(OrderService);
  private readonly payment = inject(PaymentService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });

  public readonly draft = toSignal(this.orderService.getCheckoutDraft(), { initialValue: null });
  public readonly paymentSettings = toSignal(this.payment.getSettings(), { initialValue: null });
  public readonly paymentMethod = signal<PaymentMethodId | null>(null);
  public readonly isSubmitting = signal(false);
  /** Error from the last submit. */
  public readonly submitError = signal<string | null>(null);

  public readonly selectedMethod = computed(
    () => this.paymentSettings()?.methods.find((m) => m.id === this.paymentMethod()) ?? null
  );
  public readonly gatewayReady = computed(() => !!this.paymentSettings()?.gateway.provider);
  /** Everything that still blocks the order, payment included. */
  public readonly issues = computed(() => {
    const draft = this.draft();
    return draft ? confirmationIssues(draft, this.paymentMethod(), this.paymentSettings()) : [];
  });
  public readonly canConfirm = computed(() => !!this.draft()?.items.length && !this.issues().length && !this.isSubmitting());

  public onSelectPayment(id: PaymentMethodId): void {
    if (this.isSubmitting()) return;
    this.paymentMethod.set(id);
    this.submitError.set(null);
  }

  public onConfirm(): void {
    const draft = this.draft();
    const method = this.paymentMethod();
    if (this.isSubmitting() || !draft || !method || !this.canConfirm()) return;
    this.isSubmitting.set(true);
    this.submitError.set(null);
    this.orderService
      .placeOrder(draft, method)
      .pipe(switchMap((order) => this.payment.initiatePayment(order).pipe(map(() => order))))
      .subscribe({
        // Stays "submitting" on success: the page is left and cannot submit again.
        next: (order) => this.navCtrl.navigateRoot(['/orders', order.id, 'confirmation'], { replaceUrl: true }),
        error: (err: unknown) => {
          this.isSubmitting.set(false);
          this.submitError.set(
            err instanceof CheckoutValidationError ? err.message : 'We could not place your order. Please try again.'
          );
        },
      });
  }

  public onChangeTailor(): void {
    this.navCtrl.navigateBack('/bag');
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) {
      this.navCtrl.back();
    } else {
      this.navCtrl.navigateBack('/bag');
    }
  }

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) img.src = fallback;
  }
}
