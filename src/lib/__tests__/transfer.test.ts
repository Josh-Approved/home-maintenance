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
    expect(sanitizePayload(null)).toEqual({ tasks: [], completions: [], appliances: [] });
    expect(sanitizePayload({ tasks: 'nope', completions: 7, appliances: [{}] })).toEqual({
      tasks: [],
      completions: [],
      appliances: [],
    });
  });
});
