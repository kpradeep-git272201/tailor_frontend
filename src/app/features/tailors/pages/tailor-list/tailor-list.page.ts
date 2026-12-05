import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular';
import { map } from 'rxjs';
import { TailorService } from '../../../../core/services/tailor.service';
import { TailorAssignmentService } from '../../../../core/services/tailor-assignment.service';
import { TopRatedTailor } from '../../../../core/models/home.models';

@Component({
  selector: 'app-tailor-list',
  templateUrl: './tailor-list.page.html',
  styleUrls: ['./tailor-list.page.scss'],
  standalone: true,
  imports: [IonContent],
})
export class TailorListPage implements OnInit {
  private readonly router = inject(Router);
  private readonly tailorService = inject(TailorService);
  private readonly route = inject(ActivatedRoute);
  private readonly navCtrl = inject(NavController);
  private readonly assignment = inject(TailorAssignmentService);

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

  public readonly tailors = signal<TopRatedTailor[]>([]);
  public readonly filteredTailors = signal<TopRatedTailor[]>([]);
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

  public loadTailors(): void {
    this.isLoading.set(true);
    this.tailorService.getTailors().subscribe({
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
      result = result.filter((t) =>
        t.availability?.toLowerCase().includes('today')
      );
    }

    if (query) {
      result = result.filter(
        (t) =>
          t.name.toLowerCase().includes(query) ||
          t.specialty.toLowerCase().includes(query) ||
          (t.location && t.location.toLowerCase().includes(query))
      );
    }

    this.filteredTailors.set(result);
  }

  public onGoBack(): void {
    if (this.assignMode() === 'manual') {
      this.navCtrl.navigateBack('/bag');
      return;
    }
    this.router.navigate(['/home']);
  }

  /** Book Tailor: assigns this tailor to the selected bag cards and returns to the bag. */
  public onPickTailor(tailor: TopRatedTailor): void {
    this.assignment.assignTailor(tailor.id).subscribe(() => this.navCtrl.navigateBack('/bag'));
  }

  public onSelectTab(tabId: string): void {
    if (tabId === 'home') {
      this.router.navigate(['/home']);
    } else if (tabId === 'fabric') {
      this.router.navigate(['/fabrics']);
    }
  }
}
