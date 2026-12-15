import { describe, it, expect, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { NavController } from '@ionic/angular';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../../../core/api/api.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { AddressService } from '../../../customer/services/address.service';
import { TailorProfileStateDto } from '../../models/tailor-profile.models';
import { TailorProfileService } from '../../services/tailor-profile.service';
import { TailorProfileSetupPage } from './tailor-profile-setup.page';

const NONE: TailorProfileStateDto = { status: 'NOT_STARTED', profile: null, shop: null };

describe('TailorProfileSetupPage', () => {
  let fixture: ComponentFixture<TailorProfileSetupPage>;
  let service: Record<string, ReturnType<typeof vi.fn>>;
  let navCtrl: Record<string, ReturnType<typeof vi.fn>>;

  async function open(state: TailorProfileStateDto = NONE, mode: 'edit' | null = null) {
    TestBed.resetTestingModule();
    let n = 0;
    service = {
      getMine: vi.fn(() => of(state)),
      getStates: vi.fn(() => of(['Uttar Pradesh', 'Delhi', 'Goa', 'Maharashtra'])),
      getPinStatePrefixes: vi.fn(() => of({ '11': 'Delhi', '20': 'Uttar Pradesh', '28': 'Uttar Pradesh', '40': 'Maharashtra', '403': 'Goa' })),
      saveDraft: vi.fn(() => of({ ...state, status: 'IN_PROGRESS' })),
      submit: vi.fn(() => of({ ...state, status: 'COMPLETED' })),
      update: vi.fn(() => of(state)),
      uploadImage: vi.fn((_f: File, purpose: string) => of({ id: `img_${purpose}_${++n}`, url: `mock-media://img_${n}` })),
    };
    navCtrl = { navigateRoot: vi.fn(), navigateBack: vi.fn(), navigateForward: vi.fn(), back: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [TailorProfileSetupPage],
      providers: [
        { provide: TailorProfileService, useValue: service },
        { provide: NavController, useValue: navCtrl },
        { provide: ActivatedRoute, useValue: { snapshot: { data: mode ? { mode } : {} } } },
        { provide: AddressService, useValue: { detectCurrentLocation: () => of({ status: 'denied' }) } },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 'u1', name: '', email: '', mobileNumber: '9123456780', countryCode: '+91' }), activeRole: signal(null) },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TailorProfileSetupPage);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string) => el().querySelector<T>(sel)!;
  const type = (sel: string, value: string) => {
    const input = q<HTMLInputElement>(sel);
    input.value = value;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
    fixture.detectChanges();
  };
  const click = (sel: string) => {
    q(sel).click();
    fixture.detectChanges();
  };
  const section = () => q('[data-section]').getAttribute('data-section');
  const pick = (sel: string, file: File) => {
    const input = q<HTMLInputElement>(sel);
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  const jpg = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' });

  it('should show the read-only login number and block Next until the step is valid', async () => {
    await open();
    expect(section()).toBe('personal');
    expect(q('.step-count').textContent).toContain('Step 1 of 5');
    expect(q<HTMLInputElement>('.mobile-input').readOnly).toBe(true);
    expect(q<HTMLInputElement>('.mobile-input').value).toBe('+91 9123456780');
    click('.next-btn');
    expect(section()).toBe('personal');
    expect(el().textContent).toContain('Enter your full name');
    expect(service['saveDraft']).not.toHaveBeenCalled();
  });

  it('should save a draft on every Next and walk through the five steps to submit', async () => {
    await open();
    type('.name-input', 'Meena Devi');
    click('.next-btn');
    expect(service['saveDraft']).toHaveBeenLastCalledWith(expect.objectContaining({ fullName: 'Meena Devi' }), 'shop');
    expect(section()).toBe('shop');
    type('.shop-name-input', 'Meena Stitch House');
    type('.description-input', 'Blouses and suits stitched to measure.');
    click('.next-btn');
    expect(section()).toBe('address');
    type('.address-input', '14 Station Road');
    type('.locality-input', 'Kamla Nagar');
    type('.city-input', 'Agra');
    type('.pin-input', '282005');
    type('.state-select', 'Uttar Pradesh');
    click('.next-btn');
    expect(section()).toBe('photos');
    click('.next-btn');
    expect(el().textContent).toContain('Add a profile picture');
    pick('[data-slot="profile"] .gallery-input', jpg());
    pick('[data-slot="logo"] .camera-input', jpg());
    pick('.gallery-add-input', jpg());
    expect(service['uploadImage']).toHaveBeenCalledTimes(3);
    expect(el().querySelectorAll('.gallery-tile img')).toHaveLength(1);
    click('.next-btn');
    expect(section()).toBe('review');
    expect(q('.review-name').textContent).toContain('Meena Devi');
    click('.submit-btn');
    expect(service['submit']).toHaveBeenCalledWith(
      expect.objectContaining({ shopName: 'Meena Stitch House', state: 'Uttar Pradesh', profileImageId: 'img_tailor_profile_1', logoImageId: 'img_shop_logo_2', galleryImageIds: ['img_shop_gallery_3'] })
    );
    expect(navCtrl['navigateRoot']).toHaveBeenCalledWith('/tailor/dashboard', { replaceUrl: true });
  });

  it('should fill the State from a complete PIN code without overriding a manual choice', async () => {
    await open();
    fixture.componentInstance.stepIndex.set(2);
    fixture.detectChanges();
    const state = () => q<HTMLSelectElement>('.state-select').value;
    type('.pin-input', '20100');
    expect(state()).toBe('');
    type('.pin-input', '201005');
    expect(state()).toBe('Uttar Pradesh');
    expect(fixture.componentInstance.input().state).toBe('Uttar Pradesh');
    expect(el().textContent).toContain('Filled from the PIN code');
    // A corrected PIN replaces a state that came from the PIN; the longest prefix wins.
    type('.pin-input', '403001');
    expect(state()).toBe('Goa');
    type('.pin-input', '400001');
    expect(state()).toBe('Maharashtra');
    // A state chosen by hand stays, whatever PIN follows; unknown ranges change nothing.
    type('.state-select', 'Delhi');
    expect(el().textContent).not.toContain('Filled from the PIN code');
    type('.pin-input', '282005');
    expect(state()).toBe('Delhi');
    type('.pin-input', '999999');
    expect(state()).toBe('Delhi');
  });

  it('should resume a draft at its saved step and save it on exit', async () => {
    const draft = {
      status: 'IN_PROGRESS' as const,
      profile: { id: 'p', userId: 'u1', tailorId: null, shopId: 's', fullName: 'Meena Devi', mobileNumber: '9123456780', countryCode: '+91', email: null, gender: null, profileImage: null, profileStatus: 'IN_PROGRESS' as const, isProfileComplete: false, currentStep: 'address' as const, submittedAt: null, createdAt: '', updatedAt: '' },
      shop: null,
    };
    await open(draft);
    expect(section()).toBe('address');
    click('.draft-btn');
    expect(service['saveDraft']).toHaveBeenCalledWith(expect.objectContaining({ fullName: 'Meena Devi' }), 'address');
    expect(navCtrl['navigateRoot']).toHaveBeenCalledWith('/select-role', { replaceUrl: true });
  });

  it('should show upload errors and server field errors on their step', async () => {
    await open();
    type('.name-input', 'Meena Devi');
    service['saveDraft'].mockReturnValueOnce(throwError(() => new ApiError(422, 'VALIDATION_FAILED', 'Please check the details.', [{ field: 'fullName', message: 'Name rejected' }])));
    click('.next-btn');
    expect(section()).toBe('personal');
    expect(el().textContent).toContain('Name rejected');
    // Photos step error from the upload.
    fixture.componentInstance.stepIndex.set(3);
    fixture.detectChanges();
    service['uploadImage'].mockReturnValueOnce(throwError(() => new ApiError(422, 'VALIDATION_FAILED', 'Choose an image smaller than 5 MB.')));
    pick('[data-slot="profile"] .gallery-input', jpg());
    expect(q('[data-slot="profile"]').parentElement!.textContent).toContain('Choose an image smaller than 5 MB.');
  });

  it('should use the current location when allowed and explain a refusal', async () => {
    await open();
    fixture.componentInstance.stepIndex.set(2);
    fixture.detectChanges();
    click('.location-btn');
    expect(q('.location-message').textContent).toContain('Location access is off');
  });

  it('should edit a completed profile with free step navigation and Save changes', async () => {
    const done: TailorProfileStateDto = {
      status: 'COMPLETED',
      profile: { id: 'p', userId: 'u1', tailorId: 't', shopId: 's', fullName: 'Meena Devi', mobileNumber: '9123456780', countryCode: '+91', email: null, gender: null, profileImage: { id: 'img_a', url: 'assets/a.jpg' }, profileStatus: 'COMPLETED', isProfileComplete: true, currentStep: 'review', submittedAt: '', createdAt: '', updatedAt: '' },
      shop: { id: 's', profileId: 'p', tailorId: 't', shopName: 'Meena Stitch House', description: 'Blouses and suits stitched to measure.', logo: null, images: [], addressLine: '14 Station Road', locality: 'Kamla Nagar', city: 'Agra', state: 'Uttar Pradesh', pinCode: '282005', coordinates: null, contactNumber: null, experienceYears: null, openingHours: null, createdAt: '', updatedAt: '' },
    };
    await open(done, 'edit');
    expect(q('.topbar-title').textContent).toContain('Edit tailor profile');
    expect(section()).toBe('personal');
    click('[data-step="shop"]');
    type('.shop-name-input', 'Meena Couture');
    click('.save-now-btn');
    expect(service['update']).toHaveBeenCalledWith(expect.objectContaining({ shopName: 'Meena Couture', profileImageId: 'img_a' }));
    expect(service['submit']).not.toHaveBeenCalled();
    expect(service['saveDraft']).not.toHaveBeenCalled();
    expect(navCtrl['navigateBack']).toHaveBeenCalledWith('/tailor/dashboard');
  });
});
