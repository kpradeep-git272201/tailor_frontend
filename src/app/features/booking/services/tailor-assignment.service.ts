import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, combineLatest, defer, forkJoin, map, of } from 'rxjs';
import { TailorQuote } from '../models/stitching-schedule.models';
import {
  AssignedTailorView,
  AutoAssignRules,
  TailorAssignment,
  TailorAssignmentState,
} from '../models/tailor-assignment.models';
import { isConfirmed } from '../../shopping-bag/utils/bag.utils';
import { buildScheduleJobs, estimateDeliveries, stitchableJobs } from '../utils/delivery-schedule.utils';
import {
  AutoAssignLine,
  buildAssignedTailorViews,
  chooseAutoAssignTailors,
  createAssignments,
  quoteTailor,
  upsertAssignments,
} from '../utils/tailor-assignment.utils';
import { DeliveryScheduleService } from './delivery-schedule.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { ShoppingBagService } from '../../shopping-bag/services/shopping-bag.service';
import { TailorService } from './tailor.service';

const EMPTY_RULES: AutoAssignRules = { defaultTailorId: '', rules: [] };

/**
 * TailorAssignmentService — card-wise tailor selection and assignment for the bag.
 *
 * - Selection: which bag lines (cartItemIds) the user ticked. Only confirmed
 *   lines (an article is selected) are eligible.
 * - Book Tailor: `assignTailor(tailorId)` assigns the chosen tailor to the selected lines.
 * - Auto Assign: `autoAssign()` picks the tailor for each selected line: the
 *   preferred tailor from tailors/auto-assign-rules.json when they can price and
 *   deliver the article, otherwise the eligible tailor with the earliest
 *   delivery (chooseAutoAssignTailors). Tailors who do not deliver to the
 *   selected delivery address (outside their service radius) are never picked.
 * - Tentative delivery dates are worked out live by DeliveryScheduleService from
 *   each tailor's capacity, pending workload and queue of assigned bag lines.
 * - `getTailorQuotes()` gives each tailor's stitching total and delivery date
 *   for the selected lines (shown while picking a tailor).
 *
 * Selection and assignments are saved in localStorage (like the bag) so they
 * survive navigation and refresh. Future API: replace the mock loads and the
 * storage calls; the public methods stay the same.
 */
@Injectable({
  providedIn: 'root',
})
export class TailorAssignmentService {
  public static readonly STORAGE_KEY = 'tailor_app_bag_tailors';
  public static readonly NO_SELECTION_MESSAGE = 'Please select at least one article to continue.';

  private readonly mockData = inject(MockDataService);
  private readonly tailorService = inject(TailorService);
  private readonly bag = inject(ShoppingBagService);
  private readonly schedule = inject(DeliveryScheduleService);
  private readonly rulesPath = 'tailors/auto-assign-rules.json';
  private idSeq = 0;

  private readonly state$ = new BehaviorSubject<TailorAssignmentState>(this.readStorage());
  private readonly state = toSignal(this.state$, { requireSync: true });

  /**
   * Saved assignments as a stream, emitting on every assign/unassign. May still
   * hold lines that just left the bag (kept for Undo); consumers match by cartItemId.
   */
  public readonly assignments$: Observable<TailorAssignment[]> = this.state$.pipe(map((s) => s.assignments));

  /** Ids of confirmed bag lines, the only ones that can be selected and assigned. */
  private readonly confirmedIds = computed(() => new Set(this.bag.entries().filter(isConfirmed).map((e) => e.id)));

  /** Selected cards that are eligible (still in the bag with an article). */
  public readonly selectedCartItemIds = computed(() =>
    this.state().selectedIds.filter((id) => this.confirmedIds().has(id))
  );

  /** Assignments of lines that are still in the bag. */
  public readonly assignments = computed(() =>
    this.state().assignments.filter((a) => this.confirmedIds().has(a.cartItemId))
  );

