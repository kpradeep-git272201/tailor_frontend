import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter, Router, convertToParamMap } from '@angular/router';
import { signal } from '@angular/core';
import { TailorAssignmentService } from '../../../../core/services/tailor-assignment.service';
import { of } from 'rxjs';
import { NavController } from '@ionic/angular';
import { TailorListPage } from './tailor-list.page';
import { TailorService } from '../../../../core/services/tailor.service';
import { Tailor } from '../../../../core/models/tailor.models';
import { makeTailor } from '../../../../core/testing/mock-tailors';
import { AddressService } from '../../../../core/services/address.service';
import { makeAddress } from '../../../../core/testing/mock-checkout';

describe('TailorListPage', () => {
  let component: TailorListPage;
  let fixture: ComponentFixture<TailorListPage>;
  let router: Router;
  let tailorService: TailorService;

  const mockTailors: Tailor[] = [
    makeTailor({
      id: 'tailor_rajesh', name: 'Master Rajesh', specialty: 'Suits, Shirts & Kurtas', experienceYears: 18, rating: 4.9,
      imageUrl: 'assets/images/home/tailor_expert_1.jpg', availability: { status: 'available_today', nextAvailableAt: null },
    }),
    makeTailor({
      id: 'tailor_ananya', name: 'Ananya Boutique', specialty: "Women's Ethnic & Blouses", experienceYears: 12, rating: 4.8,
      imageUrl: 'assets/images/home/service_without_fabric.jpg', availability: { status: 'next_day', nextAvailableAt: null },
    }),
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TailorListPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: NavController, useValue: { navigateBack: vi.fn() } },
        {
          provide: TailorService,
          useValue: {
            getTailors: vi.fn().mockReturnValue(of(mockTailors)),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TailorListPage);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    tailorService = TestBed.inject(TailorService);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load tailors on init', () => {
    expect(tailorService.getTailors).toHaveBeenCalled();
    expect(component.tailors().length).toBe(2);
    expect(component.filteredTailors().length).toBe(2);
  });

  it('should filter tailors by specialty', () => {
    component.onSelectFilter('suits');
    expect(component.selectedFilter()).toBe('suits');
    expect(component.filteredTailors().length).toBe(1);
    expect(component.filteredTailors()[0].name).toBe('Master Rajesh');
  });

  it('should filter tailors by search query', () => {
    const event = { target: { value: 'ananya' } } as unknown as Event;
    component.onSearchInput(event);
    expect(component.filteredTailors().length).toBe(1);
    expect(component.filteredTailors()[0].name).toBe('Ananya Boutique');
  });

  it('should navigate back to /home on onGoBack', () => {
    const navigateSpy = vi.spyOn(router, 'navigate');
    component.onGoBack();
    expect(navigateSpy).toHaveBeenCalledWith(['/home']);
  });

  it('should navigate on tab selection', () => {
    const navigateSpy = vi.spyOn(router, 'navigate');
    component.onSelectTab('home');
    expect(navigateSpy).toHaveBeenCalledWith(['/home']);
  });

  describe('Book Tailor (pick mode)', () => {
    let navCtrl: { navigateBack: ReturnType<typeof vi.fn> };
    let assignment: {
      selectedCartItemIds: ReturnType<typeof signal<string[]>>;
      assignTailor: ReturnType<typeof vi.fn>;
      getTailorQuotes: ReturnType<typeof vi.fn>;
    };
    const quotes = new Map([
      ['tailor_rajesh', { tailorId: 'tailor_rajesh', lineCount: 2, stitchingTotal: 1598, standardRateCount: 1, unpricedCount: 0, deliveryDate: '2026-12-10' }],
      ['tailor_ananya', { tailorId: 'tailor_ananya', lineCount: 2, stitchingTotal: 649, standardRateCount: 0, unpricedCount: 1, deliveryDate: null }],
    ]);

    const home = makeAddress();
    let tailors: Tailor[] = mockTailors;

    async function open(assign: string | null, selected: string[], address = home) {
      TestBed.resetTestingModule();
      navCtrl = { navigateBack: vi.fn() };
      assignment = {
        selectedCartItemIds: signal(selected),
        assignTailor: vi.fn().mockReturnValue(of([{ id: 'a1' }])),
        getTailorQuotes: vi.fn().mockReturnValue(of(quotes)),
      };
      await TestBed.configureTestingModule({
        imports: [TailorListPage],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(assign ? { assign } : {})) } },
          { provide: NavController, useValue: navCtrl },
          { provide: TailorService, useValue: { getTailors: () => of(tailors) } },
          { provide: TailorAssignmentService, useValue: assignment },
          { provide: AddressService, useValue: { selectedAddress$: of(address), deliveryPoint$: of(address?.coordinates ?? null) } },
        ],
      }).compileComponents();
      const f = TestBed.createComponent(TailorListPage);
      f.detectChanges();
      return f;
    }

    it('should show the banner and a Select Tailor button per tailor', async () => {
      const f = await open('manual', ['c1', 'c2']);
      const el: HTMLElement = f.nativeElement;
      expect(el.querySelector('.pick-banner')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Choose a tailor for 2 selected articles in your bag Delivering to Flat 302, Shanti Apartments, MG Road, Pratap Pura, Near Collectorate, Agra, Uttar Pradesh 282001'
      );
      expect(el.querySelectorAll('.select-tailor-btn').length).toBe(2);
    });

    it('should show each tailor’s stitching total and delivery date for the selected articles', async () => {
      const f = await open('manual', ['c1', 'c2']);
      const cards = [...(f.nativeElement as HTMLElement).querySelectorAll('.tailor-card')];
      const read = (i: number, sel: string) => [...cards[i].querySelectorAll(sel)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
      expect(read(0, '.quote-price')).toEqual(['₹1,598']);
      expect(read(0, '.quote-date')).toEqual(['10 Dec 2026']);
      expect(read(0, '.pick-quote-note')).toEqual(['Standard rate for 1 article']);
      expect(read(1, '.quote-date')).toEqual(['To be confirmed']);
      expect(read(1, '.pick-quote-note')).toEqual(['Does not stitch 1 of the selected articles']);
    });

    it('should list tailors nearest first with their distance from the delivery address', async () => {
      // Rajesh 4.3 km, Ananya 1.5 km from the address; Vikram has no coordinates.
      tailors = [
        makeTailor({ id: 'tailor_rajesh', name: 'Master Rajesh', coordinates: { latitude: 27.1652, longitude: 78.0478 }, serviceRadiusKm: 8 }, [], home.coordinates),
        makeTailor({ id: 'tailor_vikram', name: 'Master Vikram', coordinates: null }, [], home.coordinates),
        makeTailor({ id: 'tailor_ananya', name: 'Ananya Boutique', coordinates: { latitude: 27.1995, longitude: 78.0065 }, serviceRadiusKm: 1 }, [], home.coordinates),
      ];
      try {
        const f = await open('manual', ['c1']);
        const el: HTMLElement = f.nativeElement;
        const names = [...el.querySelectorAll('.tailor-name')].map((n) => n.textContent?.trim());
        expect(names).toEqual(['Ananya Boutique', 'Master Rajesh', 'Master Vikram']);
        expect([...el.querySelectorAll('.tailor-dist')].map((n) => n.textContent?.trim())).toEqual(['1.5 km away', '4.3 km away', 'Distance unavailable']);
        expect(el.querySelector('.pick-address')?.textContent).toContain('Flat 302, Shanti Apartments');

        // Ananya delivers within 1 km only: she cannot be selected.
        const buttons = [...el.querySelectorAll<HTMLButtonElement>('.select-tailor-btn')];
        expect(buttons.map((b) => [b.textContent?.trim(), b.disabled])).toEqual([
          ['Outside Delivery Area', true], ['Select Tailor', false], ['Select Tailor', false],
        ]);
        expect(el.querySelectorAll('.out-of-area').length).toBe(1);
        f.componentInstance.onPickTailor(tailors[2]);
        expect(assignment.assignTailor).not.toHaveBeenCalled();
      } finally {
        tailors = mockTailors;
      }
    });

    it('should show no distance and ask for an address when there is none', async () => {
      const f = await open('manual', ['c1'], null as unknown as typeof home);
      const el: HTMLElement = f.nativeElement;
      expect(el.querySelector('.tailor-dist')).toBeNull();
      expect(el.querySelector('.pick-address')?.textContent).toContain('Add a delivery address');
    });

    it('should say the distance is unavailable when the address has no map location', async () => {
      const f = await open('manual', ['c1'], makeAddress({ coordinates: null }));
      const el: HTMLElement = f.nativeElement;
      expect([...el.querySelectorAll('.tailor-dist')].map((n) => n.textContent?.trim())).toEqual(['Distance unavailable', 'Distance unavailable']);
      expect(el.querySelector('.count-text')?.textContent?.trim()).toBe('Showing 2 expert tailors');
    });

    it('should not ask for quotes outside pick mode', async () => {
      const f = await open(null, ['c1']);
      expect(assignment.getTailorQuotes).not.toHaveBeenCalled();
      expect(f.nativeElement.querySelector('.pick-quote')).toBeNull();
    });

    it('should assign the chosen tailor to the selected cards and go back to the bag', async () => {
      const f = await open('manual', ['c1']);
      (f.nativeElement.querySelectorAll('.select-tailor-btn')[1] as HTMLButtonElement).click();
      expect(assignment.assignTailor).toHaveBeenCalledWith('tailor_ananya');
      expect(navCtrl.navigateBack).toHaveBeenCalledWith('/bag');
    });

    it('should go back to the bag from pick mode', async () => {
      const f = await open('manual', ['c1']);
      f.componentInstance.onGoBack();
      expect(navCtrl.navigateBack).toHaveBeenCalledWith('/bag');
    });

    it('should stay a normal list without a selection or outside pick mode', async () => {
      let f = await open('manual', []);
      expect(f.nativeElement.querySelector('.pick-banner')).toBeNull();
      f = await open(null, ['c1']);
      expect(f.nativeElement.querySelector('.select-tailor-btn')).toBeNull();
    });
  });
});
