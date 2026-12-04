/** Anything that belongs to a fabric category and can be searched. */
interface Filterable {
  name: string;
  categoryId: string;
  tag?: string;
}

/**
 * Pure helpers for the article listing filters. They never mutate their inputs.
 */

/**
 * Multi-select category filter with OR logic: keeps fabrics whose
 * `categoryId` is any of `categoryIds`. No selected ids = no filter.
 */
export function filterFabricsByCategories<T extends Filterable>(
  fabrics: readonly T[],
  categoryIds: ReadonlySet<string>
): T[] {
  if (categoryIds.size === 0) {
    return [...fabrics];
  }
  return fabrics.filter((f) => categoryIds.has(f.categoryId));
}

/** Case-insensitive text search over name, category id and tag. */
export function searchFabrics<T extends Filterable>(fabrics: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [...fabrics];
  }
  return fabrics.filter(
    (f) =>
      f.name.toLowerCase().includes(q) ||
      f.categoryId.toLowerCase().includes(q) ||
      (f.tag?.toLowerCase().includes(q) ?? false)
  );
}

/** Returns a new set with `id` added, or removed if it was already present. */
export function toggleInSet(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(set);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

/** `"cotton,linen"` → Set{cotton, linen}. Empty/missing → empty set. */
export function parseIdList(value: string | null | undefined): ReadonlySet<string> {
  if (!value) {
    return new Set();
  }
  return new Set(
    value
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter((v) => v !== '')
  );
}

/** Set{cotton, linen} → `"cotton,linen"`; empty set → `null` (removes the query param). */
export function serializeIdList(ids: ReadonlySet<string>): string | null {
  return ids.size > 0 ? [...ids].join(',') : null;
}
