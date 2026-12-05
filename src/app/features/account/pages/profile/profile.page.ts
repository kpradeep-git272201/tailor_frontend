import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { ProfileService, ProfileValidationError } from '../../../../core/services/profile.service';
import { ProfileField, initials, profileErrors } from '../../../../core/utils/account.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

/**
 * My Profile — /account/profile (signed-in users)
 *
 * Shows and edits the name, email and photo (ProfileService). The mobile number
 * is the verified login and is shown read-only.
 */
@Component({
  selector: 'app-profile',
  templateUrl: './profile.page.html',
  styleUrls: ['./profile.page.scss'],
  standalone: true,
  imports: [IonContent, ReactiveFormsModule, AppIconComponent],
})
export class ProfilePage {
  private readonly profile = inject(ProfileService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });

  public readonly user = this.profile.user;
  public readonly photo = signal<string | null>(this.user()?.photoUrl ?? null);
  public readonly photoBusy = signal(false);
  public readonly photoError = signal<string | null>(null);
  public readonly submitted = signal(false);
  public readonly saved = signal(false);
  public readonly saveError = signal<string | null>(null);

  public readonly form = new FormGroup({
    name: new FormControl(this.user()?.name ?? '', { nonNullable: true }),
    email: new FormControl(this.user()?.email ?? '', { nonNullable: true }),
  });

  private readonly values = signal(this.form.getRawValue());
  public readonly initials = computed(() => initials(this.values().name || this.user()?.name));
  public readonly errors = computed(() => profileErrors(this.values()));
  public readonly isDirty = computed(() => {
    const u = this.user();
    const v = this.values();
    return !!u && (v.name.trim() !== u.name || v.email.trim().toLowerCase() !== (u.email ?? '').toLowerCase() || this.photo() !== (u.photoUrl ?? null));
  });

  constructor() {
    this.form.valueChanges.subscribe(() => {
      this.values.set(this.form.getRawValue());
      this.saved.set(false);
    });
  }

  public fieldError(name: ProfileField): string | null {
    return this.submitted() || this.form.controls[name].touched ? (this.errors()[name] ?? null) : null;
  }

  public onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again
    if (!file) return;
    this.photoError.set(null);
    this.photoBusy.set(true);
    this.profile.preparePhoto(file).subscribe({
      next: (dataUrl) => {
        this.photo.set(dataUrl);
        this.photoBusy.set(false);
        this.saved.set(false);
      },
      error: (err: unknown) => {
        this.photoBusy.set(false);
        this.photoError.set(err instanceof ProfileValidationError ? err.message : 'This image could not be used.');
      },
    });
  }

  public onRemovePhoto(): void {
    this.photo.set(null);
    this.photoError.set(null);
    this.saved.set(false);
  }

  public onSave(): void {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    this.saveError.set(null);
    if (Object.keys(this.errors()).length) return;
    try {
      const v = this.form.getRawValue();
      const user = this.profile.saveProfile({ name: v.name, email: v.email, photoUrl: this.photo() });
      this.form.reset({ name: user.name, email: user.email }, { emitEvent: true });
      this.submitted.set(false);
      this.saved.set(true);
    } catch (err) {
      this.saveError.set(err instanceof Error ? err.message : 'Your profile could not be saved.');
    }
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account');
  }
}
