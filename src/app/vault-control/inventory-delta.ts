export interface InventoryEntry {
  id: string;
  hash: number;
  owner: string;
  fingerprint: string;
}
export interface InventorySnapshot {
  accountKey: string;
  complete: boolean;
  capturedAt: string;
  entries: readonly InventoryEntry[];
}
function index(snapshot: InventorySnapshot) {
  const result = new Map<string, InventoryEntry>();
  for (const entry of snapshot.entries) {
    if (!entry.id || entry.id === '0' || result.has(entry.id)) {
      throw new Error('Invalid or duplicate instance ID');
    }
    result.set(entry.id, entry);
  }
  return result;
}
export function inventoryDelta(previous: InventorySnapshot, next: InventorySnapshot) {
  if (!previous.complete || !next.complete || !previous.accountKey ||
      previous.accountKey !== next.accountKey ||
      !(Date.parse(next.capturedAt) > Date.parse(previous.capturedAt))) {
    throw new Error('Incomplete, mismatched or out-of-order snapshots');
  }
  const before = index(previous);
  const after = index(next);
  const added = next.entries.filter((entry) => !before.has(entry.id));
  const removed = previous.entries.filter((entry) => !after.has(entry.id));
  const changed = next.entries.filter((entry) => {
    const old = before.get(entry.id);
    return old && (old.hash !== entry.hash || old.owner !== entry.owner ||
      old.fingerprint !== entry.fingerprint);
  });
  return { added, removed, changed };
}
export const syncIntervalsMinutes = [30, 60, 120, 240] as const;
export const defaultSyncIntervalMinutes = 60;
// Caller must verify completeness and compute a canonical fingerprint from live
// instance stats, sockets, perks, mods and other relevant components.
// This module does not schedule jobs, persist snapshots or fetch Bungie data.
