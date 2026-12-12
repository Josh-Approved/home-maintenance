/**
 * Component test — the task editor's three hub actions (Uplevel-3 T3 action
 * coverage): Save, the reminder switch, and Delete.
 *
 * The reminder switch is the app's ONLY notification-permission ask, so it
 * gets the most attention: turning it on must go through the adapter (which
 * computes the plan BEFORE raising the OS dialog — canon § Notifications), and
 * a refused permission must snap the switch back off rather than leaving the
 * user looking at a promise the OS will not keep. Turning it OFF must never ask
 * for anything.
 *
 * The tasks store is real with only its SQLite layer stubbed, so Save and
 * Delete are asserted against the records the store actually holds.
 */

import React from 'react';
import { act, fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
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
  saveTask: () => Promise.resolve(),
  saveCompletion: () => Promise.resolve(),
  saveAppliance: () => Promise.resolve(),
  hardDelete: () => Promise.resolve(),
}));
jest.mock('../../storage/kv', () => ({ putTombstone: () => Promise.resolve() }));

// The adapter fronts expo-notifications. Mocking it (never the screen) is what
// lets the test say whether the ask happened and what the switch did about the
// answer.
const mockOptIn = jest.fn((_draft: Record<string, unknown>) => Promise.resolve(true));
jest.mock('../../lib/reminderAdapter', () => ({
  syncAppReminders: jest.fn(),
  optInToReminders: (draft: Record<string, unknown>) => mockOptIn(draft),
}));

import TaskEditScreen from '../TaskEditScreen';
import { useTasksStore } from '../../store/tasks';
import { DAY } from '../../data/task';
import { formatDate } from '../../i18n';

/** A history row is named by its date (plus its note, when it has one). */
const entryName = (at: number) => formatDate(at, { year: 'numeric', month: 'short', day: 'numeric' });

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderEditor(params: { taskId?: string; applianceId?: string; entryId?: string } = {}) {
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <TaskEditScreen
          /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
          navigation={navigation as any}
          /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
          route={{ key: 'TaskEdit', name: 'TaskEdit', params } as any}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function seedTask(fields: Partial<Parameters<ReturnType<typeof useTasksStore.getState>['addTask']>[0]> = {}) {
  return useTasksStore
    .getState()
    .addTask({ name: 'Flush water heater', category: 'plumbing', intervalDays: 365, ...fields });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOptIn.mockResolvedValue(true);
  useTasksStore.setState({ tasks: [], completions: [] });
});

