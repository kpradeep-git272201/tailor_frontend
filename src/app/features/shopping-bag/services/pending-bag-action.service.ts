import { Injectable, inject } from '@angular/core';
import { ShoppingBagService } from './shopping-bag.service';

/** An Add to Bag a guest started; finished after they sign in. */
export interface PendingBagAction {
  fabricId: string;
  variantId: string;
  articleId: string;
  quantity: number;
  /** Where the original action goes once the item is added (e.g. the bag). */
  redirectTo: string;
  /** ISO time it was saved; old actions are dropped (PendingBagActionService.MAX_AGE_MS). */
  createdAt: string;
}

/**
 * Keeps a guest's Add to Bag across the login flow (Login → OTP → back).
 *
 * Saved in localStorage so a page refresh or app restart during login does not
 * lose it; dropped after MAX_AGE_MS so an abandoned login never adds an item later.
 * `resume()` removes the action before adding it, so it runs at most once even
 * when the login success callback fires twice.
 */
@Injectable({
  providedIn: 'root',
})
export class PendingBagActionService {
  public static readonly STORAGE_KEY = 'tailor_app_pending_bag_action';
  public static readonly MAX_AGE_MS = 30 * 60 * 1000;

  private readonly bag = inject(ShoppingBagService);

  /** Remembers the item (replacing any earlier pending one). */
  public save(action: Omit<PendingBagAction, 'createdAt'>): void {
    try {
      localStorage.setItem(PendingBagActionService.STORAGE_KEY, JSON.stringify({ ...action, createdAt: new Date().toISOString() }));
    } catch {
      // Storage unavailable: the guest just adds the item again after signing in.
    }
  }

  /** The pending action, or null when there is none (or it is invalid / too old). */
  public peek(): PendingBagAction | null {
    let parsed: Partial<PendingBagAction> | null;
    try {
      parsed = JSON.parse(localStorage.getItem(PendingBagActionService.STORAGE_KEY) ?? 'null');
    } catch {
      parsed = null;
    }
    const valid =
      !!parsed &&
      typeof parsed.fabricId === 'string' &&
      typeof parsed.variantId === 'string' &&
      typeof parsed.articleId === 'string' &&
      typeof parsed.redirectTo === 'string' &&
      // In-app paths only.
      parsed.redirectTo.startsWith('/') &&
      !parsed.redirectTo.startsWith('//') &&
      typeof parsed.quantity === 'number' &&
      parsed.quantity >= 1 &&
      Date.now() - Date.parse(String(parsed.createdAt)) <= PendingBagActionService.MAX_AGE_MS;
    if (!valid) {
      if (parsed) this.clear();
      return null;
    }
    return parsed as PendingBagAction;
  }

  public hasPending(): boolean {
    return this.peek() !== null;
  }

  /** Drops the pending action (the guest cancelled login or chose another path). */
  public clear(): void {
    try {
      localStorage.removeItem(PendingBagActionService.STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  /**
   * Adds the pending item to the bag and returns where to go next, or null when
   * there was nothing to resume. Call only once the user is signed in as a customer.
   */
  public resume(): string | null {
    const action = this.peek();
    if (!action) return null;
    this.clear();
    this.bag.addItem(action.fabricId, action.variantId, action.articleId, action.quantity);
    return action.redirectTo;
  }
}
