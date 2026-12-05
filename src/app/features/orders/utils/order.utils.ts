import { BagBillBreakdown } from '../../shopping-bag/models/bag-pricing.models';
import { BagLine } from '../../shopping-bag/models/bag.models';
import { Address } from '../../../models/location.models';
import {
  CheckoutDraft,
  CheckoutIssue,
  CheckoutItem,
  CheckoutTailor,
  Order,
  PaymentMethodId,
  PaymentSettings,
} from '../models/order.models';
import { Tailor } from '../../booking/models/tailor.models';
import { AssignedTailorView } from '../../booking/models/tailor-assignment.models';
import { describeMissingFields, missingAddressFields } from '../../customer/utils/address.utils';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Latest of the dates; null if the list is empty or any date is missing. */
function latestDate(dates: readonly (string | null)[]): string | null {
  if (!dates.length || dates.some((d) => !d)) return null;
  return [...(dates as string[])].sort().at(-1)!;
}

export interface CheckoutSources {
  /** Bag lines (catalog names, images, colours). */
  lines: readonly BagLine[];
  /** The bill of the confirmed lines (ShoppingBagPricingService). */
  bill: BagBillBreakdown;
  /** Assigned tailor per line with its live delivery date (TailorAssignmentService). */
  assigned: ReadonlyMap<string, AssignedTailorView>;
  /** Tailor directory with distances from `address` (TailorService). */
  tailors: readonly Tailor[];
  address: Address | null;
}

/**
 * Joins the bag, bill, tailors and address into what the Order Review shows,
 * and lists what still blocks the order (`issues`, payment excluded).
 * Only billed (confirmed) lines are ordered; pending cards are left in the bag.
 */
export function buildCheckoutDraft({ lines, bill, assigned, tailors, address }: CheckoutSources): CheckoutDraft {
  const lineById = new Map(lines.map((l) => [l.entryId, l]));
  const items: CheckoutItem[] = bill.items.flatMap((p) => {
    const line = lineById.get(p.cartItemId);
    if (!line) return [];
    const view = assigned.get(p.cartItemId);
    return [
      {
        cartItemId: p.cartItemId,
        fabricId: line.fabricId,
        fabricName: line.name,
        categoryName: line.categoryName,
        variantId: line.variantId,
        colorName: line.colorName ?? null,
        articleId: p.articleId,
        articleName: line.articleName,
        image: line.image,
        quantity: p.quantity,
        fabricUnitPrice: p.fabricUnitPrice,
        fabricTotal: p.fabricTotal,
        stitchingUnitPrice: p.stitchingUnitPrice,
        stitchingPriceSource: p.stitchingPriceSource,
        stitchingTotal: p.stitchingTotal,
        itemTotal: p.itemTotal,
        tailorId: p.tailorId,
        tentativeDeliveryDate: p.tailorId && view?.tailorId === p.tailorId ? view.tentativeDeliveryDate : null,
      },
    ];
  });

  const tailorById = new Map(tailors.map((t) => [t.id, t]));
  const groups = new Map<string, CheckoutItem[]>();
  for (const item of items) {
    if (item.tailorId) groups.set(item.tailorId, [...(groups.get(item.tailorId) ?? []), item]);
  }
  const checkoutTailors: CheckoutTailor[] = [...groups].map(([tailorId, own]) => {
    const t = tailorById.get(tailorId);
    const view = assigned.get(own[0].cartItemId);
    return {
      tailorId,
      name: t?.name ?? view?.tailorName ?? 'Tailor',
      imageUrl: t?.imageUrl ?? view?.tailorImage ?? '',
      specialty: t?.specialty ?? '',
      rating: t?.rating ?? 0,
      contactLabel: t?.contactLabel ?? view?.contactNumber ?? '',
      distanceKm: t?.distanceKm ?? null,
      distanceLabel: t?.distanceLabel ?? '',
      deliveryArea: t?.deliveryArea ?? 'unknown',
      cartItemIds: own.map((i) => i.cartItemId),
      articleCount: own.reduce((n, i) => n + i.quantity, 0),
      stitchingTotal: bill.items.filter((p) => p.tailorId === tailorId).reduce((sum, p) => sum + p.stitchingTotal, 0),
      deliveryDate: latestDate(own.map((i) => i.tentativeDeliveryDate)),
    };
  });

  const draft: CheckoutDraft = {
    items,
    tailors: checkoutTailors,
    address,
    billing: {
      currency: bill.currency,
      itemCount: bill.itemCount,
      fabricTotal: bill.fabricTotal,
      stitchingTotal: bill.stitchingTotal,
      deliveryCharge: bill.deliveryCharge,
      handlingCharge: bill.handlingCharge,
      grandTotal: bill.grandTotal,
    },
    estimatedDeliveryDate: latestDate(items.map((i) => i.tentativeDeliveryDate)),
    issues: [],
  };
  draft.issues = checkoutIssues(draft, bill);
  return draft;
}

