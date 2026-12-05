import { describe, it, expect } from 'vitest';
import { BagEntry, MAX_BAG_QUANTITY } from '../models/bag.models';
import { FabricVariantView } from '../../products/models/fabric.models';
import { MOCK } from '../../../testing/mock-catalog';
import {
  BagCatalog,
  addToEntries,
  buildBagView,
  calculateBagTotals,
  changeEntryVariant,
  clampQuantity,
  insertPendingAfter,
  restoreEntry,
  selectEntryArticle,
  takenArticleIds,
} from './bag.utils';

const NOW = '2026-12-04T00:00:00.000Z';
const KURTA = { id: 'art_kurta', name: 'Kurta', imageUrl: 'k.jpg', category: 'kurta', categoryIds: ['cotton'] };
// Pant also offers cotton here, so the cotton fabric f1 can be made into Shirt, Pant and Kurta.
const ARTICLES = MOCK.articles.map((a) => (a.id === 'art_pant' ? { ...a, categoryIds: ['wool', 'cotton'] } : a));

function catalog(): BagCatalog {
  const variantsByFabric = new Map<string, FabricVariantView[]>();
  for (const v of MOCK.variants) {
    const images = MOCK.images.filter((i) => i.variantId === v.id).sort((a, b) => a.sortOrder - b.sortOrder);
    variantsByFabric.set(v.fabricId, [...(variantsByFabric.get(v.fabricId) ?? []), { ...v, images }]);
  }
  return {
    articles: [...ARTICLES, KURTA],
    categories: MOCK.categories,
    fabrics: MOCK.fabrics.map((f) => (f.id === 'f2' ? { ...f, price: 649 } : f)),
    variantsByFabric,
    charges: { currency: 'INR', deliveryCharge: 0, handlingCharge: 9 },
  };
}

const line = (id: string, fabricId: string, variantId: string, articleId: string | null, quantity = 1): BagEntry => ({
  id, fabricId, variantId, articleId, quantity, addedAt: NOW,
});

