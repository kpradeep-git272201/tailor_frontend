import { Component, OnInit, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavController } from '@ionic/angular';
import { Address } from '../../../core/models/location.models';
import { AddressService } from '../../../core/services/address.service';
import {
  ADDRESS_LABEL_TEXT,
  describeMissingFields,
  formatAddressLines,
  formatCoordinates,
  missingAddressFields,
} from '../../../core/utils/address.utils';

/**
 * Delivery address card (Shopping Bag, Order Review).
 *
 * Shows the selected delivery address from AddressService, or — when the user
 * has none — the state of the current-location lookup (finding, found, denied,
 * unavailable) with a way to enter the address by hand. Changing or completing
 * the address opens the address page (/addresses).
 */
@Component({
  selector: 'app-delivery-address-card',
  templateUrl: './delivery-address-card.component.html',
  styleUrls: ['./delivery-address-card.component.scss'],
  standalone: true,
})
export class DeliveryAddressCardComponent implements OnInit {
  private readonly addressService = inject(AddressService);
  private readonly navCtrl = inject(NavController);

  /** Ask for the current location when the user has no saved address (Shopping Bag). */
  public readonly autoDetect = input(false);

  /** undefined while loading, null when the user has no address. */
  public readonly address = toSignal(this.addressService.selectedAddress$, { initialValue: undefined });
  public readonly detection = this.addressService.detection;

  public readonly labelText = computed(() => {
    const a = this.address();
    return a ? ADDRESS_LABEL_TEXT[a.label] : '';
  });
  public readonly lines = computed(() => {
    const a = this.address();
    return a ? formatAddressLines(a) : [];
  });
  public readonly missing = computed(() => {
    const a = this.address();
    const fields = a ? missingAddressFields(a) : [];
    return fields.length ? describeMissingFields(fields) : '';
  });
  /** Text of a detected location before the user confirms it. */
  public readonly detectedText = computed(() => {
    const d = this.detection();
    if (d.status !== 'found') return '';
    return d.suggestion?.displayName || formatCoordinates(d.point);
  });

  public ngOnInit(): void {
    if (this.autoDetect()) this.addressService.autoDetectIfNeeded();
  }

  public onChange(): void {
    this.navCtrl.navigateForward(['/addresses']);
  }

  public onEdit(address: Address): void {
    this.navCtrl.navigateForward(['/addresses'], { queryParams: { edit: address.id } });
  }

  /** Opens the address form prefilled from the detected location. */
  public onConfirmDetected(): void {
    this.navCtrl.navigateForward(['/addresses'], { queryParams: { form: 'new', from: 'location' } });
  }

  public onEnterManually(): void {
    this.navCtrl.navigateForward(['/addresses'], { queryParams: { form: 'new' } });
  }

  public onUseCurrentLocation(): void {
    this.addressService.detectCurrentLocation().subscribe();
  }
}