  constructor() {
    // Drop saved selections/assignments of lines that left the bag (e.g. removed in an earlier session).
    // During a session they are only hidden until the next save, so Undo of a removed line keeps its tailor.
    const saved = this.state$.value;
    const live = this.confirmedIds();
    const stale =
      saved.selectedIds.some((id) => !live.has(id)) || saved.assignments.some((a) => !live.has(a.cartItemId));
    if (stale) this.commit(saved);
  }

  public isSelected(cartItemId: string): boolean {
    return this.selectedCartItemIds().includes(cartItemId);
  }

  /** Ticks or unticks a card. Pending lines (no article) cannot be selected. */
  public toggleSelection(cartItemId: string, selected = !this.isSelected(cartItemId)): void {
    if (selected && !this.confirmedIds().has(cartItemId)) return;
    const ids = this.selectedCartItemIds().filter((id) => id !== cartItemId);
    this.commit({ ...this.state$.value, selectedIds: selected ? [...ids, cartItemId] : ids });
  }

  public clearSelection(): void {
    this.commit({ ...this.state$.value, selectedIds: [] });
  }

  /**
   * Assigned tailor per cartItemId, joined with tailor profiles and the live
   * tentative delivery date; re-emits on every assignment or bag change.
   */
  public getAssignedTailors(): Observable<Map<string, AssignedTailorView>> {
    return combineLatest([
      this.tailorService.getTailors(),
      this.tailorService.getTailorPricing(),
      this.schedule.getContext(),
      this.state$,
      this.bag.entryChanges$,
    ]).pipe(
      map(([tailors, pricing, ctx, , entries]) => {
        const assignments = this.assignments();
        const jobs = stitchableJobs(buildScheduleJobs(entries, assignments), pricing, ctx.standards);
        return buildAssignedTailorViews(assignments, tailors, estimateDeliveries(jobs, ctx));
      })
    );
  }

  /**
   * For each tailor in the directory: the stitching total and delivery date if
   * they were booked for the selected cards (or the given ones), keyed by tailorId.
   */
  public getTailorQuotes(cartItemIds: string[] = this.selectedCartItemIds()): Observable<Map<string, TailorQuote>> {
    const lines = this.linesOf(this.eligible(cartItemIds));
    return forkJoin({
      tailors: this.tailorService.getTailors(),
      pricing: this.tailorService.getTailorPricing(),
      ctx: this.schedule.getContext(),
    }).pipe(
      map(({ tailors, pricing, ctx }) => {
        const queued = this.queuedJobsExcept(lines);
        return new Map(tailors.map((t) => [t.id, quoteTailor(t.id, lines, queued, pricing, ctx)]));
      })
    );
  }

  public getAutoAssignRules(): Observable<AutoAssignRules> {
    return this.mockData.load<AutoAssignRules>(this.rulesPath, EMPTY_RULES);
  }

  /**
   * Book Tailor: assigns `tailorId` to the selected cards (or the given ones).
   * Emits the new assignments; an empty array means nothing was eligible.
   */
  public assignTailor(tailorId: string, cartItemIds: string[] = this.selectedCartItemIds()): Observable<TailorAssignment[]> {
    const ids = this.eligible(cartItemIds);
    if (!ids.length) return of([]);
    const items = ids.map((cartItemId) => ({ cartItemId, tailorId }));
    return defer(() => of(this.apply(createAssignments(items, 'manual', this.now(), () => this.newId()))));
  }

  /**
   * Auto Assign: picks a tailor for each selected card (or the given ones), in
   * bag order, with chooseAutoAssignTailors, among the tailors who deliver to the
   * selected address. Emits the new assignments; cards no tailor can price and
   * deliver are left unassigned (and stay selected).
   */
  public autoAssign(cartItemIds: string[] = this.selectedCartItemIds()): Observable<TailorAssignment[]> {
    const lines = this.linesOf(this.eligible(cartItemIds));
    if (!lines.length) return of([]);
    return forkJoin({
      rules: this.getAutoAssignRules(),
      tailors: this.tailorService.getTailors(),
      pricing: this.tailorService.getTailorPricing(),
      ctx: this.schedule.getContext(),
    }).pipe(
      map(({ rules, tailors, pricing, ctx }) => {
        // Only tailors who deliver to the selected address (an unknown distance is allowed).
        const tailorIds = tailors.filter((t) => t.deliveryArea !== 'outside').map((t) => t.id);
        const picks = chooseAutoAssignTailors(lines, rules, tailorIds, this.queuedJobsExcept(lines), pricing, ctx);
        return this.apply(createAssignments(picks, 'auto', this.now(), () => this.newId()));
      })
    );
  }

