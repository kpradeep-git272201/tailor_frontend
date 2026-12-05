import { Component, inject, signal } from '@angular/core';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { errorMessage } from '../../../../core/api/api.models';
import { PriceRow, TailorAccountService } from '../../../../core/services/tailor-account.service';
import { toMinorUnits } from '../../../../core/utils/bag-pricing.utils';
import { priceErrors } from '../../../../core/utils/tailor-order.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

interface EditRow {
  row: PriceRow;
  /** Text in the price box (rupees). */
  value: string;
  isActive: boolean;
  saving: boolean;
  error: string | null;
  saved: boolean;
}

/**
 * Stitching prices — /tailor/pricing.
 * The tailor's stitching price for each article and whether they take it.
 * Customers' bag totals use these prices (tailors/tailor-pricing.json in the mock).
 */
@Component({
  selector: 'app-tailor-pricing',
  templateUrl: './tailor-pricing.page.html',
  styleUrls: ['./tailor-pricing.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent],
})
export class TailorPricingPage {
  private readonly account = inject(TailorAccountService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });

  public readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  public readonly loadError = signal<string | null>(null);
  public readonly rows = signal<EditRow[]>([]);

  constructor() {
    this.load();
  }

  public load(): void {
    this.status.set('loading');
    this.account.getPriceList().subscribe({
      next: (list) => {
        this.rows.set(list.map((row) => ({ row, value: row.price === null ? '' : String(row.price), isActive: row.isActive, saving: false, error: null, saved: false })));
        this.status.set('ready');
      },
      error: (err) => {
        this.loadError.set(errorMessage(err));
        this.status.set('error');
      },
    });
  }

  public onInput(id: string, value: string): void {
    this.patch(id, { value, error: null, saved: false });
  }

  public onToggle(id: string): void {
    const r = this.find(id);
    if (r) this.patch(id, { isActive: !r.isActive, saved: false });
  }

  public isDirty(r: EditRow): boolean {
    return r.value !== (r.row.price === null ? '' : String(r.row.price)) || r.isActive !== r.row.isActive;
  }

  public onSave(id: string): void {
    const r = this.find(id);
    if (!r || r.saving) return;
    const rupees = Number(r.value);
    const error = r.value.trim() === '' || !Number.isFinite(rupees) ? 'Enter a price in whole rupees' : (priceErrors(toMinorUnits(rupees))[0]?.message ?? null);
    if (error) {
      this.patch(id, { error });
      return;
    }
    this.patch(id, { saving: true, error: null });
    this.account.updatePrice(id, rupees, r.isActive).subscribe({
      next: (record) => {
        const row: PriceRow = { ...r.row, record, price: rupees, isActive: record.isActive };
        this.patch(id, { row, value: String(rupees), isActive: record.isActive, saving: false, saved: true });
      },
      error: (err) => this.patch(id, { saving: false, error: errorMessage(err) }),
    });
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/tailor/menu');
  }

  private find(id: string): EditRow | undefined {
    return this.rows().find((r) => r.row.article.id === id);
  }

  private patch(id: string, change: Partial<EditRow>): void {
    this.rows.update((list) => list.map((r) => (r.row.article.id === id ? { ...r, ...change } : r)));
  }
}
