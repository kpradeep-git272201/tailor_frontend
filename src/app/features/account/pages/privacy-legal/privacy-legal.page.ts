import { Component, computed, inject, signal } from '@angular/core';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { AccountService } from '../../../../core/services/account.service';
import { AuthService } from '../../../../core/services/auth.service';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';

/**
 * Privacy & Legal — /account/privacy
 *
 * Privacy Policy and Terms & Conditions (legal/legal-documents.json), and account
 * deletion: after typing DELETE to confirm, AccountService removes the user's data
 * and signs out.
 */
@Component({
  selector: 'app-privacy-legal',
  templateUrl: './privacy-legal.page.html',
  styleUrls: ['./privacy-legal.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent, ConfirmDialogComponent],
})
export class PrivacyLegalPage {
  private readonly account = inject(AccountService);
  private readonly auth = inject(AuthService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });

  public readonly signedIn = computed(() => !!this.auth.currentUser());
  public readonly confirmDelete = signal(false);
  public readonly deleting = signal(false);

  public onOpen(id: 'privacy' | 'terms'): void {
    this.navCtrl.navigateForward(['/account/legal', id]);
  }

  public onAskDelete(): void {
    this.confirmDelete.set(true);
  }

  public onCancelDelete(): void {
    this.confirmDelete.set(false);
  }

  public onConfirmDelete(): void {
    this.deleting.set(true);
    this.account.deleteAccount();
    this.deleting.set(false);
    this.confirmDelete.set(false);
    this.navCtrl.navigateRoot('/login', { replaceUrl: true });
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account');
  }
}
