/**
 * Component test — custom categories end to end, against the real stores
 * (SQLite stubbed): the Categories screen (move several tasks at once, new
 * category straight into moving, rename, delete) and the task editor's
 * category picker (a new category is made and picked in one go).
 *
 * The customer story this guards: tasks filed "slightly haphazardly" under
 * the built-ins must be re-sortable into the user's own categories without
 * opening each task.
 */

import React from 'react';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

jest.mock('expo-font', () => ({
  useFonts: () => [true, null],
  isLoaded: () => true,
  loadAsync: () => Promise.resolve(),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../../store/db', () => ({
  loadAllTasks: () => Promise.resolve([]),
  loadAllCompletions: () => Promise.resolve([]),
  loadAllAppliances: () => Promise.resolve([]),
  loadAllCategories: () => Promise.resolve([]),
  saveTask: () => Promise.resolve(),
  saveCompletion: () => Promise.resolve(),
  saveAppliance: () => Promise.resolve(),
  saveCategory: () => Promise.resolve(),
  hardDelete: () => Promise.resolve(),
}));
jest.mock('../../storage/kv', () => ({ putTombstone: () => Promise.resolve() }));
jest.mock('../../lib/reminderAdapter', () => ({
  syncAppReminders: jest.fn(),
  optInToReminders: jest.fn(() => Promise.resolve(true)),
}));

import CategoriesScreen from '../CategoriesScreen';
import { CategorySheet } from '../../components/CategorySheet';
import { useTasksStore } from '../../store/tasks';
import { useCategoriesStore } from '../../store/categories';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };
const HIDDEN = { includeHiddenElements: true } as const;

