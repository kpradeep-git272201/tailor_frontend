import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { map, startWith, switchMap } from 'rxjs';
import { LegalDocument } from '../../../../core/models/account.models';
import { SupportService } from '../../../../core/services/support.service';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

/** Privacy Policy / Terms & Conditions — /account/legal/:id (legal/legal-documents.json). */
@Component({
  selector: 'app-legal-document',
  templateUrl: './legal-document.page.html',
  styleUrls: ['./legal-document.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent],
})
export class LegalDocumentPage {
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly support = inject(SupportService);

  /** 'loading' while loading; null on error; undefined when there is no such document. */
  private readonly doc = toSignal(
    inject(ActivatedRoute).paramMap.pipe(
      map((p) => p.get('id') ?? ''),
      switchMap((id) => this.support.getLegalDocument(id).pipe(startWith('loading' as const)))
    ),
    { initialValue: 'loading' as const }
  );

  public readonly state = computed<'loading' | 'error' | 'not_found' | 'ready'>(() => {
    const d = this.doc();
    return d === 'loading' ? 'loading' : d === null ? 'error' : d === undefined ? 'not_found' : 'ready';
  });
  public readonly document = computed<LegalDocument | null>(() => {
    const d = this.doc();
    return d && d !== 'loading' ? d : null;
  });

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account/privacy');
  }
}
