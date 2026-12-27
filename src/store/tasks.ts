/**
 * Tasks + completions store — Zustand state with disk-backed persistence.
 * React state updates synchronously (UI feels instant); the SQLite save runs
 * fire-and-forget. The store is the in-memory source of truth; db.ts is
 * durable backup.
 *
 * Every mutation that can move a due date ends with syncAppReminders() — the
 * scheduled local notifications always mirror the current schedule state.
 *
 * Note the curried `create<State>()(...)` form — Zustand v5 requires it
 * (stack/zustand.md); the v4-style `create<State>(...)` type-checks but fails
 * silently at runtime.
 */

import { create } from 'zustand';
import {
  type MaintenanceTask,
  type Completion,
  makeTask,
  makeCompletion,
  completionsFor,
  withLastDoneAt,
  withEntryEdited,
} from '../data/task';
import type { CategoryId, LibraryTask } from '../data/library';
import { putTombstone } from '../storage/kv';
import { loadAllTasks, loadAllCompletions, saveTask, saveCompletion, hardDelete } from './db';
import { syncAppReminders } from '../lib/reminderAdapter';
import { logEvent, logError } from '../feedback/log';
import { QA_MODE } from '../qa/qaMode';
import { qaTasks, qaCompletions } from '../qa/fixtures';

export type NewTaskFields = Parameters<typeof makeTask>[0];
export type TaskEdits = Partial<
  Pick<
    MaintenanceTask,
    | 'name'
    | 'category'
    | 'intervalDays'
    | 'applianceId'
    | 'reminder'
    | 'reminderLeadDays'
    | 'reminderRepeatDays'
    | 'reminderRepeatCount'
    | 'note'
  >
>;

interface TasksState {
  tasks: MaintenanceTask[];
  completions: Completion[];
  hydrated: boolean;
  hydrate: () => Promise<void>;

  addTask: (fields: NewTaskFields) => string;
  /** Add several library tasks at once (the starter-library picker). Items may
   *  arrive with an already-resolved applianceId (name-matched by the caller).
   *  Returns the ids of the tasks actually created, for the setup step. */
  addFromLibrary: (items: (LibraryTask & { applianceId?: string })[]) => string[];
  updateTask: (id: string, edits: TaskEdits) => void;
  /** Re-file several tasks under one category in a single step (the
   *  Categories screen's "move tasks here", and a deleted category's tasks
   *  falling back to General). A category never moves a due date, so no
   *  reminder resync. */
  moveTasks: (ids: readonly string[], category: CategoryId) => void;
  deleteTask: (id: string) => void;

  /** One-tap done: stamps a completion (backdatable, optionally with a note)
   *  and rolls the schedule. Also how a forgotten past service is logged.
   *  Returns the new entry's id so the caller can offer "Add note". */
  markDone: (taskId: string, at?: number, note?: string) => string;
  /** Set or correct when this task was last serviced: moves the latest
   *  completion to `at`, or records one if the task was never done. */
  setLastDone: (taskId: string, at: number) => void;
  /** Undo the most recent completion (tombstone — the history stays honest). */
  undoLastDone: (taskId: string) => void;
  /** Undo one completion by the id markDone returned. Another entry for the
   *  same task can be dated later, so "the latest" isn't always the one. */
  undoDone: (entryId: string) => void;
  /** Correct one history entry: its date, its note, or both. `note: ''`
   *  clears the note. A date change re-rolls the schedule. */
  updateEntry: (id: string, edits: { at?: number; note?: string }) => void;
  /** Remove one history entry the user didn't mean to keep (an accidental
   *  done, a duplicate). Gone for real, note included: hard delete plus a
   *  tombstone (canon § Backup #5), the same path a deleted task takes. */
  deleteEntry: (id: string) => void;

  importData: (tasks: MaintenanceTask[], completions: Completion[]) => number;
}

function persistTask(t: MaintenanceTask): void {
  saveTask(t).catch((err) => console.warn('home-maintenance: failed to persist task', err));
}
function persistCompletion(c: Completion): void {
  saveCompletion(c).catch((err) => console.warn('home-maintenance: failed to persist completion', err));
}

