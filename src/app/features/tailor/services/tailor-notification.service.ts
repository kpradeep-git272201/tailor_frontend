import { Injectable, inject } from '@angular/core';
import { Observable, Subject, map, switchMap, take, tap } from 'rxjs';
import { Page } from '../../../core/api/api.models';
import { TailorApi } from '../data/tailor.api';
import { TailorNotificationDto } from '../models/tailor-portal.models';

/** TailorNotificationService — the tailor's notifications and their read state. */
@Injectable({
  providedIn: 'root',
})
export class TailorNotificationService {
  private readonly api = inject(TailorApi);
  private readonly changed$ = new Subject<void>();

  public readonly changes$ = this.changed$.asObservable();

  public list(page = 1, pageSize = 20): Observable<Page<TailorNotificationDto>> {
    return this.api.listNotifications({ page, pageSize });
  }

  public getUnreadCount(): Observable<number> {
    return this.api.listNotifications({ page: 1, pageSize: 100 }).pipe(map((p) => p.items.filter((n) => !n.readAt).length));
  }

  public markRead(ids: readonly string[]): Observable<number> {
    return this.api.markNotificationsRead(ids).pipe(
      map((r) => r.updated),
      tap(() => this.changed$.next())
    );
  }

  public markAllRead(): Observable<number> {
    return this.list(1, 100).pipe(
      take(1),
      switchMap((p) => this.markRead(p.items.filter((n) => !n.readAt).map((n) => n.id)))
    );
  }
}
