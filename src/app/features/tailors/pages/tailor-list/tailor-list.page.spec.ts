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
import { TopRatedTailor } from '../../../../core/models/home.models';

describe('TailorListPage', () => {
  let component: TailorListPage;
  let fixture: ComponentFixture<TailorListPage>;
  let router: Router;
  let tailorService: TailorService;

  const mockTailors: TopRatedTailor[] = [
    {
      id: 'tailor_rajesh',
      name: 'Master Rajesh',
      specialty: 'Suits, Shirts & Kurtas',
      experience: '18+ yrs exp',
      rating: 4.9,
      distance: '1.2 km away',
      imageUrl: 'assets/images/home/tailor_expert_1.jpg',
      availability: 'Available Today',
    },
    {
      id: 'tailor_ananya',
      name: 'Ananya Boutique',
      specialty: "Women's Ethnic & Blouses",
      experience: '12+ yrs exp',
      rating: 4.8,
      distance: '2.4 km away',
      imageUrl: 'assets/images/home/service_without_fabric.jpg',
      availability: 'Next Slot: Tomorrow',
    },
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
    let assignment: { selectedCartItemIds: ReturnType<typeof signal<string[]>>; assignTailor: ReturnType<typeof vi.fn> };

    async function open(assign: string | null, selected: string[]) {
      TestBed.resetTestingModule();
      navCtrl = { navigateBack: vi.fn() };
      assignment = { selectedCartItemIds: signal(selected), assignTailor: vi.fn().mockReturnValue(of([{ id: 'a1' }])) };
      await TestBed.configureTestingModule({
        imports: [TailorListPage],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(assign ? { assign } : {})) } },
          { provide: NavController, useValue: navCtrl },
          { provide: TailorService, useValue: { getTailors: () => of(mockTailors) } },
          { provide: TailorAssignmentService, useValue: assignment },
        ],
      }).compileComponents();
      const f = TestBed.createComponent(TailorListPage);
      f.detectChanges();
      return f;
    }

    it('should show the banner and a Select Tailor button per tailor', async () => {
      const f = await open('manual', ['c1', 'c2']);
      const el: HTMLElement = f.nativeElement;
      expect(el.querySelector('.pick-banner')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Choose a tailor for 2 selected articles in your bag');
      expect(el.querySelectorAll('.select-tailor-btn').length).toBe(2);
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
