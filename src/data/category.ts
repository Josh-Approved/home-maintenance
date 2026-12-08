/**
 * Categories the user makes for themselves (a customer asked for "Vehicles"
 * and "Parents' house" instead of forcing those into the built-in nine).
 *
 * The nine built-ins stay exactly as they are: translated labels, fixed
 * colours, the starter library filed under them. A custom category is a
 * plain record (id, the name the user typed, a colour token) and a task
 * simply points at its id. Anything that can't be resolved — a category that
 * was deleted, an id from a file this install never saw — reads as General,
 * so a task is never lost to a missing group.
 *
 * Pure (no expo / RN imports) and unit-tested in __tests__/category.test.ts.
 */

import { makeId } from '../lib/id';
import { CATEGORY_COLOR_TOKENS } from '../theme/categoryPalette';
import { CATEGORIES, type BuiltInCategoryId, type CategoryId } from './library';

export interface CustomCategory {
  id: string;
  /** Exactly what the user typed (trimmed). Never translated. */
  name: string;
  /** A token from the studio categorical palette ('cat-1'…'cat-12'). Stored,
   *  so a category keeps its colour even as others come and go. */
  color: string;
  createdAt: number;
  updatedAt: number;
}

export const MAX_CATEGORY_NAME = 40;

export function isBuiltInCategory(id: string): id is BuiltInCategoryId {
  return (CATEGORIES as readonly string[]).includes(id);
}

/** Trim, collapse inner whitespace, cap the length. '' means "no name". */
export function cleanCategoryName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_CATEGORY_NAME).trim();
}

/** The palette token a built-in category wears: keyed off its position, so
 *  Heating & cooling is always terracotta, Safety always dusty rose. */
export function builtInColorToken(id: BuiltInCategoryId): string {
  return CATEGORY_COLOR_TOKENS[CATEGORIES.indexOf(id) % CATEGORY_COLOR_TOKENS.length];
}

/** The colour for a new category: the palette token fewest categories are
 *  already wearing (built-ins count), earliest token on a tie. The first
 *  three custom categories get the three hues no built-in uses. */
export function nextColorToken(existing: readonly CustomCategory[]): string {
  const uses = new Map<string, number>(CATEGORY_COLOR_TOKENS.map((tok) => [tok, 0]));
  for (const id of CATEGORIES) {
    const tok = builtInColorToken(id);
    uses.set(tok, (uses.get(tok) ?? 0) + 1);
  }
  for (const c of existing) {
    if (uses.has(c.color)) uses.set(c.color, (uses.get(c.color) ?? 0) + 1);
  }
  let best = CATEGORY_COLOR_TOKENS[0];
  for (const tok of CATEGORY_COLOR_TOKENS) {
    if ((uses.get(tok) ?? 0) < (uses.get(best) ?? 0)) best = tok;
  }
  return best;
}

export function makeCategory(
  name: string,
  existing: readonly CustomCategory[],
  now = Date.now()
): CustomCategory {
  return {
    id: makeId('g'),
    name: cleanCategoryName(name),
    color: nextColorToken(existing),
    createdAt: now,
    updatedAt: now,
  };
}

/** The category a task actually shows under: its own if that still exists,
 *  General otherwise. */
export function resolveCategoryId(
  id: string | undefined,
  customs: readonly CustomCategory[]
): CategoryId {
  if (id && (isBuiltInCategory(id) || customs.some((c) => c.id === id))) return id;
  return 'general';
}

export function categoryColorToken(id: string, customs: readonly CustomCategory[]): string {
  const resolved = resolveCategoryId(id, customs);
  if (isBuiltInCategory(resolved)) return builtInColorToken(resolved);
  return customs.find((c) => c.id === resolved)?.color ?? builtInColorToken('general');
}

/** Display order everywhere a list of categories appears: the built-ins in
 *  their usual order, then the user's own (alphabetical), then General last,
 *  because General is the catch-all. */
export function orderedCategoryIds(customs: readonly CustomCategory[]): CategoryId[] {
  const mine = [...customs]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    .map((c) => c.id);
  return [...CATEGORIES.filter((id) => id !== 'general'), ...mine, 'general'];
}

/** A category (built-in or custom) whose shown name matches `name`, ignoring
 *  case and spacing. `builtInLabel` gives a built-in's label in the current
 *  language, so typing "Plumbing" picks Plumbing rather than making a twin. */
export function findCategoryByName(
  name: string,
  customs: readonly CustomCategory[],
  builtInLabel: (id: BuiltInCategoryId) => string,
  exceptId?: string
): CategoryId | undefined {
  const want = cleanCategoryName(name).toLocaleLowerCase();
  if (!want) return undefined;
  for (const id of CATEGORIES) {
    if (id !== exceptId && builtInLabel(id).toLocaleLowerCase() === want) return id;
  }
  return customs.find((c) => c.id !== exceptId && c.name.toLocaleLowerCase() === want)?.id;
}

/** Coerce one untrusted category from an import file. Fresh id; no name, no
 *  category. Returns the source id so tasks can be remapped onto the new one. */
export function sanitizeImportedCategory(
  raw: unknown,
  existing: readonly CustomCategory[]
): { category: CustomCategory; sourceId: string | null } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.deletedAt != null) return null;
  const name = typeof r.name === 'string' ? cleanCategoryName(r.name) : '';
  if (!name) return null;
  const category = makeCategory(name, existing);
  if (typeof r.color === 'string' && (CATEGORY_COLOR_TOKENS as readonly string[]).includes(r.color)) {
    category.color = r.color;
  }
  return { category, sourceId: typeof r.id === 'string' ? r.id : null };
}
