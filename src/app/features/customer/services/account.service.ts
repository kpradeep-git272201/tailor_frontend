import { Injectable, inject } from '@angular/core';
import { AddressService } from './address.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MeasurementService } from './measurement.service';
import { NotificationService } from './notification.service';
import { OrderService } from '../../orders/services/order.service';
import { PreferencesService } from './preferences.service';
import { ShoppingBagService } from '../../shopping-bag/services/shopping-bag.service';
import { SupportService } from './support.service';

/**
 * AccountService — Logout and account deletion for the Menu.
 *
 * Deleting the account removes everything this app keeps for the user
 * (addresses added or edited, measurements, orders, preferences, notification
 * state, support requests, the bag) and signs out.
 * Future API: DELETE /api/v1/me (the server then deletes the account and its data).
 */
@Injectable({
  providedIn: 'root',
})
export class AccountService {
  private readonly auth = inject(AuthService);
  private readonly addresses = inject(AddressService);
  private readonly measurements = inject(MeasurementService);
  private readonly orders = inject(OrderService);
  private readonly preferences = inject(PreferencesService);
  private readonly notifications = inject(NotificationService);
  private readonly support = inject(SupportService);
  private readonly bag = inject(ShoppingBagService);

  public logout(): void {
    this.auth.logout();
  }

  /** Deletes the signed-in user's data and signs out. Returns false when nobody is signed in. */
  public deleteAccount(): boolean {
    const userId = this.auth.currentUser()?.id;
    if (!userId) return false;
    this.addresses.clearForUser(userId);
    this.measurements.clearForUser(userId);
    this.orders.clearForUser(userId);
    this.preferences.clearForUser(userId);
    this.notifications.clearForUser(userId);
    this.support.clearForUser(userId);
    this.bag.clear();
    this.auth.logout();
    return true;
  }
}
