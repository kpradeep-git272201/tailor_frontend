import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavController } from '@ionic/angular';
import { Address } from '../../../../models/location.models';
import { AddressService } from '../../services/address.service';
import { ADDRESS_LABEL_TEXT, formatAddressInline, formatAddressLines, formatCoordinates } from '../../utils/address.utils';

/**
 * Delivery address picker for the Home header.
 *
 * Shows the selected delivery address on one line (truncated) with a dropdown
 * arrow; the panel shows the full address and lets the user pick another saved
 * one. Everything comes from AddressService — the same state and current-location
 * lookup the Shopping Bag address card uses — so both pages always show the same
 * address. With no saved address it asks for the current location once per
 * session (AddressService.autoDetectIfNeeded) and reports denial or failure.
 */
@Component({
  selector: 'app-delivery-address-picker',
  templateUrl: './delivery-address-picker.component.html',
  styleUrls: ['./delivery-address-picker.component.scss'],
  standalone: true,
  host: { '(document:keydown.escape)': 'close()' },
})
export class DeliveryAddressPickerComponent implements OnInit {
  private readonly addressService = inject(AddressService);
  private readonly navCtrl = inject(NavController);

  /** undefined while loading, null when the user has no address. */
  public readonly selected = toSignal(this.addressService.selectedAddress$, { initialValue: undefined });
  public readonly addresses = toSignal(this.addressService.addresses$, { initialValue: [] as Address[] });
  public readonly detection = this.addressService.detection;
  public readonly isOpen = signal(false);

  /** Label shown before the address ("Home", "Work", "Other"), empty when there is no address. */
  public readonly labelText = computed(() => {
    const a = this.selected();
    return a ? this.label(a) : '';
  });

  /** The one-line text in the header. */
  public readonly summary = computed(() => {
    const a = this.selected();
    if (a === undefined) return 'Loading address…';
    if (a) return formatAddressInline(a);
    const d = this.detection();
    switch (d.status) {
      case 'locating':
        return 'Finding your location…';
      case 'found':
        return d.suggestion?.displayName || formatCoordinates(d.point);
      default:
        return 'Set delivery address';
    }
  });

  /** Text of a detected location before the user confirms it. */
  public readonly detectedText = computed(() => {
    const d = this.detection();
    return d.status === 'found' ? d.suggestion?.displayName || formatCoordinates(d.point) : '';
  });

  public ngOnInit(): void {
    this.addressService.autoDetectIfNeeded();
  }

  public toggle(): void {
    this.isOpen.update((v) => !v);
  }

  public close(): void {
    this.isOpen.set(false);
  }

  public label(a: Address): string {
    return ADDRESS_LABEL_TEXT[a.label];
  }

  public lines(a: Address): string[] {
    return formatAddressLines(a);
  }

  public onSelect(a: Address): void {
    this.addressService.selectAddress(a.id);
    this.close();
  }

  public onUseCurrentLocation(): void {
    this.addressService.detectCurrentLocation().subscribe();
  }

  /** Opens the address form prefilled from the detected location. */
  public onConfirmDetected(): void {
    this.go({ form: 'new', from: 'location' });
  }

  public onAddNew(): void {
    this.go({ form: 'new' });
  }

  public onManage(): void {
    this.go();
  }

  private go(queryParams?: Record<string, string>): void {
    this.close();
    this.navCtrl.navigateForward(['/addresses'], queryParams ? { queryParams } : undefined);
  }
}
