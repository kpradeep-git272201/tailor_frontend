import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AsyncPipe, DatePipe, DecimalPipe } from '@angular/common';
import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular';
import { map, of, switchMap } from 'rxjs';
import { TailorService } from '../../services/tailor.service';
import { TailorAssignmentService } from '../../services/tailor-assignment.service';
import { AddressService } from '../../../customer/services/address.service';
import { formatAddressInline } from '../../../customer/utils/address.utils';
import { sortByDistance } from '../../../../shared/utils/geo.utils';
import { Tailor } from '../../models/tailor.models';
import { TailorQuote } from '../../models/stitching-schedule.models';

@Component({
  selector: 'app-tailor-list',
  templateUrl: './tailor-list.page.html',
  styleUrls: ['./tailor-list.page.scss'],
  standalone: true,
  imports: [IonContent, AsyncPipe, DecimalPipe, DatePipe, MediaUrlPipe],
})
export class TailorListPage implements OnInit {
  private readonly router = inject(Router);
  private readonly tailorService = inject(TailorService);
  private readonly route = inject(ActivatedRoute);
  private readonly navCtrl = inject(NavController);
  private readonly assignment = inject(TailorAssignmentService);
  private readonly addressService = inject(AddressService);
  private readonly destroyRef = inject(DestroyRef);

  /** Delivery address: the reference point of the distances shown (AddressService). */
  public readonly deliveryAddress = toSignal(this.addressService.selectedAddress$, { initialValue: null });
  public readonly deliveryAddressText = computed(() => {
    const a = this.deliveryAddress();
    return a ? formatAddressInline(a) : '';
  });
  public readonly hasDeliveryPoint = computed(() => !!this.deliveryAddress()?.coordinates);

  /**
   * Pick mode: opened from the Shopping Bag's "Book Tailor" (?assign=manual)
   * with cards selected. Each tailor gets a "Select Tailor" button.
   */
  private readonly assignMode = toSignal(this.route.queryParamMap.pipe(map((p) => p.get('assign'))), {
    initialValue: null,
  });
  public readonly pickCount = computed(() =>
    this.assignMode() === 'manual' ? this.assignment.selectedCartItemIds().length : 0
  );
  public readonly isPicking = computed(() => this.pickCount() > 0);

  /** The tailor whose shop details (description, hours, photos) are open. */
  public readonly expandedId = signal<string | null>(null);

  public hasShopDetails(t: Tailor): boolean {
    return !!(t.shopDescription || t.openingHours || t.shopImageUrls?.length);
  }

  public onToggleShop(id: string): void {
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  /**
   * Pick mode: each tailor's stitching total and tentative delivery date for the
   * selected cards (TailorAssignmentService.getTailorQuotes), keyed by tailorId.
   */
  public readonly quotes = toSignal(
    this.route.queryParamMap.pipe(
      switchMap((p) => (p.get('assign') === 'manual' ? this.assignment.getTailorQuotes() : of(new Map<string, TailorQuote>())))
    ),
    { initialValue: new Map<string, TailorQuote>() }
  );

  public readonly tailors = signal<Tailor[]>([]);
  public readonly filteredTailors = signal<Tailor[]>([]);
  public readonly selectedFilter = signal<string>('all');
  public readonly searchQuery = signal<string>('');
  public readonly isLoading = signal<boolean>(true);

  public readonly filters = [
    { id: 'all', label: 'All Tailors' },
    { id: 'suits', label: 'Suits & Formal' },
    { id: 'ethnic', label: "Ethnic & Women's" },
    { id: 'express', label: 'Express Available' },
  ];

  public ngOnInit(): void {
    this.loadTailors();
  }

  /** Loads the tailors with their distance from the delivery address; reloads when the address changes. */
  public loadTailors(): void {
    this.isLoading.set(true);
    this.addressService.deliveryPoint$
      .pipe(
        switchMap((point) => this.tailorService.getTailors(point)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (data) => {
          this.tailors.set(data);
          this.applyFilter();
          this.isLoading.set(false);
        },
        error: () => {
          this.isLoading.set(false);
        },
      });
  }

  public onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.searchQuery.set(target.value);
    this.applyFilter();
  }

  public onSelectFilter(filterId: string): void {
    this.selectedFilter.set(filterId);
    this.applyFilter();
  }

  public applyFilter(): void {
    let result = this.tailors();
    const query = this.searchQuery().trim().toLowerCase();
    const filter = this.selectedFilter();

    if (filter === 'suits') {
      result = result.filter(
        (t) =>
          t.specialty.toLowerCase().includes('suit') ||
          t.specialty.toLowerCase().includes('tuxedo') ||
          t.specialty.toLowerCase().includes('shirt')
      );
    } else if (filter === 'ethnic') {
      result = result.filter(
        (t) =>
          t.specialty.toLowerCase().includes('ethnic') ||
          t.specialty.toLowerCase().includes('blouse') ||
          t.specialty.toLowerCase().includes('kurta')
      );
    } else if (filter === 'express') {
      result = result.filter((t) => t.availability.status === 'available_today');
    }

    if (query) {
      result = result.filter(
        (t) =>
          t.name.toLowerCase().includes(query) ||
          t.specialty.toLowerCase().includes(query) ||
          (t.location && t.location.toLowerCase().includes(query))
      );
    }

    // Nearest first when distances are known (tailors without one keep their order at the end).
    this.filteredTailors.set(sortByDistance(result));
  }

  public onGoBack(): void {
    if (this.assignMode() === 'manual') {
      this.navCtrl.navigateBack('/bag');
      return;
    }
    this.router.navigate(['/home']);
  }

  /** Book Tailor: assigns this tailor to the selected bag cards and returns to the bag. */
  public onPickTailor(tailor: Tailor): void {
    if (tailor.deliveryArea === 'outside') return; // does not deliver to the selected address
    this.assignment.assignTailor(tailor.id).subscribe(() => this.navCtrl.navigateBack('/bag'));
  }

  public onSelectTab(tabId: string): void {
    if (tabId === 'home') {
      this.router.navigate(['/home']);
    } else if (tabId === 'fabric') {
      this.router.navigate(['/fabrics']);
    } else if (tabId === 'menu') {
      this.router.navigate(['/account']);
    }
  }
}