/** What blocks placing the order, most actionable first. */
export function checkoutIssues(draft: Pick<CheckoutDraft, 'items' | 'tailors' | 'address'>, bill: BagBillBreakdown): CheckoutIssue[] {
  const issues: CheckoutIssue[] = [];
  if (!draft.items.length) {
    return [{ code: 'empty', message: 'Your bag has no articles to order.' }];
  }
  const unassigned = draft.items.filter((i) => !i.tailorId).map((i) => i.cartItemId);
  if (unassigned.length) {
    issues.push({
      code: 'tailor_missing',
      cartItemIds: unassigned,
      message:
        unassigned.length === draft.items.length
          ? 'Please select a tailor before placing your order.'
          : `Please select a tailor for ${plural(unassigned.length, 'more article')} before placing your order.`,
    });
  }
  const statusById = new Map(bill.items.map((p) => [p.cartItemId, p.stitchingStatus]));
  const unpriced = draft.items.filter((i) => i.tailorId && statusById.get(i.cartItemId) !== 'priced').map((i) => i.cartItemId);
  if (unpriced.length) {
    issues.push({
      code: 'price_missing',
      cartItemIds: unpriced,
      message: `The chosen tailor does not stitch ${plural(unpriced.length, 'article')}. Please choose another tailor.`,
    });
  }
  const outside = draft.tailors.filter((t) => t.deliveryArea === 'outside');
  if (outside.length) {
    issues.push({
      code: 'outside_area',
      cartItemIds: outside.flatMap((t) => t.cartItemIds),
      message: `${outside.map((t) => t.name).join(' and ')} ${outside.length === 1 ? 'does' : 'do'} not deliver to your address. Please choose another tailor.`,
    });
  }
  if (!draft.address) {
    issues.push({ code: 'no_address', message: 'Please add a delivery address to place your order.' });
  } else {
    const missing = missingAddressFields(draft.address);
    if (missing.length) {
      issues.push({ code: 'incomplete_address', message: `Your delivery address is missing: ${describeMissingFields(missing)}.` });
    }
  }
  return issues;
}

/** Issues at confirmation: the draft's issues plus the payment method. */
export function confirmationIssues(
  draft: CheckoutDraft,
  method: PaymentMethodId | null,
  settings: PaymentSettings | null
): CheckoutIssue[] {
  const issues = [...draft.issues];
  const option = settings?.methods.find((m) => m.id === method);
  if (!method) {
    issues.push({ code: 'payment_missing', message: 'Please choose a payment method.' });
  } else if (!option?.isEnabled) {
    issues.push({ code: 'payment_unavailable', message: `${option?.label ?? 'This payment method'} is not available right now.` });
  }
  return issues;
}

/** 32-bit FNV-1a hash as 8 hex digits. */
function fnv1a(text: string, seed = 0x811c9dc5): string {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Same lines, quantities, tailors, totals, address and payment method → same key.
 * Sent as the `Idempotency-Key` of POST /api/v1/orders, so a repeated submit never creates a second order.
 */
export function checkoutKey(draft: CheckoutDraft, method: PaymentMethodId): string {
  const canonical = JSON.stringify([
    draft.address?.id ?? null,
    draft.address?.updatedAt ?? null,
    [...draft.items]
      .sort((a, b) => a.cartItemId.localeCompare(b.cartItemId))
      .map((i) => [i.cartItemId, i.articleId, i.variantId, i.quantity, i.tailorId, i.itemTotal]),
    draft.billing.grandTotal,
    method,
  ]);
  return `ck_${fnv1a(canonical)}${fnv1a(canonical, 0x01000193)}`;
}

/** "TA-7F3K9Q2M" from the order's UUID. */
export function orderNumberFrom(uuid: string): string {
  return `TA-${uuid.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** Freezes the draft into an order snapshot (deep copies; later bag or catalog changes do not affect it). */
export function buildOrder(
  draft: CheckoutDraft,
  method: PaymentMethodId,
  meta: { id: string; orderNumber: string; userId: string | null; now: string; idempotencyKey: string; paymentLabel: string }
): Order {
  if (!draft.address) throw new Error('An order needs a delivery address.');
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
  const { isDefault, createdAt, updatedAt, ...address } = draft.address;
  const cod = method === 'cod';
  const status = cod ? 'confirmed' : 'payment_pending';
  return {
    id: meta.id,
    orderNumber: meta.orderNumber,
    userId: meta.userId,
    status,
    statusHistory: [{ status, at: meta.now }],
    createdAt: meta.now,
    updatedAt: meta.now,
    items: copy(draft.items),
    tailors: copy(draft.tailors),
    deliveryAddress: copy(address),
    billing: copy(draft.billing),
    estimatedDeliveryDate: draft.estimatedDeliveryDate,
    deliveredAt: null,
    payment: {
      method,
      methodLabel: meta.paymentLabel,
      status: cod ? 'cod_due' : 'awaiting_payment',
      amount: draft.billing.grandTotal,
      currency: draft.billing.currency,
      gatewayReference: null,
    },
    idempotencyKey: meta.idempotencyKey,
  };
}
