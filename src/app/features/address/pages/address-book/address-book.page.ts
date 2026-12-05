import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { take } from 'rxjs';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import {
  Address,
  AddressLabel,
  AddressSource,
  AddressSuggestion,
  GeoPoint,
  LocationDetection,
} from '../../../../core/models/location.models';
import { AddressService } from '../../../../core/services/address.service';
import {
  ADDRESS_LABEL_TEXT,
  POSTAL_CODE_PATTERN,
  emptyAddressInput,
  formatAddressLines,
  formatCoordinates,
  toE164Phone,
  toLocalPhone,
} from '../../../../core/utils/address.utils';

type FieldName = 'recipientName' | 'phone' | 'line1' | 'line2' | 'city' | 'state' | 'postalCode';

/** Values the address form shows. */
type FormValue = { label: AddressLabel; phone: string } & Pick<Address, 'recipientName' | 'line1' | 'line2' | 'landmark' | 'city' | 'state' | 'postalCode'>;

const FIELD_ERRORS: Record<FieldName, string> = {
  recipientName: 'Enter the name of the person receiving the order',
  phone: 'Enter a 10-digit mobile number',
  line1: 'Enter the house / flat number and building',
  line2: 'Enter the street or area',
  city: 'Enter the city',
  state: 'Enter the state',
  postalCode: 'Enter a 6-digit PIN code',
};

const DETECTION_MESSAGE: Partial<Record<LocationDetection['status'], string>> = {
  denied: 'Location access is turned off. You can allow it in your browser or device settings, or type the address.',
  unavailable: "We couldn't get your location. Check that location (GPS) is on, or type the address.",
  timeout: 'Getting your location took too long. Please try again or type the address.',
  unsupported: "Location isn't available on this device or connection. Please type the address.",
};

/**
 * Delivery addresses — /addresses
 *
 * Lists the saved addresses (tap to deliver there), adds or edits an address,
 * and can fill the form from the current location. Query parameters open the
 * form directly: `?form=new` (with `&from=location` to prefill from the detected
 * location) or `?edit=<addressId>`. `?manage=1` (Menu > Your Addresses) manages
 * the list instead: set the default, edit or delete (after confirming), and stay on the page.
 * All address logic lives in AddressService.
 */
