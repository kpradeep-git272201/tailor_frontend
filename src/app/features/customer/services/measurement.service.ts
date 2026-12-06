import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest, defer, map, take } from 'rxjs';
import { MeasurementInput, MeasurementProfile, MeasurementTemplate } from '../models/account.models';
import { cleanMeasurementValues, measurementErrors } from '../utils/account.utils';
import { newUuid } from '../../../shared/utils/id.utils';
import { currentTemplate, numberTemplate } from '../../measurements/utils/measurement-workflow.utils';
import { isArray, readStore, writeStore } from '../../../shared/utils/local-store.utils';
import { AuthService } from '../../../core/auth/auth.service';
import { MockDataService } from '../../../core/mock/mock-data.service';

/** The measurements were refused; `errors` maps `name` / field ids to messages. */
export class MeasurementValidationError extends Error {
  constructor(public readonly errors: Record<string, string>) {
    super(Object.values(errors)[0] ?? 'The measurements could not be saved.');
    this.name = 'MeasurementValidationError';
  }
}

/**
 * MeasurementService — My Measurements.
 *
 * Fields per article come from measurements/measurement-templates.json.
 * The signed-in user's saved sets are kept on this device (localStorage) until
 * the API exists. Future API: GET/POST /api/v1/me/measurements,
 * PUT/DELETE /api/v1/me/measurements/{id}.
 */
@Injectable({
  providedIn: 'root',
})
export class MeasurementService {
  public static readonly STORAGE_KEY = 'tailor_app_measurements';

  private readonly auth = inject(AuthService);
  private readonly mockData = inject(MockDataService);
  private readonly templatesPath = 'measurements/measurement-templates.json';
  private readonly store$ = new BehaviorSubject<MeasurementProfile[]>(
    readStore<unknown[]>(MeasurementService.STORAGE_KEY, [], isArray).filter(
      (m): m is MeasurementProfile =>
        !!m && typeof (m as MeasurementProfile).id === 'string' && typeof (m as MeasurementProfile).values === 'object'
    )
  );

  /** Every template version (orders keep the version they were measured with); null if they could not be loaded. */
  public getTemplates(): Observable<MeasurementTemplate[] | null> {
    return this.mockData.load<MeasurementTemplate[] | null>(this.templatesPath, null).pipe(map((t) => (Array.isArray(t) ? t : null)));
  }

  /**
   * The current template of each article, number fields only (what a saved set holds),
   * in file order; null if they could not be loaded.
   */
  public getCurrentTemplates(): Observable<MeasurementTemplate[] | null> {
    return this.getTemplates().pipe(
      map((all) => {
        if (!all) return null;
        const articles = [...new Set(all.map((t) => t.articleId))];
        return articles.map((id) => currentTemplate(all, id)).filter((t): t is MeasurementTemplate => !!t).map(numberTemplate);
      })
    );
  }

  /** The signed-in user's sets, most recently changed first. Re-emits on every change. */
  public getMeasurements(): Observable<MeasurementProfile[]> {
    return defer(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      return this.store$.pipe(
        map((all) => all.filter((m) => m.userId === userId).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)))
      );
    });
  }

  public getMeasurement(id: string): Observable<MeasurementProfile | null> {
    return this.getMeasurements().pipe(map((list) => list.find((m) => m.id === id) ?? null));
  }

  /**
   * Saves a new set (no `id`) or changes one. Errors with MeasurementValidationError.
   */
  public saveMeasurement(input: MeasurementInput, id?: string): Observable<MeasurementProfile> {
    return combineLatest([this.getCurrentTemplates(), this.getMeasurements()]).pipe(
      take(1),
      map(([templates, mine]) => {
        const userId = this.auth.currentUser()?.id;
        if (!userId) throw new MeasurementValidationError({ session: 'Please sign in to save measurements.' });
        const template = templates?.find((t) => t.articleId === input.articleId);
        if (!template) throw new MeasurementValidationError({ articleId: 'Measurements for this article are not available.' });
        const errors = measurementErrors(template, input);
        if (Object.keys(errors).length) throw new MeasurementValidationError(errors);
        const existing = id ? mine.find((m) => m.id === id) : undefined;
        if (id && !existing) throw new MeasurementValidationError({ id: 'These measurements were not found.' });
        const now = new Date().toISOString();
        const saved: MeasurementProfile = {
          id: existing?.id ?? `msr_${newUuid()}`,
          userId,
          articleId: input.articleId,
          name: input.name.trim(),
          unit: input.unit,
          values: cleanMeasurementValues(template, input.values),
          notes: input.notes.trim(),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        this.commit([...this.store$.value.filter((m) => m.id !== saved.id), saved]);
        return saved;
      })
    );
  }

  /** Deletes one of the user's sets. Returns false when it was not found. */
  public deleteMeasurement(id: string): boolean {
    const userId = this.auth.currentUser()?.id ?? null;
    const next = this.store$.value.filter((m) => !(m.id === id && m.userId === userId));
    if (next.length === this.store$.value.length) return false;
    this.commit(next);
    return true;
  }

  /** Removes every set of `userId` (account deletion). */
  public clearForUser(userId: string): void {
    this.commit(this.store$.value.filter((m) => m.userId !== userId));
  }

  private commit(list: MeasurementProfile[]): void {
    this.store$.next(list);
    writeStore(MeasurementService.STORAGE_KEY, list);
  }
}
