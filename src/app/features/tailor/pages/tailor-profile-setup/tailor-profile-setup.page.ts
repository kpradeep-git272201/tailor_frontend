import { Component, computed, inject, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { ApiError, ApiFieldError, errorMessage } from '../../../../core/api/api.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { ROLE_SELECT_URL } from '../../../../core/guards/role.guard';
import { MediaPurpose } from '../../../../core/media/media.models';
import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { AddressService } from '../../../customer/services/address.service';
import { PinStatePrefixes, stateForPinCode } from '../../../customer/utils/address.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ImageFieldComponent } from '../../components/image-field/image-field.component';
import { TailorProfileInput, TailorProfileStateDto, TailorProfileStep } from '../../models/tailor-profile.models';
import { TailorProfileService } from '../../services/tailor-profile.service';
import {
  GENDER_OPTIONS,
  PROFILE_LIMITS,
  TAILOR_PROFILE_STEPS,
  emptyProfileInput,
  firstStepWithError,
  inputOf,
  stepErrors,
  tailorProfileErrors,
} from '../../utils/tailor-profile.utils';

type Slot = 'profile' | 'logo' | 'gallery';

/**
 * Tailor profile setup — /tailor/register (new tailor) and /tailor/profile (edit, route data mode=edit).
 * Five steps: personal details, shop, address & location, photos, review. Registration saves a
 * draft on every Next (resumed at the saved step next time) and Submit completes it (the TAILOR
 * role is granted, then the dashboard opens). Edit mode changes the same profile record; its
 * steps can be opened in any order.
 */
@Component({
  selector: 'app-tailor-profile-setup',
  templateUrl: './tailor-profile-setup.page.html',
  styleUrls: ['./tailor-profile-setup.page.scss'],
  standalone: true,
  imports: [IonContent, AsyncPipe, AppIconComponent, ImageFieldComponent, MediaUrlPipe],
})
export class TailorProfileSetupPage {
  private readonly profiles = inject(TailorProfileService);
  private readonly auth = inject(AuthService);
  private readonly address = inject(AddressService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });

  public readonly editMode = inject(ActivatedRoute).snapshot.data['mode'] === 'edit';
  public readonly steps = TAILOR_PROFILE_STEPS;
  public readonly genders = GENDER_OPTIONS;
  public readonly limits = PROFILE_LIMITS;
  public readonly user = this.auth.currentUser;

  public readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  public readonly loadError = signal<string | null>(null);
  public readonly states = signal<string[]>([]);
  private readonly pinPrefixes = signal<PinStatePrefixes>({});
  /** The state was filled from the PIN code (a later PIN may replace it; a manual choice is kept). */
  public readonly stateFromPin = signal(false);
  public readonly input = signal<TailorProfileInput>(emptyProfileInput());
  public readonly stepIndex = signal(0);
  /** Steps whose required fields were checked (their errors are shown). */
  public readonly checked = signal<ReadonlySet<TailorProfileStep>>(new Set());
  public readonly serverErrors = signal<Record<string, string>>({});
  /** Image id → displayable URL (saved images and new uploads). */
  public readonly urls = signal<Record<string, string>>({});
  public readonly uploading = signal<Partial<Record<Slot, boolean>>>({});
  public readonly imageErrors = signal<Partial<Record<Slot, string>>>({});
  public readonly saving = signal<'draft' | 'submit' | null>(null);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly locating = signal(false);
  public readonly locationMessage = signal<string | null>(null);

  public readonly step = computed(() => this.steps[this.stepIndex()].id);
  public readonly isLast = computed(() => this.stepIndex() === this.steps.length - 1);
  public readonly errors = computed(() => tailorProfileErrors(this.input(), 'complete', this.states()));
  public readonly galleryFull = computed(() => this.input().galleryImageIds.length >= this.limits.galleryMax);
  public readonly anyUploading = computed(() => Object.values(this.uploading()).some(Boolean));
  public readonly fullAddress = computed(() => {
    const i = this.input();
    return [i.addressLine, i.locality, i.city, i.state, i.pinCode].map((v) => v.trim()).filter(Boolean).join(', ');
  });

  constructor() {
    this.profiles.getStates().subscribe((s) => this.states.set(s));
    this.profiles.getPinStatePrefixes().subscribe((p) => this.pinPrefixes.set(p));
    this.load();
  }

  public load(): void {
    this.status.set('loading');
    this.profiles.getMine().subscribe({
      next: (state) => {
        this.apply(state);
        this.status.set('ready');
      },
      error: (err) => {
        this.loadError.set(errorMessage(err));
        this.status.set('error');
      },
    });
  }

  /* ------------------------------------------------------------ Fields */

  public set<K extends keyof TailorProfileInput>(key: K, value: TailorProfileInput[K]): void {
    this.input.update((i) => ({ ...i, [key]: value }));
    if (this.serverErrors()[key]) this.serverErrors.update(({ [key]: _gone, ...rest }) => rest);
    this.message.set(null);
  }

  public text(key: keyof TailorProfileInput, event: Event): void {
    this.set(key, (event.target as HTMLInputElement).value as never);
    if (key === 'pinCode') this.fillStateFromPin();
    if (key === 'state') this.stateFromPin.set(false);
  }

  /**
   * A complete PIN code fills the State. Only an empty State, or one filled from an earlier PIN,
   * is replaced: a state the user (or the saved profile) chose stays as it is.
   */
  private fillStateFromPin(): void {
    const state = stateForPinCode(this.input().pinCode, this.pinPrefixes());
    if (!state || !this.states().includes(state)) return;
    if (this.input().state.trim() && !this.stateFromPin()) return;
    if (this.input().state !== state) this.set('state', state);
    this.stateFromPin.set(true);
  }

  public onExperience(event: Event): void {
    const v = (event.target as HTMLInputElement).value.trim();
    this.set('experienceYears', v === '' ? null : Number(v));
  }

  public onGender(event: Event): void {
    const v = (event.target as HTMLSelectElement).value;
    this.set('gender', (v || null) as TailorProfileInput['gender']);
  }

  public toggleHours(): void {
    this.set('openingHours', this.input().openingHours ? null : { open: '10:00', close: '19:00' });
  }

  public onHours(part: 'open' | 'close', event: Event): void {
    const hours = this.input().openingHours ?? { open: '10:00', close: '19:00' };
    this.set('openingHours', { ...hours, [part]: (event.target as HTMLInputElement).value });
  }

  /** The error of a field: after its step was checked, or from the server. */
  public error(field: keyof TailorProfileInput): string | null {
    const server = this.serverErrors()[field];
    if (server) return server;
    const own = this.errors().find((e) => e.field === field);
    if (!own) return null;
    const step = this.steps.find((s) => s.id !== 'review' && stepErrors(s.id, [own]).length)?.id;
    return step && this.checked().has(step) ? own.message : null;
  }

  public genderLabel(code: string | null): string {
    return this.genders.find((g) => g.code === code)?.label ?? '—';
  }

  /* -------------------------------------------------------- Navigation */

  public goTo(index: number): void {
    if (!this.editMode && index > this.stepIndex()) return; // registration moves forward with Next
    this.stepIndex.set(index);
    this.message.set(null);
  }

  public onPrevious(): void {
    if (this.stepIndex() > 0) this.stepIndex.update((i) => i - 1);
    this.message.set(null);
  }

  /** Checks this step; registration then saves the draft and moves on. */
  public onNext(): void {
    if (!this.checkStep(this.step())) return;
    const next = this.stepIndex() + 1;
    if (this.editMode) {
      this.stepIndex.set(next);
      return;
    }
    this.saveDraft(this.steps[next].id, () => this.stepIndex.set(next));
  }

  /**
   * Saves the draft and leaves to Role selection (switch to customer, or log out); the next login
   * as tailor resumes at this step. Not the tailor home: it would lead straight back here.
   */
  public onSaveAndExit(): void {
    this.saveDraft(this.step(), () => this.navCtrl.navigateRoot(ROLE_SELECT_URL, { replaceUrl: true }));
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack(this.editMode ? '/tailor/menu' : ROLE_SELECT_URL);
  }

  /** Review → Submit (registration) or Save changes (edit). */
  public onSubmit(): void {
    if (this.saving() || this.anyUploading()) return;
    this.checked.set(new Set(this.steps.map((s) => s.id)));
    const first = firstStepWithError(this.errors());
    if (first) {
      this.stepIndex.set(this.steps.findIndex((s) => s.id === first));
      this.message.set({ text: 'Please fix the highlighted details.', error: true });
      return;
    }
    this.saving.set('submit');
    this.message.set(null);
    const request$ = this.editMode ? this.profiles.update(this.input()) : this.profiles.submit(this.input());
    request$.subscribe({
      next: (state) => {
        this.saving.set(null);
        this.apply(state, false);
        if (this.editMode) {
          this.message.set({ text: 'Your profile is updated.', error: false });
          this.navCtrl.navigateBack('/tailor/dashboard');
        } else {
          this.navCtrl.navigateRoot('/tailor/dashboard', { replaceUrl: true });
        }
      },
      error: (err) => this.failed(err),
    });
  }

  /* ------------------------------------------------------------ Photos */

  public onPick(slot: Slot, file: File): void {
    const purpose: MediaPurpose = slot === 'profile' ? 'tailor_profile' : slot === 'logo' ? 'shop_logo' : 'shop_gallery';
    if (slot === 'gallery' && this.galleryFull()) {
      this.imageErrors.update((e) => ({ ...e, gallery: `You can add up to ${this.limits.galleryMax} shop photos.` }));
      return;
    }
    this.uploading.update((u) => ({ ...u, [slot]: true }));
    this.imageErrors.update((e) => ({ ...e, [slot]: undefined }));
    this.profiles.uploadImage(file, purpose).subscribe({
      next: (image) => {
        this.urls.update((u) => ({ ...u, [image.id]: image.url }));
        if (slot === 'profile') this.set('profileImageId', image.id);
        else if (slot === 'logo') this.set('logoImageId', image.id);
        else this.set('galleryImageIds', [...this.input().galleryImageIds, image.id]);
        this.uploading.update((u) => ({ ...u, [slot]: false }));
      },
      error: (err) => {
        this.uploading.update((u) => ({ ...u, [slot]: false }));
        this.imageErrors.update((e) => ({ ...e, [slot]: errorMessage(err) }));
      },
    });
  }

  public onGalleryFiles(event: Event): void {
    const el = event.target as HTMLInputElement;
    const files = [...(el.files ?? [])];
    el.value = '';
    const room = this.limits.galleryMax - this.input().galleryImageIds.length;
    files.slice(0, Math.max(room, 0)).forEach((f) => this.onPick('gallery', f));
    if (files.length > room) this.imageErrors.update((e) => ({ ...e, gallery: `You can add up to ${this.limits.galleryMax} shop photos.` }));
  }

  public removeGallery(id: string): void {
    this.set('galleryImageIds', this.input().galleryImageIds.filter((x) => x !== id));
  }

  public url(id: string | null): string | null {
    return id ? (this.urls()[id] ?? null) : null;
  }

  /* ---------------------------------------------------------- Location */

  /** Fills the shop location from the device (and the empty address fields from the address lookup). */
  public onUseLocation(): void {
    if (this.locating()) return;
    this.locating.set(true);
    this.locationMessage.set(null);
    this.address.detectCurrentLocation().subscribe({
      next: (result) => {
        if (result.status === 'locating' || result.status === 'idle') return;
        this.locating.set(false);
        if (result.status !== 'found') {
          this.locationMessage.set(LOCATION_FAILURE[result.status]);
          return;
        }
        this.set('coordinates', result.point);
        const s = result.suggestion;
        if (s) {
          const i = this.input();
          const fill = (key: 'addressLine' | 'locality' | 'city' | 'pinCode' | 'state', value: string) => {
            if (!i[key].trim() && value.trim()) this.set(key, value.trim());
          };
          // line2 is "road, area" from the lookup: the road goes to the address line, the area is the locality.
          const parts = s.line2.split(',').map((p) => p.trim()).filter(Boolean);
          fill('addressLine', s.line1.trim() || parts.slice(0, -1).join(', '));
          fill('locality', parts[parts.length - 1] ?? '');
          fill('city', s.city);
          fill('pinCode', s.postalCode);
          if (this.states().includes(s.state)) fill('state', s.state);
          this.fillStateFromPin(); // the lookup's state may be missing or spelled differently
        }
        this.locationMessage.set(s ? 'Location added. Check the address below.' : 'Location added. Please enter the address.');
      },
      error: () => {
        this.locating.set(false);
        this.locationMessage.set(LOCATION_FAILURE.unavailable);
      },
    });
  }

  public clearLocation(): void {
    this.set('coordinates', null);
    this.locationMessage.set(null);
  }

  /* ----------------------------------------------------------- Helpers */

  private checkStep(step: TailorProfileStep): boolean {
    this.checked.update((c) => new Set([...c, step]));
    if (this.anyUploading()) {
      this.message.set({ text: 'Please wait for the photo upload to finish.', error: true });
      return false;
    }
    const errors = stepErrors(step, this.errors());
    if (errors.length) {
      this.message.set({ text: 'Please fix the highlighted details.', error: true });
      return false;
    }
    this.message.set(null);
    return true;
  }

  private saveDraft(currentStep: TailorProfileStep, then: () => void): void {
    if (this.saving()) return;
    this.saving.set('draft');
    this.profiles.saveDraft(this.input(), currentStep).subscribe({
      next: () => {
        this.saving.set(null);
        then();
      },
      error: (err) => this.failed(err),
    });
  }

  private failed(err: unknown): void {
    this.saving.set(null);
    const details: ApiFieldError[] = err instanceof ApiError ? err.details : [];
    if (details.length) {
      this.serverErrors.set(Object.fromEntries(details.map((d) => [d.field, d.message])));
      const first = firstStepWithError(details);
      if (first) this.stepIndex.set(this.steps.findIndex((s) => s.id === first));
    }
    this.message.set({ text: errorMessage(err), error: true });
  }

  /** Shows a saved profile (resume the draft at its step, or edit). */
  private apply(state: TailorProfileStateDto, moveToStep = true): void {
    const refs = [state.profile?.profileImage, state.shop?.logo, ...(state.shop?.images ?? [])].filter((r) => !!r);
    this.urls.update((u) => ({ ...u, ...Object.fromEntries(refs.map((r) => [r!.id, r!.url])) }));
    if (state.profile) this.input.set(inputOf(state.profile, state.shop));
    else this.input.update((i) => ({ ...i, fullName: i.fullName || this.user()?.name || '', email: i.email || this.user()?.email || '' }));
    if (moveToStep && !this.editMode && state.profile) {
      const at = this.steps.findIndex((s) => s.id === state.profile!.currentStep);
      this.stepIndex.set(Math.max(at, 0));
    }
  }
}

const LOCATION_FAILURE: Record<'denied' | 'unavailable' | 'timeout' | 'unsupported', string> = {
  denied: 'Location access is off. Allow it in your browser or phone settings, or enter the address below.',
  unavailable: "We couldn't find your location. Please enter the address below.",
  timeout: 'Finding your location took too long. Try again or enter the address below.',
  unsupported: 'This device cannot share its location here. Please enter the address below.',
};
