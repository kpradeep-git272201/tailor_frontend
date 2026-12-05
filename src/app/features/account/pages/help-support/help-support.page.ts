import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { BehaviorSubject, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { SupportService } from '../../../../core/services/support.service';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

/**
 * Help & Support — /account/help
 *
 * FAQs and contact details (support/help-center.json via SupportService), the
 * user's complaints, and a link to raise an order-related complaint. Contact
 * options appear only when configured.
 */
@Component({
  selector: 'app-help-support',
  templateUrl: './help-support.page.html',
  styleUrls: ['./help-support.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent],
})
export class HelpSupportPage {
  private readonly support = inject(SupportService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  private readonly auth = inject(AuthService);
  public readonly signedIn = computed(() => !!this.auth.currentUser());
  /** undefined while loading, null on error. */
  public readonly help = toSignal(this.reload$.pipe(switchMap(() => this.support.getHelpCenter().pipe(startWith(undefined)))), {
    initialValue: undefined,
  });
  public readonly tickets = toSignal(this.support.getTickets(), { initialValue: [] });

  public readonly faqGroups = computed(() => {
    const faqs = this.help()?.faqs ?? [];
    const categories = [...new Set(faqs.map((f) => f.category))];
    return categories.map((category) => ({ category, items: faqs.filter((f) => f.category === category) }));
  });

  public readonly contact = computed(() => {
    const c = this.help()?.contact;
    if (!c) return null;
    return {
      phone: c.phone ? { href: `tel:${c.phone}`, text: c.phone } : null,
      email: c.email ? { href: `mailto:${c.email}`, text: c.email } : null,
      whatsapp: c.whatsapp ? { href: `https://wa.me/${c.whatsapp.replace(/\D/g, '')}`, text: c.whatsapp } : null,
      hours: c.hours,
    };
  });
  public readonly hasContact = computed(() => {
    const c = this.contact();
    return !!c && !!(c.phone || c.email || c.whatsapp);
  });

  public onRaiseComplaint(): void {
    this.navCtrl.navigateForward('/account/help/complaint');
  }

  public onLogin(): void {
    this.navCtrl.navigateForward('/login');
  }

  public onOpenOrder(orderId: string): void {
    this.navCtrl.navigateForward(['/orders', orderId]);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account');
  }
}
