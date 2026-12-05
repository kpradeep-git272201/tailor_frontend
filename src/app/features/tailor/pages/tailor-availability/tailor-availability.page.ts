import { Component, inject, signal } from '@angular/core';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { ApiError, errorMessage } from '../../../../core/api/api.models';
import { TailorAvailabilityDto } from '../../../../core/models/tailor-portal.models';
import { Weekday } from '../../../../core/models/stitching-schedule.models';
import { TailorAccountService } from '../../../../core/services/tailor-account.service';
import { availabilityErrors } from '../../../../core/utils/tailor-order.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

const DAYS: { id: Weekday; label: string }[] = [
  { id: 'mon', label: 'Mon' },
  { id: 'tue', label: 'Tue' },
  { id: 'wed', label: 'Wed' },
  { id: 'thu', label: 'Thu' },
  { id: 'fri', label: 'Fri' },
  { id: 'sat', label: 'Sat' },
  { id: 'sun', label: 'Sun' },
];

/**
 * Availability & working hours — /tailor/availability.
 * Online/Offline (accepting new orders), working days, shop hours and daily
 * stitching capacity. Customers' delivery dates and tailor selection use these.
 */
@Component({
  selector: 'app-tailor-availability',
  templateUrl: './tailor-availability.page.html',
  styleUrls: ['./tailor-availability.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent],
})
export class TailorAvailabilityPage {
  private readonly account = inject(TailorAccountService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });

  public readonly days = DAYS;
  public readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  public readonly loadError = signal<string | null>(null);
  public readonly saved = signal<TailorAvailabilityDto | null>(null);

  public readonly online = signal(true);
  public readonly workingDays = signal<Weekday[]>([]);
  public readonly start = signal('10:00');
  public readonly end = signal('19:00');
  public readonly capacity = signal(8);

  public readonly saving = signal(false);
  public readonly tried = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly serverErrors = signal<Record<string, string>>({});

  constructor() {
    this.load();
  }

  public load(): void {
    this.status.set('loading');
    this.account.getAvailability().subscribe({
      next: (a) => {
        this.apply(a);
        this.status.set('ready');
      },
      error: (err) => {
        this.loadError.set(errorMessage(err));
        this.status.set('error');
      },
    });
  }

  public isDay(day: Weekday): boolean {
    return this.workingDays().includes(day);
  }

  public onToggleDay(day: Weekday): void {
    this.workingDays.update((list) => (list.includes(day) ? list.filter((d) => d !== day) : DAYS.map((d) => d.id).filter((d) => d === day || list.includes(d))));
  }

  public error(field: string): string | null {
    const local = this.tried() ? availabilityErrors(this.request()).find((e) => e.field === field)?.message : null;
    return local ?? this.serverErrors()[field] ?? null;
  }

  public onCapacity(value: string): void {
    this.capacity.set(Number(value));
  }

  public onSave(): void {
    this.tried.set(true);
    this.message.set(null);
    this.serverErrors.set({});
    if (availabilityErrors(this.request()).length || this.saving()) return;
    this.saving.set(true);
    this.account.updateAvailability(this.request()).subscribe({
      next: (a) => {
        this.saving.set(false);
        this.apply(a);
        this.message.set({ text: 'Availability saved. Customers see your new hours and dates.', error: false });
      },
      error: (err) => {
        this.saving.set(false);
        if (err instanceof ApiError) this.serverErrors.set(err.fieldErrors);
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/tailor/menu');
  }

  private request() {
    return {
      isAcceptingOrders: this.online(),
      workingDays: this.workingDays(),
      workingHours: { start: this.start(), end: this.end() },
      dailyCapacityHours: this.capacity(),
    };
  }

  private apply(a: TailorAvailabilityDto): void {
    this.saved.set(a);
    this.online.set(a.isAcceptingOrders);
    this.workingDays.set([...a.workingDays]);
    this.start.set(a.workingHours.start);
    this.end.set(a.workingHours.end);
    this.capacity.set(a.dailyCapacityHours);
  }
}
