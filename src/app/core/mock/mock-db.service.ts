import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { isRecord, readStore, writeStore } from '../../shared/utils/local-store.utils';

type Row = { id: string };
type Tables = Record<string, Record<string, Row>>;

/**
 * MockDb — the writes of the mock backend, kept on this device.
 *
 * The mock data sources treat each JSON seed file as a server table. Writes
 * (accepting an order, going offline, changing a price) are stored here as
 * whole records by id and laid over the seed on every read, by both the
 * mock API (tailor portal) and MockDataService (customer catalog). So a tailor
 * going offline is seen by the customer's tailor selection, as with a real server.
 *
 * Only the mock data sources use this; the HTTP data sources never do.
 */
@Injectable({
  providedIn: 'root',
})
export class MockDb {
  public static readonly STORAGE_KEY = 'tailor_app_mock_db';

  private readonly state$ = new BehaviorSubject<Tables>(readStore<Tables>(MockDb.STORAGE_KEY, {}, (v): v is Tables => isRecord(v)));
  /** Emits after every write. */
  public readonly changes$ = this.state$.asObservable();

  public has(table: string): boolean {
    return !!this.state$.value[table];
  }

  /** `seed` with this table's writes laid over it (changed records replaced, new ones appended). */
  public apply<T extends Row>(table: string, seed: readonly T[]): T[] {
    const rows = this.state$.value[table];
    if (!rows) return [...seed];
    const seedIds = new Set(seed.map((r) => r.id));
    return [...seed.map((r) => (rows[r.id] as T | undefined) ?? r), ...(Object.values(rows) as T[]).filter((r) => !seedIds.has(r.id))];
  }

  public get<T extends Row>(table: string, id: string): T | undefined {
    return this.state$.value[table]?.[id] as T | undefined;
  }

  public upsert<T extends Row>(table: string, record: T): T {
    const state = this.state$.value;
    this.commit({ ...state, [table]: { ...(state[table] ?? {}), [record.id]: record } });
    return record;
  }

  /** Forgets every mock write (tests, or resetting the demo data). */
  public reset(): void {
    this.commit({});
  }

  private commit(state: Tables): void {
    this.state$.next(state);
    writeStore(MockDb.STORAGE_KEY, state);
  }
}
