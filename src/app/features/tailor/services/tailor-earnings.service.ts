import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Page } from '../../../core/api/api.models';
import { TailorApi } from '../data/tailor.api';
import { EarningTransactionDto, EarningsSummaryDto, TransactionQuery } from '../models/tailor-portal.models';

/** TailorEarningsService — earnings summary and the transaction history (order earnings and payouts). */
@Injectable({
  providedIn: 'root',
})
export class TailorEarningsService {
  private readonly api = inject(TailorApi);

  public getSummary(): Observable<EarningsSummaryDto> {
    return this.api.getEarningsSummary();
  }

  public getTransactions(query: TransactionQuery): Observable<Page<EarningTransactionDto>> {
    return this.api.listTransactions(query);
  }
}