export const useTasksStore = create<TasksState>()((set, get) => ({
  tasks: [],
  completions: [],
  hydrated: false,

  hydrate: async () => {
    try {
      const [tasks, completions] = await Promise.all([loadAllTasks(), loadAllCompletions()]);
      if (QA_MODE && tasks.length === 0) {
        set({ tasks: qaTasks(), completions: qaCompletions(), hydrated: true });
        return;
      }
      // The counts that answer "I opened it and my upkeep list was empty".
      logEvent('tasks', 'hydrated', {
        tasks: tasks.length,
        completions: completions.length,
      });
      set({ tasks, completions, hydrated: true });
      syncAppReminders(get().tasks, get().completions);
    } catch (err) {
      logError('tasks', err, { during: 'hydrate' });
      console.warn('home-maintenance: failed to load from disk', err);
      set({ hydrated: true });
    }
  },

  addTask: (fields) => {
    const task = makeTask(fields);
    set((s) => ({ tasks: [task, ...s.tasks] }));
    persistTask(task);
    syncAppReminders(get().tasks, get().completions);
    return task.id;
  },

  addFromLibrary: (items) => {
    const existing = new Set(
      get().tasks.filter((t) => t.deletedAt == null && t.libraryId).map((t) => t.libraryId)
    );
    const fresh = items
      .filter((i) => !existing.has(i.id))
      .map((i) =>
        makeTask({
          name: i.name,
          category: i.category,
          intervalDays: i.intervalDays,
          note: i.note,
          libraryId: i.id,
          applianceId: i.applianceId,
        })
      );
    if (fresh.length === 0) return [];
    set((s) => ({ tasks: [...fresh, ...s.tasks] }));
    for (const t of fresh) persistTask(t);
    syncAppReminders(get().tasks, get().completions);
    return fresh.map((t) => t.id);
  },

  updateTask: (id, edits) => {
    set((s) => ({
      tasks: s.tasks.map((t) => {
        if (t.id !== id) return t;
        const next = { ...t, ...edits, updatedAt: Date.now() };
        if (edits.name !== undefined) next.name = edits.name.trim() || t.name;
        if (edits.note !== undefined) next.note = edits.note?.trim() ? edits.note.trim() : undefined;
        persistTask(next);
        return next;
      }),
    }));
    syncAppReminders(get().tasks, get().completions);
  },

  moveTasks: (ids, category) => {
    const wanted = new Set(ids);
    const now = Date.now();
    const moved: MaintenanceTask[] = [];
    set((s) => ({
      tasks: s.tasks.map((t) => {
        if (!wanted.has(t.id) || t.category === category) return t;
        const next = { ...t, category, updatedAt: now };
        moved.push(next);
        return next;
      }),
    }));
    for (const t of moved) persistTask(t);
  },

  deleteTask: (id) => {
    // "Its history goes with it" (the confirm copy): the task's entries, and
    // any notes on them, are removed too rather than left orphaned in the DB.
    const history = get().completions.filter((c) => c.taskId === id);
    const now = Date.now();
    set((s) => ({
      tasks: s.tasks.filter((t) => t.id !== id),
      completions: s.completions.filter((c) => c.taskId !== id),
    }));
    hardDelete('tasks', id).catch((err) => console.warn('home-maintenance: failed to delete', err));
    putTombstone(id, now).catch(() => {});
    for (const c of history) {
      hardDelete('completions', c.id).catch((err) =>
        console.warn('home-maintenance: failed to delete history entry', err)
      );
      putTombstone(c.id, now).catch(() => {});
    }
    syncAppReminders(get().tasks, get().completions);
  },

  markDone: (taskId, at, note) => {
    const completion = makeCompletion(taskId, at, note);
    set((s) => ({ completions: [completion, ...s.completions] }));
    persistCompletion(completion);
    syncAppReminders(get().tasks, get().completions);
    return completion.id;
  },

  setLastDone: (taskId, at) => {
    const { completions, changed } = withLastDoneAt(taskId, get().completions, at);
    set({ completions });
    persistCompletion(changed);
    syncAppReminders(get().tasks, get().completions);
  },

  undoLastDone: (taskId) => {
    const latest = completionsFor(taskId, get().completions)[0];
    if (latest) get().undoDone(latest.id);
  },

  undoDone: (entryId) => {
    const entry = get().completions.find((c) => c.id === entryId);
    if (!entry) return;
    const dead = { ...entry, deletedAt: Date.now() };
    set((s) => ({ completions: s.completions.map((c) => (c.id === entryId ? dead : c)) }));
    persistCompletion(dead);
    syncAppReminders(get().tasks, get().completions);
  },

  updateEntry: (id, edits) => {
    const result = withEntryEdited(get().completions, id, edits);
    if (!result) return;
    set({ completions: result.completions });
    persistCompletion(result.changed);
    if (edits.at !== undefined) syncAppReminders(get().tasks, get().completions);
  },

  deleteEntry: (id) => {
    if (!get().completions.some((c) => c.id === id)) return;
    set((s) => ({ completions: s.completions.filter((c) => c.id !== id) }));
    hardDelete('completions', id).catch((err) =>
      console.warn('home-maintenance: failed to delete history entry', err)
    );
    putTombstone(id, Date.now()).catch(() => {});
    syncAppReminders(get().tasks, get().completions);
  },

  importData: (tasks, completions) => {
    if (tasks.length === 0 && completions.length === 0) return 0;
    set((s) => ({
      tasks: [...tasks, ...s.tasks],
      completions: [...completions, ...s.completions],
    }));
    for (const t of tasks) persistTask(t);
    for (const c of completions) persistCompletion(c);
    syncAppReminders(get().tasks, get().completions);
    return tasks.length;
  },
}));
