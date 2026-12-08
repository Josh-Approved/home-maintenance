/**
 * Categories store, against the real tasks store (SQLite stubbed): making a
 * category never makes a twin, a rename can't collide, and deleting one moves
 * its tasks to General instead of losing them. Plus the bulk move the
 * Categories screen is built on.
 */

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
const mockSaveCategory = jest.fn((_c: unknown) => Promise.resolve());
const mockSaveTask = jest.fn((_t: unknown) => Promise.resolve());
const mockHardDelete = jest.fn((_table: string, _id: string) => Promise.resolve());
jest.mock('../db', () => ({
  loadAllTasks: () => Promise.resolve([]),
  loadAllCompletions: () => Promise.resolve([]),
  loadAllCategories: () => Promise.resolve([]),
  saveTask: (t: unknown) => mockSaveTask(t),
  saveCompletion: () => Promise.resolve(),
  saveCategory: (c: unknown) => mockSaveCategory(c),
  hardDelete: (table: string, id: string) => mockHardDelete(table, id),
}));
const mockTombstone = jest.fn((_id: string, _at: number) => Promise.resolve());
jest.mock('../../storage/kv', () => ({ putTombstone: (id: string, at: number) => mockTombstone(id, at) }));
jest.mock('../../lib/reminderAdapter', () => ({ syncAppReminders: jest.fn() }));

import { useCategoriesStore } from '../categories';
import { useTasksStore } from '../tasks';

beforeEach(() => {
  useCategoriesStore.setState({ categories: [], hydrated: true });
  useTasksStore.setState({ tasks: [], completions: [], hydrated: true });
  jest.clearAllMocks();
});

const add = (name: string, category: string) =>
  useTasksStore.getState().addTask({ name, category, intervalDays: 90 });
const categoryOf = (id: string) => useTasksStore.getState().tasks.find((t) => t.id === id)!.category;

describe('categories store', () => {
  it('makes a category and saves it', () => {
    const id = useCategoriesStore.getState().addCategory('  Vehicles ')!;
    expect(useCategoriesStore.getState().categories).toEqual([
      expect.objectContaining({ id, name: 'Vehicles' }),
    ]);
    expect(mockSaveCategory).toHaveBeenCalledTimes(1);
  });

  it('never makes a twin: an existing name (built-in included) picks that category', () => {
    const store = useCategoriesStore.getState();
    const id = store.addCategory('Vehicles')!;
    expect(store.addCategory('vehicles')).toBe(id);
    expect(store.addCategory('Plumbing')).toBe('plumbing');
    expect(store.addCategory('   ')).toBeNull();
    expect(useCategoriesStore.getState().categories).toHaveLength(1);
  });

  it('renames, but refuses a name another category already has', () => {
    const store = useCategoriesStore.getState();
    const a = store.addCategory('Vehicles')!;
    store.addCategory('Boat');
    expect(useCategoriesStore.getState().renameCategory(a, 'Cars')).toBe('ok');
    expect(useCategoriesStore.getState().renameCategory(a, 'boat')).toBe('taken');
    expect(useCategoriesStore.getState().renameCategory(a, 'Safety')).toBe('taken');
    expect(useCategoriesStore.getState().renameCategory(a, ' ')).toBe('empty');
    expect(useCategoriesStore.getState().categories.find((c) => c.id === a)!.name).toBe('Cars');
  });

  it('deleting a category moves its tasks to General; other tasks are untouched', () => {
    const vehicles = useCategoriesStore.getState().addCategory('Vehicles')!;
    const oil = add('Oil change', vehicles);
    const tyres = add('Rotate tyres', vehicles);
    const gutters = add('Clean gutters', 'exterior');
    useCategoriesStore.getState().deleteCategory(vehicles);
    expect(useCategoriesStore.getState().categories).toEqual([]);
    expect(categoryOf(oil)).toBe('general');
    expect(categoryOf(tyres)).toBe('general');
    expect(categoryOf(gutters)).toBe('exterior');
    expect(useTasksStore.getState().tasks).toHaveLength(3);
    expect(mockHardDelete).toHaveBeenCalledWith('categories', vehicles);
    expect(mockTombstone).toHaveBeenCalledWith(vehicles, expect.any(Number));
  });
});

describe('moveTasks (bulk re-file)', () => {
  it('moves every chosen task in one step and saves only the ones that changed', () => {
    const a = add('Oil change', 'general');
    const b = add('Rotate tyres', 'appliances');
    const c = add('Wash car', 'yard');
    const d = add('Clean gutters', 'exterior');
    mockSaveTask.mockClear();
    useTasksStore.getState().moveTasks([a, b, c], 'g-vehicles');
    expect([a, b, c].map(categoryOf)).toEqual(['g-vehicles', 'g-vehicles', 'g-vehicles']);
    expect(categoryOf(d)).toBe('exterior');
    expect(mockSaveTask).toHaveBeenCalledTimes(3);
    mockSaveTask.mockClear();
    useTasksStore.getState().moveTasks([a], 'g-vehicles'); // already there
    expect(mockSaveTask).not.toHaveBeenCalled();
  });
});
