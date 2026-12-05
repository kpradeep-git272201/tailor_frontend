import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, combineLatest, defer, finalize, map, of, shareReplay, switchMap, take } from 'rxjs';
import { CheckoutDraft, CheckoutIssue, Order, PaymentMethodId } from '../models/order.models';
import { isValidPoint } from '../utils/geo.utils';
import { newUuid } from '../utils/id.utils';
import { buildCheckoutDraft, buildOrder, checkoutKey, confirmationIssues, orderNumberFrom } from '../utils/order.utils';
import { AddressService } from './address.service';
import { AuthService } from './auth.service';
import { PaymentService } from './payment.service';
import { ShoppingBagPricingService } from './shopping-bag-pricing.service';
import { ShoppingBagService } from './shopping-bag.service';
import { TailorAssignmentService } from './tailor-assignment.service';
import { TailorService } from './tailor.service';

/** Placing the order was refused; `issues` says why (shown to the user). */
export class CheckoutValidationError extends Error {
  constructor(public readonly issues: CheckoutIssue[]) {
    super(issues[0]?.message ?? 'The order cannot be placed.');
    this.name = 'CheckoutValidationError';
  }
}

/**
 * OrderService — checkout and placed orders.
 *
 * - `getCheckoutDraft()` joins the bag, the bill (ShoppingBagPricingService),
 *   the assigned tailors with their live delivery dates (TailorAssignmentService),
 *   the delivery address (AddressService) and the tailors' distances from it,
 *   and lists what still blocks the order. It re-emits on every change.
 * - `placeOrder()` validates again, saves an Order snapshot with a unique id,
 *   and removes the ordered lines from the bag (their tailor assignments go with them).
 *   The same checkout submitted twice returns the first order (idempotency key),
 *   and a submit while one is in progress joins it.
 *
 * Orders are kept in localStorage until the Orders API exists.
 * Future API: POST /api/v1/orders with header `Idempotency-Key: <checkoutKey>`, GET /api/v1/orders/{id}.
 */
@Injectable({
  providedIn: 'root',
})
export class OrderService {
  public static readonly STORAGE_KEY = 'tailor_app_orders';

  private readonly bag = inject(ShoppingBagService);
  private readonly pricing = inject(ShoppingBagPricingService);
  private readonly assignment = inject(TailorAssignmentService);
  private readonly tailorService = inject(TailorService);
  private readonly address = inject(AddressService);
  private readonly auth = inject(AuthService);
  private readonly payment = inject(PaymentService);

  private readonly orders$ = new BehaviorSubject<Order[]>(this.readStorage());
  /** Orders placed on this device, newest last. */
  public readonly orders = toSignal(this.orders$, { requireSync: true });
  private inFlight: { key: string; result: Observable<Order> } | null = null;

  /** Everything the Order Review shows, with the blocking issues. Re-emits on every change. */
  public getCheckoutDraft(): Observable<CheckoutDraft> {
    const addressAndTailors$ = this.address.selectedAddress$.pipe(
      switchMap((address) =>
        this.tailorService
          .getTailors(isValidPoint(address?.coordinates) ? address!.coordinates : null)
          .pipe(map((tailors) => ({ address, tailors })))
      )
    );
    return combineLatest([
      this.bag.getBagView(),
      this.pricing.getBillBreakdown(),
      this.assignment.getAssignedTailors(),
      addressAndTailors$,
    ]).pipe(
      map(([view, bill, assigned, { address, tailors }]) =>
        buildCheckoutDraft({ lines: view.lines, bill, assigned, tailors, address })
      )
    );
  }

  /**
   * Places the order for `draft` with `method`. Emits the order (an existing one
   * for a repeated submit) or errors with CheckoutValidationError.
   */
  public placeOrder(draft: CheckoutDraft, method: PaymentMethodId): Observable<Order> {
    const key = checkoutKey(draft, method);
    const existing = this.orders$.value.find((o) => o.idempotencyKey === key);
    if (existing) return of(existing);
    if (this.inFlight?.key === key) return this.inFlight.result;

    const result = defer(() => this.payment.getSettings().pipe(take(1))).pipe(
      map((settings) => {
        const issues = confirmationIssues(draft, method, settings);
        if (issues.length) throw new CheckoutValidationError(issues);
        const uuid = newUuid();
        const order = buildOrder(draft, method, {
          id: `ord_${uuid}`,
          orderNumber: orderNumberFrom(uuid),
          userId: this.auth.currentUser()?.id ?? null,
          now: new Date().toISOString(),
          idempotencyKey: key,
          paymentLabel: settings.methods.find((m) => m.id === method)?.label ?? method,
        });
        this.save([...this.orders$.value, order]);
        for (const item of order.items) this.bag.removeItem(item.cartItemId);
        return order;
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.inFlight = { key, result };
    return result.pipe(
      finalize(() => {
        if (this.inFlight?.result === result) this.inFlight = null;
      })
    );
  }

  public getOrder(id: string): Observable<Order | null> {
    return this.orders$.pipe(map((orders) => orders.find((o) => o.id === id) ?? null));
  }

  private save(orders: Order[]): void {
    this.orders$.next(orders);
    try {
      localStorage.setItem(OrderService.STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // Storage unavailable: the order is kept for this session only.
    }
  }

  private readStorage(): Order[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(OrderService.STORAGE_KEY) ?? '[]');
      return Array.isArray(parsed)
        ? parsed.filter(
            (o: Partial<Order> | null): o is Order =>
              !!o && typeof o.id === 'string' && typeof o.idempotencyKey === 'string' && Array.isArray(o.items) && !!o.payment
          )
        : [];
    } catch {
      return [];
    }
  }
}