describe('bag utils', () => {
  it('should keep quantities between 1 and the maximum', () => {
    expect(clampQuantity(0)).toBe(1);
    expect(clampQuantity(3.4)).toBe(3);
    expect(clampQuantity(99)).toBe(MAX_BAG_QUANTITY);
    expect(clampQuantity(Number.NaN)).toBe(1);
  });

  describe('addToEntries', () => {
    const shirt = { fabricId: 'f1', variantId: 'v1', articleId: 'art_shirt' };

    it('should add a new confirmed line', () => {
      expect(addToEntries([], shirt, 1, NOW, 'a')).toEqual([line('a', 'f1', 'v1', 'art_shirt')]);
    });

    it('should increase the quantity instead of duplicating the same fabric + colour + article', () => {
      const once = addToEntries([], shirt, 1, NOW, 'a');
      const twice = addToEntries(once, shirt, 2, 'later', 'b');
      expect(twice).toEqual([{ ...once[0], quantity: 3 }]);
      expect(once[0].quantity).toBe(1); // input not mutated
    });

    it('should add separate lines for another colour or another article', () => {
      let entries = addToEntries([], shirt, 1, NOW, 'a');
      entries = addToEntries(entries, { ...shirt, variantId: 'v1b' }, 1, NOW, 'b');
      entries = addToEntries(entries, { ...shirt, articleId: 'art_pant' }, 1, NOW, 'c');
      expect(entries.map((e) => e.id)).toEqual(['a', 'b', 'c']);
    });

    it('should not exceed the maximum quantity', () => {
      const result = addToEntries(addToEntries([], shirt, 9, NOW, 'a'), shirt, 5, NOW, 'b');
      expect(result[0].quantity).toBe(MAX_BAG_QUANTITY);
    });
  });

  describe('Add More Item', () => {
    const base = [line('a', 'f1', 'v1', 'art_shirt', 3), line('b', 'f2', 'v2', 'art_shirt')];

    it('should insert a pending line with the same fabric and colour, quantity 1, directly below the parent', () => {
      const result = insertPendingAfter(base, 'a', 'p', NOW);
      expect(result.map((e) => e.id)).toEqual(['a', 'p', 'b']);
      expect(result[1]).toEqual(line('p', 'f1', 'v1', null, 1));
    });

    it('should ignore an unknown parent', () => {
      expect(insertPendingAfter(base, 'nope', 'p', NOW)).toEqual(base);
    });

    it('should know which articles are taken for the same fabric + colour only', () => {
      const entries = [...base, line('c', 'f1', 'v1', 'art_pant'), line('d', 'f1', 'v1b', 'art_kurta'), line('p', 'f1', 'v1', null)];
      expect([...takenArticleIds(entries, 'f1', 'v1')].sort()).toEqual(['art_pant', 'art_shirt']);
      expect([...takenArticleIds(entries, 'f1', 'v1', 'c')]).toEqual(['art_shirt']);
    });

    it('should select a free article, refuse a taken one, and allow clearing', () => {
      const entries = insertPendingAfter(base, 'a', 'p', NOW);
      expect(selectEntryArticle(entries, 'p', 'art_shirt')).toBeNull();
      const selected = selectEntryArticle(entries, 'p', 'art_pant')!;
      expect(selected[1].articleId).toBe('art_pant');
      expect(selectEntryArticle(selected, 'p', null)![1].articleId).toBeNull();
      expect(selectEntryArticle(entries, 'nope', 'art_pant')).toBeNull();
    });
  });

  describe('changeEntryVariant', () => {
    const base = [line('a', 'f1', 'v1', 'art_shirt', 2)];

    it('should switch the colour', () => {
      expect(changeEntryVariant(base, 'a', 'v1b')).toEqual([{ ...base[0], variantId: 'v1b' }]);
    });

    it('should merge into an existing line of that colour and article', () => {
      const two = [...base, line('b', 'f1', 'v1b', 'art_shirt', 3)];
      expect(changeEntryVariant(two, 'a', 'v1b')).toEqual([{ ...two[1], quantity: 5 }]);
    });

    it('should not merge with a line of another article', () => {
      const two = [...base, line('b', 'f1', 'v1b', 'art_pant', 3)];
      expect(changeEntryVariant(two, 'a', 'v1b').map((e) => [e.id, e.variantId])).toEqual([['a', 'v1b'], ['b', 'v1b']]);
    });
  });

  describe('restoreEntry', () => {
    it('should put the line back at its position', () => {
      const removed = line('b', 'f1', 'v1', 'art_pant');
      expect(restoreEntry([line('a', 'f1', 'v1', 'art_shirt')], removed, 1).map((e) => e.id)).toEqual(['a', 'b']);
    });

    it('should merge into a line that has since taken the same article', () => {
      const removed = line('b', 'f1', 'v1', 'art_pant', 2);
      const now = [line('a', 'f1', 'v1', 'art_shirt'), line('c', 'f1', 'v1', 'art_pant', 1)];
      expect(restoreEntry(now, removed, 1).map((e) => [e.id, e.quantity])).toEqual([['a', 1], ['c', 3]]);
    });
  });

  describe('buildBagView', () => {
    const entries: BagEntry[] = [
      line('a', 'f1', 'v1', 'art_shirt', 2),
      line('p', 'f1', 'v1', null),
      line('c', 'f3', 'v3', 'art_pant'),
      line('d', 'f2', 'v2', 'art_shirt'),
      line('gone', 'gone', 'x', 'art_shirt'),
      line('noart', 'f1', 'v1', 'art_removed'),
    ];

    it('should resolve names, article, category, colour, image and prices from the catalog', () => {
      const view = buildBagView(entries, catalog());
      expect(view.lines[0]).toMatchObject({
        entryId: 'a', articleId: 'art_shirt', articleName: 'Shirt', fabricArticleId: 'art_shirt', categoryName: 'Cotton',
        name: 'Cotton Shirt', colorName: 'Mint', image: 'f1-front.png', unitPrice: 499, quantity: 2, lineTotal: 998,
        selectionStatus: 'confirmed',
      });
      expect(view.lines[0].variants.map((v) => v.id)).toEqual(['v1', 'v1b']);
    });

    it('should show a pending line with the parent price and no article', () => {
      expect(buildBagView(entries, catalog()).lines[1]).toMatchObject({
        entryId: 'p', articleId: null, articleName: '', selectionStatus: 'pending', unitPrice: 499, quantity: 1, colorName: 'Mint',
      });
    });

    it('should disable articles used by other lines of the same fabric + colour in each dropdown', () => {
      const lines = buildBagView(entries, catalog()).lines;
      const disabled = (i: number) => lines[i].articleOptions.filter((o) => o.disabled).map((o) => o.id);
      expect(lines[1].articleOptions.map((o) => o.name)).toEqual(['Shirt', 'Pant', 'Kurta']);
      expect(disabled(1)).toEqual(['art_shirt']); // pending Cotton card: Shirt is taken
      expect(disabled(0)).toEqual([]); // the Shirt line can keep its own article
      expect(disabled(2)).toEqual([]); // another fabric is not affected
    });

    it('should leave out entries whose fabric or article is no longer in the catalog', () => {
      expect(buildBagView(entries, catalog()).lines.map((l) => l.entryId)).toEqual(['a', 'p', 'c', 'd']);
    });

    it('should group lines by fabric category in order of appearance', () => {
      const groups = buildBagView(entries, catalog()).groups;
      expect(groups.map((g) => [g.categoryName, g.lines.map((l) => l.entryId)])).toEqual([
        ['Cotton', ['a', 'p']], ['Wool', ['c']], ['Linen', ['d']],
      ]);
    });

    it('should bill confirmed lines only', () => {
      // a: 499 × 2, p: pending (not billed), c: no price (0), d: 649 × 1
      expect(buildBagView(entries, catalog()).totals).toEqual({
        itemCount: 4, itemTotal: 1647, deliveryCharge: 0, handlingCharge: 9, grandTotal: 1656,
      });
    });

    it('should offer Add More Item only while an article is still free', () => {
      const lines = (e: BagEntry[]) => buildBagView(e, catalog()).lines.map((l) => l.canAddMore);
      expect(lines([line('a', 'f1', 'v1', 'art_shirt')])).toEqual([true]);
      expect(lines([line('a', 'f1', 'v1', 'art_shirt'), line('b', 'f1', 'v1', 'art_pant')])).toEqual([true, true]);
      expect(lines([line('a', 'f1', 'v1', 'art_shirt'), line('b', 'f1', 'v1', 'art_pant'), line('p', 'f1', 'v1', null)])).toEqual([false, false, false]);
    });

    it('should not charge anything when nothing is confirmed', () => {
      expect(buildBagView([line('p', 'f1', 'v1', null)], catalog()).totals).toEqual({
        itemCount: 0, itemTotal: 0, deliveryCharge: 0, handlingCharge: 0, grandTotal: 0,
      });
      expect(calculateBagTotals([], { currency: 'INR', deliveryCharge: 40, handlingCharge: 9 }).grandTotal).toBe(0);
    });
  });

  describe('fabric → article compatibility', () => {
    const SUIT = { id: 'art_suit', name: 'Suit', imageUrl: 's.jpg', category: 'suit', categoryIds: ['wool'] };
    const withSuit = (): BagCatalog => ({ ...catalog(), articles: [...ARTICLES, KURTA, SUIT] });

    it('should offer only articles that offer the fabric’s category', () => {
      const view = buildBagView([line('a', 'f1', 'v1', 'art_shirt'), line('b', 'f3', 'v3', 'art_pant')], withSuit());
      expect(view.lines[0].articleOptions.map((o) => o.id)).toEqual(['art_shirt', 'art_pant', 'art_kurta']); // cotton: no Suit
      expect(view.lines[1].articleOptions.map((o) => o.id)).toEqual(['art_pant', 'art_suit']); // wool
    });

    it('should count only compatible articles for Add More Item', () => {
      // Wool fabric f3: Pant and Suit. With Pant taken, one pending card uses up the last free article.
      const view = buildBagView([line('a', 'f3', 'v3', 'art_pant'), line('p', 'f3', 'v3', null)], withSuit());
      expect(view.lines.map((l) => l.canAddMore)).toEqual([false, false]);
    });

    it('should still show the article of an older line that is no longer compatible', () => {
      const view = buildBagView([line('a', 'f3', 'v3', 'art_shirt')], withSuit()); // wool fabric saved as a Shirt
      expect(view.lines[0].articleName).toBe('Shirt');
      expect(view.lines[0].articleOptions.map((o) => o.id)).toEqual(['art_pant', 'art_suit', 'art_shirt']);
    });
  });
});
