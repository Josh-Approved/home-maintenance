/**
 * Import remap tests — a restored backup must keep its task→completion and
 * appliance→task links working on freshly-minted ids, and must never crash on
 * a hostile file.
 */

const mockExportEnvelope = jest.fn((..._args: unknown[]) => Promise.resolve());
jest.mock('../backup', () => ({
  exportEnvelope: (...args: unknown[]) => mockExportEnvelope(...args),
  pickEnvelope: () => Promise.resolve(null),
}));

import { sanitizePayload, exportData } from '../transfer';

describe('exportData', () => {
  it('writes only the live history: an undone entry is not part of the file', async () => {
    await exportData({
      tasks: [],
      appliances: [],
      categories: [],
      completions: [
        { id: 'c1', taskId: 't1', at: 1, createdAt: 1, note: 'kept' },
        { id: 'c2', taskId: 't1', at: 2, createdAt: 2, deletedAt: 3 },
      ],
    });
    const payload = mockExportEnvelope.mock.calls[0][2] as { completions: { id: string }[] };
    expect(payload.completions.map((c) => c.id)).toEqual(['c1']);
  });
});

describe('sanitizePayload', () => {
  it('remints ids and remaps completion + appliance links onto them', () => {
    const got = sanitizePayload({
      appliances: [{ id: 'a1', name: 'Furnace', brand: 'Carrier' }],
      tasks: [{ id: 't1', name: 'Replace filter', category: 'hvac', intervalDays: 90, applianceId: 'a1' }],
      completions: [{ id: 'c1', taskId: 't1', at: 1750000000000 }],
    });
    expect(got.appliances).toHaveLength(1);
    expect(got.tasks).toHaveLength(1);
    expect(got.completions).toHaveLength(1);
    expect(got.tasks[0].id).not.toBe('t1');
    expect(got.tasks[0].applianceId).toBe(got.appliances[0].id);
    expect(got.completions[0].taskId).toBe(got.tasks[0].id);
  });

  it('drops completions whose task did not import, and dangling appliance links', () => {
    const got = sanitizePayload({
      tasks: [{ id: 't1', name: 'x', category: 'yard', intervalDays: 30, applianceId: 'missing' }],
      completions: [
        { id: 'c1', taskId: 't1', at: 1750000000000 },
        { id: 'c2', taskId: 'ghost', at: 1750000000000 },
      ],
    });
    expect(got.tasks[0].applianceId).toBeUndefined();
    expect(got.completions).toHaveLength(1);
  });

  it('restores each history entry with its own note, minus entries the user removed', () => {
    const got = sanitizePayload({
      tasks: [{ id: 't1', name: 'Descale coffee machine', category: 'appliances', intervalDays: 60 }],
      completions: [
        { id: 'c1', taskId: 't1', at: 1750000000000, note: 'Nozzle fully clogged' },
        { id: 'c2', taskId: 't1', at: 1755000000000 },
        { id: 'c3', taskId: 't1', at: 1756000000000, deletedAt: 1756000500000 },
      ],
    });
    expect(got.completions).toHaveLength(2);
    expect(got.completions.map((c) => c.note)).toEqual(['Nozzle fully clogged', undefined]);
  });

  it('survives garbage without throwing', () => {
    expect(sanitizePayload(null)).toEqual({ tasks: [], completions: [], appliances: [], categories: [] });
    expect(
      sanitizePayload({ tasks: 'nope', completions: 7, appliances: [{}], categories: [{}, 'x', null] })
    ).toEqual({
      tasks: [],
      completions: [],
      appliances: [],
      categories: [],
    });
  });
});

describe('custom categories in the file', () => {
  const file = {
    categories: [
      { id: 'g-src-1', name: 'Vehicles', color: 'cat-10', createdAt: 1, updatedAt: 1 },
      { id: 'g-src-2', name: "Parents' house", color: 'not-a-token', createdAt: 1, updatedAt: 1 },
      { id: 'g-src-3', name: 'Gone', color: 'cat-11', createdAt: 1, updatedAt: 1, deletedAt: 2 },
    ],
    tasks: [
      { id: 't1', name: 'Oil change', category: 'g-src-1', intervalDays: 180 },
      { id: 't2', name: 'Check their smoke alarms', category: 'g-src-2', intervalDays: 180 },
      { id: 't3', name: 'Orphan', category: 'g-src-3', intervalDays: 30 },
      { id: 't4', name: 'Stranger', category: 'g-never-seen', intervalDays: 30 },
      { id: 't5', name: 'Bleed radiators', category: 'hvac', intervalDays: 365 },
    ],
  };

  it('brings the categories over with fresh ids and keeps tasks filed under them', () => {
    const out = sanitizePayload(file);
    expect(out.categories.map((c) => c.name)).toEqual(['Vehicles', "Parents' house"]);
    const vehicles = out.categories.find((c) => c.name === 'Vehicles')!;
    const parents = out.categories.find((c) => c.name === "Parents' house")!;
    expect(vehicles.id).not.toBe('g-src-1');
    expect(vehicles.color).toBe('cat-10'); // a real token is kept
    expect(parents.color).toMatch(/^cat-\d+$/); // a bad one is replaced, never stored
    const byName = Object.fromEntries(out.tasks.map((t) => [t.name, t.category]));
    expect(byName['Oil change']).toBe(vehicles.id);
    expect(byName['Check their smoke alarms']).toBe(parents.id);
    expect(byName['Bleed radiators']).toBe('hvac');
  });

  it('files a task whose category is missing or deleted under General, never drops it', () => {
    const byName = Object.fromEntries(sanitizePayload(file).tasks.map((t) => [t.name, t.category]));
    expect(byName.Orphan).toBe('general');
    expect(byName.Stranger).toBe('general');
  });

  it('merges into a same-named category this install already has instead of duplicating it', () => {
    const mine = [{ id: 'g-mine', name: 'vehicles', color: 'cat-12', createdAt: 1, updatedAt: 1 }];
    const out = sanitizePayload(file, mine);
    expect(out.categories.map((c) => c.name)).toEqual(["Parents' house"]);
    expect(out.tasks.find((t) => t.name === 'Oil change')!.category).toBe('g-mine');
  });

  it('reads an older file with no categories key exactly as before', () => {
    const out = sanitizePayload({ tasks: [{ id: 't1', name: 'X', category: 'yard', intervalDays: 7 }] });
    expect(out.categories).toEqual([]);
    expect(out.tasks[0].category).toBe('yard');
  });

  it('writes the categories into the export', async () => {
    mockExportEnvelope.mockClear();
    const cat = { id: 'g1', name: 'Vehicles', color: 'cat-10', createdAt: 1, updatedAt: 1 };
    await exportData({ tasks: [], completions: [], appliances: [], categories: [cat] });
    const payload = mockExportEnvelope.mock.calls[0][2] as { categories: unknown[] };
    expect(payload.categories).toEqual([cat]);
  });
});
