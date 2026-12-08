/**
 * The user's own categories — same idiom as tasks.ts / appliances.ts:
 * synchronous Zustand updates, fire-and-forget SQLite persistence, deletes
 * that hard-delete and leave a tombstone (canon § Backup #5).
 *
 * Deleting a category never deletes a task: its tasks move to General first.
 */

import { create } from 'zustand';
import {
  type CustomCategory,
  makeCategory,
  cleanCategoryName,
  findCategoryByName,
} from '../data/category';
import type { CategoryId } from '../data/library';
import { putTombstone } from '../storage/kv';
import { loadAllCategories, saveCategory, hardDelete } from './db';
import { useTasksStore } from './tasks';
import { t } from '../i18n';
import { logEvent, logError } from '../feedback/log';

interface CategoriesState {
  categories: CustomCategory[];
  hydrated: boolean;
  hydrate: () => Promise<void>;

  /** Make a category from what the user typed. A name that matches one that
   *  already exists (built-in label included, any case) returns that one
   *  instead of making a twin. Returns null for an empty name. */
  addCategory: (name: string) => CategoryId | null;
  /** Rename one of the user's categories. Returns 'taken' when another
   *  category already has that name (nothing changes), 'empty' for a blank
   *  name, 'ok' otherwise. */
  renameCategory: (id: string, name: string) => 'ok' | 'taken' | 'empty';
  /** Delete one of the user's categories; its tasks move to General. */
  deleteCategory: (id: string) => void;
  /** Additive import: records arrive already sanitized and de-duplicated
   *  (lib/transfer.ts). */
  importCategories: (incoming: CustomCategory[]) => number;
}

const builtInLabel = (id: string) => t(`category.${id}`);

function persist(c: CustomCategory): void {
  saveCategory(c).catch((err) => console.warn('home-maintenance: failed to persist category', err));
}

export const useCategoriesStore = create<CategoriesState>()((set, get) => ({
  categories: [],
  hydrated: false,

  hydrate: async () => {
    try {
      const loaded = await loadAllCategories();
      logEvent('categories', 'hydrated', { categories: loaded.length });
      set({ categories: loaded, hydrated: true });
    } catch (err) {
      logError('categories', err, { during: 'hydrate' });
      console.warn('home-maintenance: failed to load categories', err);
      set({ hydrated: true });
    }
  },

  addCategory: (name) => {
    if (!cleanCategoryName(name)) return null;
    const existing = findCategoryByName(name, get().categories, builtInLabel);
    if (existing) return existing;
    const category = makeCategory(name, get().categories);
    set((s) => ({ categories: [...s.categories, category] }));
    persist(category);
    return category.id;
  },

  renameCategory: (id, name) => {
    const clean = cleanCategoryName(name);
    if (!clean) return 'empty';
    if (findCategoryByName(clean, get().categories, builtInLabel, id)) return 'taken';
    set((s) => ({
      categories: s.categories.map((c) => {
        if (c.id !== id || c.name === clean) return c;
        const next = { ...c, name: clean, updatedAt: Date.now() };
        persist(next);
        return next;
      }),
    }));
    return 'ok';
  },

  deleteCategory: (id) => {
    if (!get().categories.some((c) => c.id === id)) return;
    const tasks = useTasksStore.getState();
    tasks.moveTasks(
      tasks.tasks.filter((task) => task.category === id).map((task) => task.id),
      'general'
    );
    set((s) => ({ categories: s.categories.filter((c) => c.id !== id) }));
    hardDelete('categories', id).catch((err) =>
      console.warn('home-maintenance: failed to delete category', err)
    );
    putTombstone(id, Date.now()).catch(() => {});
  },

  importCategories: (incoming) => {
    if (incoming.length === 0) return 0;
    set((s) => ({ categories: [...s.categories, ...incoming] }));
    for (const c of incoming) persist(c);
    return incoming.length;
  },
}));