describe('TaskEditScreen', () => {
  it('saves a new task into the store and returns', async () => {
    const user = userEvent.setup({ delay: 0 });
    await renderEditor();

    await user.type(screen.getByLabelText('Name'), 'Clean gutters');
    await user.press(screen.getByRole('button', { name: 'Done' }));

    const tasks = useTasksStore.getState().tasks;
    expect(tasks).toHaveLength(1);
    expect(tasks[0].name).toBe('Clean gutters');
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('saves edits onto the existing task rather than adding a second one', async () => {
    const taskId = seedTask();
    const user = userEvent.setup({ delay: 0 });
    await renderEditor({ taskId });

    await user.type(screen.getByLabelText('Note (optional)'), 'Basement, north wall');
    await user.press(screen.getByRole('button', { name: 'Done' }));

    const tasks = useTasksStore.getState().tasks;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ id: taskId, note: 'Basement, north wall' });
  });

  it('will not save a task with no name', async () => {
    const user = userEvent.setup({ delay: 0 });
    await renderEditor();

    await user.press(screen.getByRole('button', { name: 'Done' }));

    expect(useTasksStore.getState().tasks).toHaveLength(0);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('asks for notification permission when the reminder is switched on', async () => {
    const taskId = seedTask();
    await renderEditor({ taskId });

    // Switch is driven by its valueChange event, not a press — and the handler
    // is async (it awaits the permission answer), so act() flushes it.
    await act(async () => {
      fireEvent(screen.getByRole('switch', { name: 'Reminder' }), 'valueChange', true);
    });

    expect(mockOptIn).toHaveBeenCalledTimes(1);
    // The plan is handed to the adapter, which is what lets it decide whether
    // an ask is even warranted before raising the OS dialog.
    expect(mockOptIn.mock.calls[0][0]).toMatchObject({ intervalDays: 365 });
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Reminder' }).props.value).toBe(true));
  });

  it('snaps the reminder back off when permission is refused', async () => {
    mockOptIn.mockResolvedValue(false);
    const taskId = seedTask();
    await renderEditor({ taskId });

    // Switch is driven by its valueChange event, not a press — and the handler
    // is async (it awaits the permission answer), so act() flushes it.
    await act(async () => {
      fireEvent(screen.getByRole('switch', { name: 'Reminder' }), 'valueChange', true);
    });

    // Leaving it on would show a reminder the OS will never deliver.
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Reminder' }).props.value).toBe(false)
    );
  });

  it('never raises the permission dialog when the reminder is switched off', async () => {
    const taskId = seedTask({ reminder: true });
    await renderEditor({ taskId });

    await act(async () => {
      fireEvent(screen.getByRole('switch', { name: 'Reminder' }), 'valueChange', false);
    });

    expect(mockOptIn).not.toHaveBeenCalled();
  });

  it('deletes the task only after the confirm', async () => {
    const taskId = seedTask();
    let confirm: (() => void) | undefined;
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      confirm = buttons?.find((b) => b.style === 'destructive')?.onPress as () => void;
    });
    const user = userEvent.setup({ delay: 0 });
    await renderEditor({ taskId });

    await user.press(screen.getByRole('button', { name: 'Delete task' }));

    // A mis-tap on a destructive control must cost nothing.
    expect(useTasksStore.getState().tasks).toHaveLength(1);
    expect(confirm).toBeDefined();

    await act(async () => confirm!());

    await waitFor(() => expect(useTasksStore.getState().tasks).toHaveLength(0));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('offers no Delete at all while the task is still being created', async () => {
    await renderEditor();

    // Nothing exists yet, so a delete control would be a dead end.
    expect(screen.queryByRole('button', { name: 'Delete task' })).toBeNull();
  });
});

describe('TaskEditScreen history', () => {
  const live = () => useTasksStore.getState().completions.filter((c) => !c.deletedAt);

  function captureConfirm() {
    const box: { confirm?: () => void } = {};
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      box.confirm = buttons?.find((b) => b.style === 'destructive')?.onPress as () => void;
    });
    return box;
  }

  it('writes a note onto one history entry, not onto the task', async () => {
    const taskId = seedTask();
    const store = useTasksStore.getState();
    const older = store.markDone(taskId, Date.now() - 400 * DAY);
    const recent = store.markDone(taskId, Date.now() - 20 * DAY);
    const user = userEvent.setup({ delay: 0 });
    await renderEditor({ taskId });

    await user.press(screen.getByRole('button', { name: entryName(Date.now() - 20 * DAY) }));
    await user.type(await screen.findByLabelText('Note (optional)'), 'Anode rod half gone');
    await user.press(screen.getAllByRole('button', { name: 'Done' }).at(-1)!);

    const byId = Object.fromEntries(live().map((c) => [c.id, c]));
    expect(byId[recent].note).toBe('Anode rod half gone');
    expect(byId[older].note).toBeUndefined();
    expect(useTasksStore.getState().tasks[0].note).toBeUndefined();
    // The hub shows the note under its date once the pane closes.
    expect(await screen.findByText('Anode rod half gone')).toBeTruthy();
  });

  it('deletes an accidental entry only after the confirm, and the schedule follows', async () => {
    const taskId = seedTask({ intervalDays: 30 });
    const store = useTasksStore.getState();
    const real = Date.now() - 10 * DAY;
    store.markDone(taskId, real);
    store.markDone(taskId); // the mis-tap, today
    const box = captureConfirm();
    const user = userEvent.setup({ delay: 0 });
    await renderEditor({ taskId });

    await user.press(screen.getByRole('button', { name: entryName(Date.now()) }));
    await user.press(await screen.findByRole('button', { name: 'Delete entry' }));

    // A mis-tap on a destructive control must cost nothing.
    expect(live()).toHaveLength(2);
    await act(async () => box.confirm!());

    await waitFor(() => expect(live()).toHaveLength(1));
    expect(live()[0].at).toBe(real);
  });

  it('keeps the remaining entry where it is when the task is saved after a delete', async () => {
    // The Last done row holds a draft date. If it were captured when the
    // screen opened, Save would drag the surviving entry onto the deleted
    // one's date, silently undoing the delete.
    const taskId = seedTask({ intervalDays: 30 });
    const store = useTasksStore.getState();
    const real = Date.now() - 10 * DAY;
    store.markDone(taskId, real);
    store.markDone(taskId);
    const box = captureConfirm();
    const user = userEvent.setup({ delay: 0 });
    await renderEditor({ taskId });

    await user.press(screen.getByRole('button', { name: entryName(Date.now()) }));
    await user.press(await screen.findByRole('button', { name: 'Delete entry' }));
    await act(async () => box.confirm!());
    await waitFor(() => expect(live()).toHaveLength(1));

    // Wait for the entry pane to finish sliding out so the hub's Save is the
    // one pressed.
    await waitFor(() => expect(screen.queryByText('History entry')).toBeNull());
    await user.press(screen.getByRole('button', { name: 'Done' }));

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(live()).toHaveLength(1);
    expect(live()[0].at).toBe(real);
  });

  it('logs a past service that never got tapped in, with its note', async () => {
    const taskId = seedTask();
    const user = userEvent.setup({ delay: 0 });
    await renderEditor({ taskId });

    await user.press(screen.getByRole('button', { name: 'Add a past entry' }));
    await user.press(await screen.findByRole('button', { name: '1 week ago' }));
    await user.type(screen.getByLabelText('Note (optional)'), 'Done by the plumber');
    await user.press(screen.getAllByRole('button', { name: 'Done' }).at(-1)!);

    expect(live()).toHaveLength(1);
    expect(live()[0]).toMatchObject({ taskId, note: 'Done by the plumber' });
    const daysAgo = Math.round((Date.now() - live()[0].at) / DAY);
    expect(daysAgo).toBe(7);
  });

  it('opens straight onto the entry Due sent it, ready for a note', async () => {
    const taskId = seedTask();
    const entryId = useTasksStore.getState().markDone(taskId);
    await renderEditor({ taskId, entryId });

    expect(await screen.findByText('History entry')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete entry' })).toBeTruthy();
  });

  it('takes the task’s history with it when the task is deleted', async () => {
    const keep = seedTask({ name: 'Clean gutters' });
    const taskId = seedTask();
    const store = useTasksStore.getState();
    store.markDone(taskId, Date.now() - 5 * DAY, 'Sediment flushed');
    store.markDone(keep);
    const box = captureConfirm();
    const user = userEvent.setup({ delay: 0 });
    await renderEditor({ taskId });

    await user.press(screen.getByRole('button', { name: 'Delete task' }));
    await act(async () => box.confirm!());

    // "Its history goes with it" has to be true of the notes too; the other
    // task's history is untouched.
    await waitFor(() => expect(useTasksStore.getState().completions).toHaveLength(1));
    expect(useTasksStore.getState().completions[0].taskId).toBe(keep);
  });
});