function renderCategories() {
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <CategoriesScreen
          /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
          navigation={navigation as any}
          /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
          route={{ key: 'Categories', name: 'Categories' } as any}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const add = (name: string, category: string) =>
  useTasksStore.getState().addTask({ name, category, intervalDays: 90 });
const categoryOf = (id: string) => useTasksStore.getState().tasks.find((t) => t.id === id)!.category;

beforeEach(() => {
  jest.clearAllMocks();
  useTasksStore.setState({ tasks: [], completions: [], hydrated: true });
  useCategoriesStore.setState({ categories: [], hydrated: true });
});

describe('Categories screen', () => {
  it('moves several tasks into a category in one go, leaving the rest alone', async () => {
    const user = userEvent.setup({ delay: 0 });
    const oil = add('Oil change', 'general');
    const tyres = add('Rotate tyres', 'exterior');
    const gutters = add('Clean gutters', 'exterior');
    const vehicles = useCategoriesStore.getState().addCategory('Vehicles')!;
    await renderCategories();

    await user.press(screen.getByRole('button', { name: 'Vehicles' }));
    await user.press(await screen.findByRole('checkbox', { name: 'Oil change' }));
    await user.press(screen.getByRole('checkbox', { name: 'Rotate tyres' }));
    expect(screen.getByRole('checkbox', { name: 'Oil change' })).toBeChecked();
    await user.press(screen.getByRole('button', { name: 'Move 2 tasks' }));

    expect(categoryOf(oil)).toBe(vehicles);
    expect(categoryOf(tyres)).toBe(vehicles);
    expect(categoryOf(gutters)).toBe('exterior');
    expect(await screen.findByText('2 tasks')).toBeTruthy();
  });

  it('only offers tasks that are not already in the category', async () => {
    const user = userEvent.setup({ delay: 0 });
    add('Clean gutters', 'exterior');
    add('Bleed radiators', 'hvac');
    await renderCategories();

    await user.press(screen.getByRole('button', { name: 'Exterior' }));

    expect(await screen.findByRole('checkbox', { name: 'Bleed radiators' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Clean gutters' })).toBeNull();
  });

  it('makes a new category and goes straight to moving tasks into it', async () => {
    const user = userEvent.setup({ delay: 0 });
    const oil = add('Oil change', 'general');
    await renderCategories();

    await user.press(screen.getByRole('button', { name: 'New category' }));
    await user.type(screen.getByPlaceholderText('Vehicles, garage, cabin…', HIDDEN), 'Vehicles');
    await user.press(screen.getByRole('button', { name: 'Add' }));

    const made = useCategoriesStore.getState().categories;
    expect(made.map((c) => c.name)).toEqual(['Vehicles']);
    expect(await screen.findByText('Move to Vehicles')).toBeTruthy();
    await user.press(screen.getByRole('checkbox', { name: 'Oil change' }));
    await user.press(screen.getByRole('button', { name: 'Move 1 task' }));
    expect(categoryOf(oil)).toBe(made[0].id);
  });

  it('renames one of your own categories from its options', async () => {
    const user = userEvent.setup({ delay: 0 });
    const id = useCategoriesStore.getState().addCategory('Vehicles')!;
    await renderCategories();

    await user.press(screen.getByRole('button', { name: 'Options for Vehicles' }));
    await user.press(await screen.findByRole('button', { name: 'Rename' }));
    const input = await screen.findByLabelText('Rename category', HIDDEN);
    await user.clear(input);
    await user.type(input, 'Cars');
    await user.press(screen.getByRole('button', { name: 'Save' }));

    expect(useCategoriesStore.getState().categories.find((c) => c.id === id)!.name).toBe('Cars');
    expect(await screen.findByRole('button', { name: 'Cars' })).toBeTruthy();
  });

  it('deletes one of your own categories after a confirm; its tasks move to General', async () => {
    const user = userEvent.setup({ delay: 0 });
    const vehicles = useCategoriesStore.getState().addCategory('Vehicles')!;
    const oil = add('Oil change', vehicles);
    await renderCategories();

    await user.press(screen.getByRole('button', { name: 'Options for Vehicles' }));
    await user.press(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Its 1 task moves to General.', HIDDEN)).toBeTruthy();
    expect(screen.getByText('Delete Vehicles?', HIDDEN)).toBeTruthy();
    const deletes = screen.getAllByRole('button', { name: 'Delete' });
    await user.press(deletes[deletes.length - 1]);

    await waitFor(() => expect(useCategoriesStore.getState().categories).toEqual([]));
    expect(categoryOf(oil)).toBe('general');
    expect(useTasksStore.getState().tasks).toHaveLength(1);
  });

  it('gives the built-in categories no rename or delete', async () => {
    await renderCategories();
    expect(screen.getByRole('button', { name: 'Plumbing' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Options for/ })).toBeNull();
  });
});

describe('category picker (task editor)', () => {
  async function renderSheet(onPick = jest.fn(), onClose = jest.fn()) {
    await render(
      <GestureHandlerRootView>
        <SafeAreaProvider initialMetrics={METRICS}>
          <CategorySheet visible value="general" onPick={onPick} onClose={onClose} />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
    return { onPick, onClose };
  }

  it('lists your own categories alongside the built-ins', async () => {
    useCategoriesStore.getState().addCategory("Parents' house");
    await renderSheet();
    const general = await screen.findByRole('button', { name: 'General' });
    expect(general).toBeSelected();
    expect(screen.getByRole('button', { name: "Parents' house" })).toBeTruthy();
  });

  it('makes a new category and picks it straight away', async () => {
    const user = userEvent.setup({ delay: 0 });
    const { onPick, onClose } = await renderSheet();

    await user.press(screen.getByRole('button', { name: 'New category' }));
    await user.type(screen.getByPlaceholderText('Vehicles, garage, cabin…', HIDDEN), 'Vehicles');
    await user.press(screen.getByRole('button', { name: 'Add' }));

    const [made] = useCategoriesStore.getState().categories;
    expect(made.name).toBe('Vehicles');
    expect(onPick).toHaveBeenCalledWith(made.id);
    expect(onClose).toHaveBeenCalled();
  });

  it('typing the name of a category that exists picks it instead of making a twin', async () => {
    const user = userEvent.setup({ delay: 0 });
    const { onPick } = await renderSheet();

    await user.press(screen.getByRole('button', { name: 'New category' }));
    await user.type(screen.getByPlaceholderText('Vehicles, garage, cabin…', HIDDEN), 'plumbing');
    await user.press(screen.getByRole('button', { name: 'Add' }));

    expect(onPick).toHaveBeenCalledWith('plumbing');
    expect(useCategoriesStore.getState().categories).toEqual([]);
  });
});

