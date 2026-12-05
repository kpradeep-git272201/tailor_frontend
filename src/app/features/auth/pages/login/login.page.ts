import {
  Component,
  ChangeDetectionStrategy,
  signal,
  inject,
  DestroyRef,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../../core/auth/auth.service';
import { PendingBagActionService } from '../../../shopping-bag/services/pending-bag-action.service';

/**
 * Mobile-number entry screen. OTP entry and verification live in OtpPage (/otp).
 */
@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, IonContent, IonSpinner],
})
export class LoginPage {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pendingBag = inject(PendingBagActionService);

  // Component reactive states
  public readonly isLoading = signal<boolean>(false);
  public readonly errorMessage = signal<string | null>(null);

  // Country config
  public readonly countryCode = '+91';
  public readonly testMobileHint = '9999999999';

  // Mobile number form
  public readonly mobileForm = new FormGroup({
    mobile: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern('^[6-9][0-9]{9}$'),
      ],
    }),
  });

  /**
   * Sanitizes mobile number input to allow only digits up to 10 chars.
   */
  public onMobileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const cleaned = input.value.replace(/\D/g, '').slice(0, 10);
    this.mobileForm.controls.mobile.setValue(cleaned, { emitEvent: false });
    input.value = cleaned;
    this.clearErrors();
  }

  /**
   * Convenience helper for fast testing
   */
  public useTestMobile(): void {
    this.mobileForm.controls.mobile.setValue(this.testMobileHint);
    this.clearErrors();
  }

  /**
   * Request OTP for mobile number, then continue to the OTP screen.
   */
  public onGetOtp(): void {
    if (this.mobileForm.invalid || this.isLoading()) {
      this.mobileForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.clearErrors();

    const mobileNumber = this.mobileForm.controls.mobile.value;

    this.authService
      .requestOtp({
        countryCode: this.countryCode,
        mobileNumber,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isLoading.set(false);
          this.authService.setPendingMobile(mobileNumber);
          this.router.navigate(['/otp'], { queryParams: { mobile: mobileNumber } });
        },

        error: (err) => {
          this.isLoading.set(false);
          this.errorMessage.set(
            err.message || 'Unable to send OTP. Please check the mobile number.'
          );
        },
      });
  }

  /**
   * Skip authentication and continue as guest to Home page.
   * A pending Add to Bag is dropped: the guest did not sign in.
   */
  public onSkip(): void {
    this.pendingBag.clear();
    this.router.navigate(['/home']);
  }

  private clearErrors(): void {
    this.errorMessage.set(null);
  }
}