  /** Removes the tailor from a card. */
  public unassign(cartItemId: string): void {
    this.commit({ ...this.state$.value, assignments: this.state$.value.assignments.filter((a) => a.cartItemId !== cartItemId) });
  }

  private eligible(cartItemIds: string[]): string[] {
    return [...new Set(cartItemIds)].filter((id) => this.confirmedIds().has(id));
  }

  /** The given confirmed lines with article and quantity, in bag order. */
  private linesOf(cartItemIds: string[]): AutoAssignLine[] {
    const ids = new Set(cartItemIds);
    return this.bag
      .entries()
      .filter((e) => ids.has(e.id) && e.articleId)
      .map((e) => ({ cartItemId: e.id, articleId: e.articleId!, quantity: e.quantity }));
  }

  /** Queue of the lines that keep their tailor (all assigned lines except `lines`). */
  private queuedJobsExcept(lines: readonly AutoAssignLine[]) {
    const moving = new Set(lines.map((l) => l.cartItemId));
    return buildScheduleJobs(this.bag.entries(), this.assignments().filter((a) => !moving.has(a.cartItemId)));
  }

  /** Saves new assignments and unticks the assigned cards. */
  private apply(added: TailorAssignment[]): TailorAssignment[] {
    if (!added.length) return added;
    const assigned = new Set(added.map((a) => a.cartItemId));
    this.commit({
      selectedIds: this.selectedCartItemIds().filter((id) => !assigned.has(id)),
      assignments: upsertAssignments(this.state$.value.assignments, added),
    });
    return added;
  }

  private now(): string {
    return new Date().toISOString();
  }

  private newId(): string {
    return `asg_${Date.now().toString(36)}_${(++this.idSeq).toString(36)}`;
  }

  /**
   * Saves the state, dropping selections and assignments of lines that are no
   * longer in the bag. Lines are matched by their stable id, so an assignment
   * can never move to another line.
   */
  private commit(state: TailorAssignmentState): void {
    const live = this.confirmedIds();
    const next: TailorAssignmentState = {
      selectedIds: state.selectedIds.filter((id) => live.has(id)),
      assignments: state.assignments.filter((a) => live.has(a.cartItemId)),
    };
    this.state$.next(next);
    try {
      localStorage.setItem(TailorAssignmentService.STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable: state still works for this session.
    }
  }

  private readStorage(): TailorAssignmentState {
    try {
      const raw = localStorage.getItem(TailorAssignmentService.STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const selectedIds = Array.isArray(parsed?.selectedIds)
        ? parsed.selectedIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
      const assignments = Array.isArray(parsed?.assignments)
        ? parsed.assignments.filter(
            (a: Partial<TailorAssignment> | null): a is TailorAssignment =>
              !!a &&
              typeof a.id === 'string' &&
              typeof a.cartItemId === 'string' &&
              typeof a.tailorId === 'string' &&
              (a.mode === 'manual' || a.mode === 'auto') &&
              a.status === 'assigned'
          )
          // Keep only the known fields (older saves also held a fixed tentativeDeliveryDate).
          .map(({ id, cartItemId, tailorId, mode, status, assignedAt }: TailorAssignment) => ({
            id, cartItemId, tailorId, mode, status, assignedAt: typeof assignedAt === 'string' ? assignedAt : '',
          }))
        : [];
      return { selectedIds, assignments };
    } catch {
      return { selectedIds: [], assignments: [] };
    }
  }
}