@Component({
  selector: 'app-address-book',
  templateUrl: './address-book.page.html',
  styleUrls: ['./address-book.page.scss'],
  standalone: true,
  imports: [IonContent, ReactiveFormsModule, ConfirmDialogComponent],
})
export class AddressBookPage implements OnInit {
  private readonly addressService = inject(AddressService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly route = inject(ActivatedRoute);

  /** undefined while loading. */
  public readonly addresses = toSignal(this.addressService.addresses$, { initialValue: undefined });
  /** Opened from the Menu to manage addresses (no selecting for delivery). */
  public readonly manage = signal(this.route.snapshot.queryParamMap.get('manage') === '1');
  public readonly pendingDelete = signal<Address | null>(null);
  public readonly listMessage = signal<string | null>(null);
  public readonly selected = toSignal(this.addressService.selectedAddress$, { initialValue: null });
  public readonly detection = this.addressService.detection;
  public readonly isLocating = computed(() => this.detection().status === 'locating');

  public readonly formOpen = signal(false);
  public readonly editingId = signal<string | null>(null);
  public readonly coordinates = signal<GeoPoint | null>(null);
  public readonly accuracyM = signal<number | null>(null);
  private readonly source = signal<AddressSource>('manual');
  public readonly submitted = signal(false);
  /** Message about the location lookup (denied, not found, …). */
  public readonly locationMessage = signal<string | null>(null);
  /** Opened via ?form / ?edit: Cancel and Back leave the page. */
  private openedDirectly = false;
  private countryCode = 'IN';

  public readonly labels = (Object.keys(ADDRESS_LABEL_TEXT) as AddressLabel[]).map((id) => ({ id, text: ADDRESS_LABEL_TEXT[id] }));

  public readonly form = new FormGroup({
    label: new FormControl<AddressLabel>('home', { nonNullable: true }),
    recipientName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(80)] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[6-9]\d{9}$/)] }),
    line1: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }),
    line2: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }),
    landmark: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(80)] }),
    city: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(60)] }),
    state: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(60)] }),
    postalCode: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(POSTAL_CODE_PATTERN)] }),
  });

  public ngOnInit(): void {
    this.addressService.getSettings().pipe(take(1)).subscribe((s) => (this.countryCode = s.defaultCountryCode));
    const params = this.route.snapshot.queryParamMap;
    const editId = params.get('edit');
    if (editId) {
      this.openedDirectly = true;
      this.addressService.addresses$.pipe(take(1)).subscribe((list) => {
        const address = list.find((a) => a.id === editId);
        if (address) this.openEdit(address);
        else this.openedDirectly = false; // unknown id: show the list
      });
    } else if (params.get('form') === 'new') {
      this.openedDirectly = true;
      this.openNew();
      const d = this.detection();
      if (params.get('from') === 'location' && d.status === 'found') this.applyDetection(d);
    }
  }

  public addressLines(address: Address): string[] {
    return formatAddressLines(address);
  }

  public labelText(address: Address): string {
    return ADDRESS_LABEL_TEXT[address.label];
  }

  public coordinatesText(point: GeoPoint): string {
    return formatCoordinates(point);
  }

  /** Validation message of a field, once touched or after a save attempt. */
  public fieldError(name: FieldName): string | null {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted()) ? FIELD_ERRORS[name] : null;
  }

  /** Delivers to this address and returns. */
  public onSelect(address: Address): void {
    this.addressService.selectAddress(address.id);
    this.leave();
  }

  public onSetDefault(address: Address): void {
    if (this.addressService.setDefaultAddress(address.id)) this.listMessage.set(`${this.labelText(address)} address is now your default.`);
  }

  public onAskDelete(address: Address): void {
    this.pendingDelete.set(address);
  }

  public onCancelDelete(): void {
    this.pendingDelete.set(null);
  }

  public onConfirmDelete(): void {
    const target = this.pendingDelete();
    this.pendingDelete.set(null);
    if (!target) return;
    this.listMessage.set(this.addressService.deleteAddress(target.id) ? 'Address deleted.' : 'This address was already deleted.');
  }

  public onAddNew(): void {
    this.openNew();
  }

  public onEdit(address: Address): void {
    this.openEdit(address);
  }

  /** Gets the device location and fills the form with the address found there. */
  public onUseCurrentLocation(): void {
    this.locationMessage.set(null);
    this.addressService.detectCurrentLocation().subscribe((d) => {
      if (d.status !== 'found') {
        this.locationMessage.set(DETECTION_MESSAGE[d.status] ?? null);
        return;
      }
      if (!this.formOpen()) this.openNew();
      this.applyDetection(d);
    });
  }

  /** Removes the map location from the address being edited. */
  public onClearLocation(): void {
    this.coordinates.set(null);
    this.accuracyM.set(null);
    this.source.set('manual');
  }

  public onSelectLabel(label: AddressLabel): void {
    this.form.controls.label.setValue(label);
  }

  public onSave(): void {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.addressService.saveAddress(
      {
        label: v.label,
        recipientName: v.recipientName,
        phoneNumber: toE164Phone(v.phone),
        line1: v.line1,
        line2: v.line2,
        landmark: v.landmark,
        city: v.city,
        state: v.state,
        postalCode: v.postalCode,
        countryCode: this.countryCode,
        coordinates: this.coordinates(),
        coordinatesAccuracyM: this.accuracyM(),
        source: this.source(),
      },
      this.editingId() ?? undefined
    );
    if (this.manage() && !this.openedDirectly) {
      this.formOpen.set(false);
      this.listMessage.set('Address saved.');
      return;
    }
    this.leave();
  }

  public onCancelForm(): void {
    if (this.openedDirectly) {
      this.leave();
      return;
    }
    this.formOpen.set(false);
    this.locationMessage.set(null);
  }

  public onBack(): void {
    if (this.formOpen() && !this.openedDirectly) {
      this.onCancelForm();
      return;
    }
    this.leave();
  }

  private openNew(): void {
    const blank = emptyAddressInput(this.countryCode, this.addressService.profileDefaults());
    this.editingId.set(null);
    this.resetForm({ ...blank, phone: toLocalPhone(blank.phoneNumber) });
    this.coordinates.set(null);
    this.accuracyM.set(null);
    this.source.set('manual');
    this.formOpen.set(true);
  }

  private openEdit(address: Address): void {
    this.editingId.set(address.id);
    this.resetForm({ ...address, phone: toLocalPhone(address.phoneNumber) });
    this.coordinates.set(address.coordinates);
    this.accuracyM.set(address.coordinatesAccuracyM);
    this.source.set(address.source);
    this.formOpen.set(true);
  }

  private resetForm(value: FormValue): void {
    this.submitted.set(false);
    this.locationMessage.set(null);
    const { label, recipientName, phone, line1, line2, landmark, city, state, postalCode } = value;
    this.form.reset({ label, recipientName, phone, line1, line2, landmark, city, state, postalCode });
  }

  /** Uses the detected position, and fills the address fields the lookup found. */
  private applyDetection(d: Extract<LocationDetection, { status: 'found' }>): void {
    this.coordinates.set(d.point);
    this.accuracyM.set(Math.round(d.accuracyM));
    this.source.set('current_location');
    const s: AddressSuggestion | null = d.suggestion;
    if (!s) {
      this.locationMessage.set('Location found. We could not look up the address there, so please type it in.');
      return;
    }
    const fields = { line1: s.line1, line2: s.line2, city: s.city, state: s.state, postalCode: s.postalCode };
    for (const [key, value] of Object.entries(fields) as [keyof typeof fields, string][]) {
      if (value) this.form.controls[key].setValue(value);
    }
    this.locationMessage.set('Address filled from your current location. Please check it and add your house / flat number.');
  }

  private leave(): void {
    if (this.outlet?.canGoBack()) {
      this.navCtrl.back();
    } else {
      this.navCtrl.navigateBack(this.manage() ? '/account' : '/bag');
    }
  }
}

