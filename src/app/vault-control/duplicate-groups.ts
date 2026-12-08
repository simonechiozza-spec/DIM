import type { DimItem } from 'app/inventory/item-types';

/** Group actual instances by definition hash; never authorize dismantling. */
export function duplicateGroups(items: readonly DimItem[]) {
  const groups = new Map<number, DimItem[]>();
  const seen = new Set<string>();
  for (const item of items) {
    if (item.destinyVersion !== 2 || !item.instanced || item.id === '0' ||
        !item.equipment || item.classified || seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    const group = groups.get(item.hash) ?? [];
    group.push(item);
    groups.set(item.hash, group);
  }
  return [...groups.entries()]
    .filter(([, copies]) => copies.length > 1)
    .map(([hash, copies]) => ({
      hash,
      name: copies[0].name,
      copies: copies.map((item) => ({
        id: item.id,
        owner: item.owner,
        power: item.power,
        tier: item.tier,
        protected: Boolean(item.locked || item.equipped || item.isExotic ||
          item.crafted || item.adept || item.holofoil || item.deepsightInfo ||
          item.masterwork || item.metricObjective || item.missingSockets ||
          !item.sockets || item.sockets.fromDefinitions),
        reviewRequired: true as const,
        stats: item.stats?.map((stat) => ({ hash: stat.statHash, base: stat.base, value: stat.value })),
        sockets: item.sockets?.allSockets.map((socket) => ({
          index: socket.socketIndex,
          installed: (socket.actuallyPlugged ?? socket.plugged)?.plugDef.hash ?? null,
          // Displayable choices are not proof of insertability.
          displayedOptions: socket.plugOptions.map((plug) => plug.plugDef.hash),
          runtimeOptions: socket.reusablePlugItems,
        })),
      })),
    }));
}
