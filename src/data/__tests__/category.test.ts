/**
 * Custom categories — the rules that keep a task from ever being lost to a
 * missing group, and keep the list readable as categories come and go.
 */

import {
  type CustomCategory,
  cleanCategoryName,
  makeCategory,
  nextColorToken,
  resolveCategoryId,
  categoryColorToken,
  builtInColorToken,
  orderedCategoryIds,
  findCategoryByName,
  sanitizeImportedCategory,
  isBuiltInCategory,
  MAX_CATEGORY_NAME,
} from '../category';
import { CATEGORIES } from '../library';

const cat = (id: string, name: string, color = 'cat-10'): CustomCategory => ({
  id,
  name,
  color,
  createdAt: 1,
  updatedAt: 1,
});

const englishLabel = (id: string) =>
  (({ hvac: 'Heating & cooling', plumbing: 'Plumbing', general: 'General' }) as Record<string, string>)[id] ?? id;

describe('custom categories', () => {
  it('cleans what the user typed: trims, collapses spaces, caps the length', () => {
    expect(cleanCategoryName("   Parents'   house  ")).toBe("Parents' house");
    expect(cleanCategoryName('   ')).toBe('');
    expect(cleanCategoryName('x'.repeat(80))).toHaveLength(MAX_CATEGORY_NAME);
  });

  it('mints ids that can never be mistaken for a built-in', () => {
    const c = makeCategory('Vehicles', []);
    expect(isBuiltInCategory(c.id)).toBe(false);
    expect(c.name).toBe('Vehicles');
  });

  it('gives the first new categories the colours no built-in uses, then reuses the least worn', () => {
    const builtInTokens = new Set(CATEGORIES.map(builtInColorToken));
    const first = makeCategory('A', []);
    const second = makeCategory('B', [first]);
    const third = makeCategory('C', [first, second]);
    for (const c of [first, second, third]) expect(builtInTokens.has(c.color)).toBe(false);
    expect(new Set([first.color, second.color, third.color]).size).toBe(3);
    // With every token worn once, the fourth starts over at the first token.
    expect(nextColorToken([first, second, third])).toBe('cat-1');
  });

  it('shows a task whose category is gone under General', () => {
    const mine = [cat('g1', 'Vehicles')];
    expect(resolveCategoryId('g1', mine)).toBe('g1');
    expect(resolveCategoryId('plumbing', mine)).toBe('plumbing');
    expect(resolveCategoryId('g-deleted', mine)).toBe('general');
    expect(resolveCategoryId(undefined, mine)).toBe('general');
    expect(categoryColorToken('g-deleted', mine)).toBe(builtInColorToken('general'));
    expect(categoryColorToken('g1', mine)).toBe('cat-10');
  });

  it('orders the list: built-ins, then yours alphabetically, General last', () => {
    const order = orderedCategoryIds([cat('g2', 'vehicles'), cat('g1', "Parents' house")]);
    expect(order.slice(0, CATEGORIES.length - 1)).toEqual(CATEGORIES.filter((c) => c !== 'general'));
    expect(order.slice(-3)).toEqual(['g1', 'g2', 'general']);
  });

  it('finds an existing category by name, built-in labels included, ignoring case', () => {
    const mine = [cat('g1', 'Vehicles')];
    expect(findCategoryByName('  vehicles ', mine, englishLabel)).toBe('g1');
    expect(findCategoryByName('PLUMBING', mine, englishLabel)).toBe('plumbing');
    expect(findCategoryByName('Boat', mine, englishLabel)).toBeUndefined();
    // Renaming a category to its own name is not a clash.
    expect(findCategoryByName('Vehicles', mine, englishLabel, 'g1')).toBeUndefined();
  });

  it('imports a category safely: fresh id, deleted or nameless ones skipped', () => {
    const got = sanitizeImportedCategory({ id: 'src', name: ' Boat ', color: 'cat-3' }, [])!;
    expect(got.sourceId).toBe('src');
    expect(got.category.id).not.toBe('src');
    expect(got.category.name).toBe('Boat');
    expect(got.category.color).toBe('cat-3');
    expect(sanitizeImportedCategory({ id: 'x', name: 'Old', deletedAt: 5 }, [])).toBeNull();
    expect(sanitizeImportedCategory({ id: 'x', name: '  ' }, [])).toBeNull();
    expect(sanitizeImportedCategory('garbage', [])).toBeNull();
  });
});
