import { describe, it, expect } from 'vitest';
import { ArticleFabric } from '../models/article.models';
import {
  filterFabricsByCategories,
  parseIdList,
  searchFabrics,
  serializeIdList,
  toggleInSet,
} from './fabric-filter.utils';

describe('fabric filter utils', () => {
  const fabrics: ArticleFabric[] = [
    { id: 'f1', articleId: 'a', fabricCategoryId: 'cotton', name: 'Mint Shirt', image: '', tag: 'Popular' },
    { id: 'f2', articleId: 'a', fabricCategoryId: 'cotton', name: 'White Shirt', image: '' },
    { id: 'f3', articleId: 'a', fabricCategoryId: 'linen', name: 'Oxford Blue', image: '' },
    { id: 'f4', articleId: 'a', fabricCategoryId: 'silk', name: 'Ivory Silk', image: '' },
  ];
  const ids = (list: ArticleFabric[]) => list.map((f) => f.id);

  describe('filterFabricsByCategories (OR logic)', () => {
    it('should return all fabrics when nothing is selected', () => {
      expect(ids(filterFabricsByCategories(fabrics, new Set()))).toEqual(['f1', 'f2', 'f3', 'f4']);
    });

    it('should return one category', () => {
      expect(ids(filterFabricsByCategories(fabrics, new Set(['cotton'])))).toEqual(['f1', 'f2']);
    });

    it('should combine several categories with OR, keeping the original order', () => {
      expect(ids(filterFabricsByCategories(fabrics, new Set(['linen', 'cotton'])))).toEqual(['f1', 'f2', 'f3']);
    });

    it('should return an empty list when no fabric matches', () => {
      expect(filterFabricsByCategories(fabrics, new Set(['wool']))).toEqual([]);
    });

    it('should not mutate the input list', () => {
      const copy = [...fabrics];
      const result = filterFabricsByCategories(fabrics, new Set());
      result.pop();
      expect(fabrics).toEqual(copy);
    });
  });

  describe('searchFabrics', () => {
    it('should match name, category id or tag, case-insensitively', () => {
      expect(ids(searchFabrics(fabrics, 'SHIRT'))).toEqual(['f1', 'f2']);
      expect(ids(searchFabrics(fabrics, 'linen'))).toEqual(['f3']);
      expect(ids(searchFabrics(fabrics, 'popular'))).toEqual(['f1']);
    });

    it('should ignore an empty or blank query', () => {
      expect(searchFabrics(fabrics, '   ').length).toBe(4);
    });
  });

  describe('toggleInSet', () => {
    it('should add, then remove, without mutating the original set', () => {
      const empty: ReadonlySet<string> = new Set();
      const one = toggleInSet(empty, 'cotton');
      const two = toggleInSet(one, 'linen');
      const back = toggleInSet(two, 'cotton');
      expect([...empty]).toEqual([]);
      expect([...one]).toEqual(['cotton']);
      expect([...two]).toEqual(['cotton', 'linen']);
      expect([...back]).toEqual(['linen']);
    });
  });

  describe('parseIdList / serializeIdList', () => {
    it('should round-trip a comma-separated list', () => {
      const set = parseIdList(' Cotton, linen,,');
      expect([...set]).toEqual(['cotton', 'linen']);
      expect(serializeIdList(set)).toBe('cotton,linen');
    });

    it('should map empty values to an empty set and an empty set to null', () => {
      expect(parseIdList(null).size).toBe(0);
      expect(parseIdList('').size).toBe(0);
      expect(serializeIdList(new Set())).toBeNull();
    });
  });
});
