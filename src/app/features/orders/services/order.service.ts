import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, combineLatest, defer, finalize, map, of, shareReplay, switchMap, take } from 'rxjs';
import { CheckoutDraft, CheckoutIssue, Order, OrderStatus, OrderStatusSettings, PaymentMethodId } from '../models/order.models';
import { isValidPoint } from '../../../shared/utils/geo.utils';
import { newUuid } from '../../../shared/utils/id.utils';
import { buildCheckoutDraft, buildOrder, checkoutKey, confirmationIssues, orderNumberFrom } from '../utils/order.utils';
import { canCustomerCancel, cancelledOrder, mergeOrders, normalizeOrder } from '../utils/order-tracking.utils';
import { CUSTOMER_STAGE_RANK } from '../../tailor/utils/tailor-order.utils';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { AddressService } from '../../customer/services/address.service';
import { AuthService } from '../../../core/auth/auth.service';
import { PaymentService } from '../../payments/services/payment.service';
import { ShoppingBagPricingService } from '../../shopping-bag/services/shopping-bag-pricing.service';
import { ShoppingBagService } from '../../shopping-bag/services/shopping-bag.service';
import { TailorAssignmentService } from '../../booking/services/tailor-assignment.service';
import { TailorService } from '../../booking/services/tailor.service';

/** Placing the order was refused; `issues` says why (shown to the user). */
export class CheckoutValidationError extends Error {
  constructor(public readonly issues: CheckoutIssue[]) {
    super(issues[0]?.message ?? 'The order cannot be placed.');
    this.name = 'CheckoutValidationError';
  }
}

/** An order action (e.g. cancelling) was refused; the message is shown to the user. */
export class OrderActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrderActionError';
  }
}

/** The signed-in user's orders, newest first. */
export interface MyOrders {
  orders: Order[];
  /** The server's orders could not be loaded: only orders saved on this device are listed. */
  serverError: boolean;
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
 * - `getMyOrders()` lists the signed-in user's orders (My Orders): the server's
 *   (orders/orders.json, future GET /api/v1/me/orders) merged with the ones saved
 *   on this device, the copy changed last winning. Every placed order is in it.
 * - `cancelOrder()` cancels while settings/order-statuses.json allows it.
 *
 * Orders are kept in localStorage until the Orders API exists.
 * Future API: POST /api/v1/orders with header `Idempotency-Key: <checkoutKey>`, GET /api/v1/me/orders,
 * GET /api/v1/orders/{id}, POST /api/v1/orders/{id}/cancel.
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
  private readonly mockData = inject(MockDataService);
  private readonly ordersPath = 'orders/orders.json';
  private readonly statusSettingsPath = 'settings/order-statuses.json';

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

  /** Order status labels, categories and timeline (settings/order-statuses.json); null if they could not be loaded. */
  public getStatusSettings(): Observable<OrderStatusSettings | null> {
    return this.mockData
      .load<OrderStatusSettings | null>(this.statusSettingsPath, null)
      .pipe(map((s) => (s && Array.isArray(s.statuses) && Array.isArray(s.categories) && Array.isArray(s.paymentStatuses) ? s : null)));
  }

  /** The signed-in user's orders (a guest's: the ones placed while signed out), newest first. Re-emits on every change. */
  public getMyOrders(): Observable<MyOrders> {
    return defer(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      const server$ = userId
        ? this.mockData.load<unknown[] | null>(this.ordersPath, null).pipe(
            map((list) =>
              Array.isArray(list)
                ? {
                    orders: list.map(normalizeOrder).filter((o): o is Order => o !== null && o.userId === userId),
                    serverError: false,
                  }
                : { orders: [], serverError: true }
            )
          )
        : of({ orders: [] as Order[], serverError: false });
      return combineLatest([server$, this.orders$]).pipe(
        map(([server, local]) => ({
          orders: mergeOrders(server.orders, local.filter((o) => o.userId === userId)),
          serverError: server.serverError,
        }))
      );
    });
  }

  /** One of the user's orders; null when there is no such order. */
  public getOrder(id: string): Observable<Order | null> {
    return this.getMyOrders().pipe(map(({ orders }) => orders.find((o) => o.id === id) ?? null));
  }

  /**
   * Cancels the order while its status allows it (`customerCancellable`).
   * Errors with OrderActionError when it does not.
   * Future API: POST /api/v1/orders/{id}/cancel.
   */
  public cancelOrder(id: string, note: string | null = null): Observable<Order> {
    return combineLatest([this.getStatusSettings(), this.getOrder(id)]).pipe(
      take(1),
      map(([settings, order]) => {
        if (!order) throw new OrderActionError('This order was not found.');
        if (!settings) throw new OrderActionError('Could not cancel the order right now. Please try again.');
        if (!canCustomerCancel(order, settings)) throw new OrderActionError('This order can no longer be cancelled.');
        const updated = cancelledOrder(order, new Date().toISOString(), note);
        const local = this.orders$.value;
        this.save(local.some((o) => o.id === id) ? local.map((o) => (o.id === id ? updated : o)) : [...local, updated]);
        return updated;
      })
    );
  }

  /**
   * MOCK BACKEND ONLY — the tailor portal's mock data source reports the progress
   * of an order saved on this device (the real server updates the order itself and
   * the app re-reads it). Applied only when it moves the order forward; returns
   * the updated order, or null when nothing changed.
   */
  public recordFulfilmentStatus(orderId: string, status: OrderStatus, note: string | null = null): Order | null {
    const order = this.orders$.value.find((o) => o.id === orderId);
    const next = CUSTOMER_STAGE_RANK[status];
    const current = order ? CUSTOMER_STAGE_RANK[order.status] : undefined;
    // Statuses only move forward, except a new trial after an alteration (alteration → trial).
    const retrial = order?.status === 'alteration' && status === 'trial';
    if (!order || next === undefined || current === undefined || (next <= current && !retrial)) return null;
    const at = new Date().toISOString();
    const updated: Order = {
      ...order,
      status,
      statusHistory: [...order.statusHistory, { status, at, note }],
      updatedAt: at,
      deliveredAt: status === 'delivered' ? at : order.deliveredAt,
    };
    this.save(this.orders$.value.map((o) => (o.id === orderId ? updated : o)));
    return updated;
  }

  /**
   * MOCK BACKEND ONLY — every tailor of the order declined it: the order is cancelled
   * (any payment marked for refund) with the reason, which the customer's
   * notifications and order timeline show. Returns null when nothing changed.
   */
  public recordTailorDecline(orderId: string, reason: string): Order | null {
    const order = this.orders$.value.find((o) => o.id === orderId);
    if (!order || order.status === 'cancelled' || order.status === 'delivered') return null;
    const updated = cancelledOrder(order, new Date().toISOString(), `Declined by the tailor: ${reason}`);
    this.save(this.orders$.value.map((o) => (o.id === orderId ? updated : o)));
    return updated;
  }

  /** Removes the orders of `userId` saved on this device (account deletion). */
  public clearForUser(userId: string): void {
    this.save(this.orders$.value.filter((o) => o.userId !== userId));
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
      const parsed: unknown = JSON.parse(localStorage.getItem(OrderService.STORAGE_KEY) ?? '[]');
      // normalizeOrder also upgrades orders saved by earlier versions (no status history, status "placed").
      return Array.isArray(parsed) ? parsed.map(normalizeOrder).filter((o): o is Order => o !== null) : [];
    } catch {
      return [];
    }
  }
}
