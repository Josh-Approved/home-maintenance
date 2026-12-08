/**
 * Manual export / import (canon § Backup & restore Layer 3). The generic
 * file/share/pick plumbing lives in the shell's lib/backup.ts; this file owns
 * the domain part — what goes in the payload and how an imported payload is
 * sanitized (additive, never destructive: every id is re-minted, and the
 * task→completion, appliance→task and category→task links are remapped onto
 * the fresh ids). The user's own categories travel too: a category whose name
 * already exists on this install is merged into it rather than duplicated,
 * and a task whose category can't be found lands in General.
 * The remap logic is pure and unit-tested (src/lib/__tests__/transfer.test.ts).
 */

import { exportEnvelope, pickEnvelope } from './backup';
import {
  type MaintenanceTask,
  type Completion,
  activeCompletions,
  sanitizeImportedTask,
  sanitizeImportedCompletion,
} from '../data/task';
import { type Appliance, sanitizeImportedAppliance } from '../data/appliance';
import { CATEGORIES } from '../data/library';
import {
  type CustomCategory,
  cleanCategoryName,
  sanitizeImportedCategory,
} from '../data/category';

const APP_SLUG = 'home-maintenance';
const EXPORT_VERSION = 1;

export interface HomePayload {
  tasks: MaintenanceTask[];
  completions: Completion[];
  appliances: Appliance[];
  /** The user's own categories (older files have none: the key is optional
   *  on the way in, always written on the way out). */
  categories: CustomCategory[];
}

export async function exportData(payload: HomePayload): Promise<void> {
  // An undone completion stays in memory as a tombstone until the next launch;
  // it is not part of the user's history, so it never goes into their file.
  await exportEnvelope(APP_SLUG, EXPORT_VERSION, {
    ...payload,
    completions: activeCompletions(payload.completions),
  });
}

/** Pure sanitizer — parse an untrusted payload into safe, freshly-minted
 *  records with links remapped. `existing` is this install's own categories,
 *  so a same-named one in the file merges into it. Only categories that are
 *  genuinely new come back in `categories`. Exported for tests. */
export function sanitizePayload(
  payload: unknown,
  existing: readonly CustomCategory[] = []
): HomePayload {
  const p = (payload ?? {}) as Record<string, unknown>;
  const rawCategories = Array.isArray(p.categories) ? p.categories : [];
  const rawAppliances = Array.isArray(p.appliances) ? p.appliances : [];
  const rawTasks = Array.isArray(p.tasks) ? p.tasks : [];
  const rawCompletions = Array.isArray(p.completions) ? p.completions : [];

  const appliances: Appliance[] = [];
  const applianceIdMap = new Map<string, string>();
  for (const r of rawAppliances) {
    const got = sanitizeImportedAppliance(r);
    if (!got) continue;
    appliances.push(got.appliance);
    if (got.sourceId) applianceIdMap.set(got.sourceId, got.appliance.id);
  }

  const categories: CustomCategory[] = [];
  const categoryIdMap = new Map<string, string>();
  const byName = new Map(existing.map((c) => [c.name.toLocaleLowerCase(), c.id]));
  for (const r of rawCategories) {
    const got = sanitizeImportedCategory(r, [...existing, ...categories]);
    if (!got) continue;
    const key = cleanCategoryName(got.category.name).toLocaleLowerCase();
    const sameName = byName.get(key);
    const id = sameName ?? got.category.id;
    if (!sameName) {
      categories.push(got.category);
      byName.set(key, id);
    }
    if (got.sourceId) categoryIdMap.set(got.sourceId, id);
  }

  const tasks: MaintenanceTask[] = [];
  const taskIdMap = new Map<string, string>();
  for (const r of rawTasks) {
    const got = sanitizeImportedTask(r, CATEGORIES);
    if (!got) continue;
    // Remap the appliance link onto the freshly-minted id; drop dangling links.
    const srcApplianceId = (r as Record<string, unknown>).applianceId;
    got.task.applianceId =
      typeof srcApplianceId === 'string' ? applianceIdMap.get(srcApplianceId) : undefined;
    // A task filed under one of the user's own categories follows it onto the
    // merged or freshly-minted id; an unknown one has already become General.
    const srcCategory = (r as Record<string, unknown>).category;
    const mappedCategory =
      typeof srcCategory === 'string' ? categoryIdMap.get(srcCategory) : undefined;
    if (mappedCategory) got.task.category = mappedCategory;
    tasks.push(got.task);
    if (got.sourceId) taskIdMap.set(got.sourceId, got.task.id);
  }

  const completions: Completion[] = [];
  for (const r of rawCompletions) {
    const srcTaskId = (r as Record<string, unknown> | null)?.taskId;
    const newTaskId = typeof srcTaskId === 'string' ? taskIdMap.get(srcTaskId) : undefined;
    if (!newTaskId) continue; // a completion without its task is meaningless
    const safe = sanitizeImportedCompletion(r, newTaskId);
    if (safe) completions.push(safe);
  }

  return { tasks, completions, appliances, categories };
}

/** Pick a file and return the records to add. Empty payload on cancel / bad file. */
export async function pickAndParseData(
  existingCategories: readonly CustomCategory[] = []
): Promise<HomePayload> {
  const env = await pickEnvelope();
  if (!env) return { tasks: [], completions: [], appliances: [], categories: [] };
  return sanitizePayload(env.payload, existingCategories);
}
