import { inventoryDelta, type InventorySnapshot } from './inventory-delta';

const previous: InventorySnapshot = {
  accountKey: 'test-account', complete: true, capturedAt: '2026-01-01T00:00:00Z',
  entries: [
    { id: '1', hash: 10, owner: 'vault', fingerprint: 'a' },
    { id: '2', hash: 20, owner: 'vault', fingerprint: 'b' },
  ],
};
const next: InventorySnapshot = {
  ...previous, capturedAt: '2026-01-01T01:00:00Z',
  entries: [
    { id: '1', hash: 10, owner: 'guardian', fingerprint: 'a' },
    { id: '3', hash: 30, owner: 'vault', fingerprint: 'c' },
  ],
};
describe('inventoryDelta', () => {
  it('distinguishes additions, removals and transfers', () => {
    const delta = inventoryDelta(previous, next);
    expect(delta.added.map((entry) => entry.id)).toEqual(['3']);
    expect(delta.removed.map((entry) => entry.id)).toEqual(['2']);
    expect(delta.changed.map((entry) => entry.id)).toEqual(['1']);
  });
  it('rejects incomplete snapshots', () => {
    expect(() => inventoryDelta(previous, { ...next, complete: false })).toThrow();
  });
  it('rejects another account', () => {
    expect(() => inventoryDelta(previous, { ...next, accountKey: 'other' })).toThrow();
  });
  it('rejects duplicate IDs and stale snapshots', () => {
    expect(() => inventoryDelta(previous, { ...next, entries: [next.entries[0], next.entries[0]] })).toThrow();
    expect(() => inventoryDelta(next, previous)).toThrow();
  });
  it('detects changed fingerprints', () => {
    const delta = inventoryDelta(previous, {
      ...next, entries: previous.entries.map((entry) => ({ ...entry, fingerprint: 'new' })),
    });
    expect(delta.changed).toHaveLength(2);
  });
});
