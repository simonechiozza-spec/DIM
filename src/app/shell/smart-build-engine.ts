import type { DimItem } from 'app/inventory/item-types';
import { ArmorBucketHashes } from 'app/loadout-builder/types';

type ArmorState = {
  items: DimItem[];
  stats: Record<number, number>;
  sets: Record<number, number>;
  labels: string[];
  score: number;
};

// Keep a bounded frontier for mobile. Retain the best candidates per set and exotic state
// so a useful pair of low-scoring pieces can reach a set threshold in a later slot.
export function optimizeArmor(items: readonly DimItem[], priority?: number) {
  let frontier: ArmorState[] = [{ items: [], stats: {}, sets: {}, labels: [], score: 0 }];
  const thresholds = new Map(
    items.flatMap((item) =>
      item.setBonus ? [[item.setBonus.hash, item.setBonus.setPerks] as const] : [],
    ),
  );
  for (const slot of ArmorBucketHashes) {
    const choices = items.filter((item) => item.bucket.hash === slot && item.stats?.length);
    if (!choices.length) return undefined;
    const groups = new Map<string, ArmorState[]>();
    for (const state of frontier) {
      for (const item of choices) {
        const label = item.equippingLabel || (item.isExotic ? 'exotic_armor' : undefined);
        if (label && state.labels.includes(label)) continue;
        const stats = { ...state.stats };
        for (const stat of item.stats!) {
          stats[stat.statHash] = (stats[stat.statHash] ?? 0) + stat.base;
        }
        const sets = { ...state.sets };
        if (item.setBonus) sets[item.setBonus.hash] = (sets[item.setBonus.hash] ?? 0) + 1;
        const labels = label ? [...state.labels, label] : state.labels;
        const bonus = Object.entries(sets).reduce(
          (total, [hash, count]) =>
            total +
            (thresholds.get(Number(hash))?.filter((perk) => perk.requiredSetCount <= count)
              .length ?? 0),
          0,
        );
        const score = Object.entries(stats).reduce((total, [hash, value]) => {
          const weight = Number(hash) === priority ? 2 : 1;
          return (
            total + weight * (Math.min(100, value) + Math.max(0, Math.min(200, value) - 100) * 0.35)
          );
        }, bonus * 14);
        const key = JSON.stringify([sets, labels]);
        const group = groups.get(key) ?? [];
        if (group.length < 2 || score > group[1].score) {
          group.push({ items: [...state.items, item], stats, sets, labels, score });
          group.sort((a, b) => b.score - a.score);
          if (group.length > 2) group.pop();
          groups.set(key, group);
        }
      }
    }
    frontier = [...groups.values()]
      .flat()
      .sort((a, b) => b.score - a.score)
      .slice(0, 96);
  }
  return frontier[0];
}

/** Timing model. The first shot lands at time zero with a full magazine. */
export function simulateDps({
  hit,
  rpm,
  magazine,
  reload,
  duration,
  ammo,
  hitRate,
  multiplier,
}: Record<
  'hit' | 'rpm' | 'magazine' | 'reload' | 'duration' | 'ammo' | 'hitRate' | 'multiplier',
  number
>) {
  if (
    ![hit, rpm, magazine, reload, duration, ammo, hitRate, multiplier].every(Number.isFinite) ||
    hit <= 0 ||
    rpm <= 0 ||
    !Number.isInteger(magazine) ||
    magazine < 1 ||
    reload < 0 ||
    duration <= 0 ||
    !Number.isInteger(ammo) ||
    ammo < 1 ||
    hitRate < 0 ||
    hitRate > 100 ||
    multiplier <= 0
  )
    return undefined;
  const interval = 60 / rpm;
  const cycle = (magazine - 1) * interval + Math.max(interval, reload);
  const completed = Math.min(Math.floor(ammo / magazine), Math.floor(duration / cycle));
  const remainingTime = duration - completed * cycle;
  const extra = Math.min(magazine, Math.max(0, Math.floor(remainingTime / interval + 1e-9) + 1));
  const shots = Math.min(ammo, completed * magazine + extra);
  const total = ((shots * hit * hitRate) / 100) * multiplier;
  return Number.isFinite(total) ? { shots, total, dps: total / duration } : undefined;
}

type Role = 'boss' | 'pve' | 'pvp';

export function perkScore(text: string, role: Role) {
  const match = (pattern: RegExp) => Number(pattern.test(text));
  const kill = match(/uccision|sconfigg|kill|final blow|colp[oi] di grazia/i);
  const damage = match(/dann[oi]|damage/i);
  const reload = match(/ricaric|reload|refill/i);
  const area = match(/esplo|vicin|nearby|ignit|incandesc|destabiliz|volatile/i);
  const handling = match(/gittata|stabilit|maneggevolezza|range|handling|aim assist/i);
  const heal = match(/guarig|recupero|ristoro|cura|heal|restoration|overshield|sovrascud/i);
  if (role === 'boss') return (3 * damage + 2 * reload) * (kill ? 0.15 : 1);
  if (role === 'pvp') return 2 * handling + (kill ? 0.25 : 1) * damage;
  return 3 * area + 2 * heal + 1.5 * reload + damage + kill;
}

export function rankWeaponRoll(item: DimItem, role: Role) {
  const overrides: Record<number, number> = {};
  let score = 0;
  for (const socket of item.sockets?.allSockets ?? []) {
    if (!socket.isPerk) continue;
    const current = (socket.actuallyPlugged ?? socket.plugged)?.plugDef;
    const rate = (text: { name: string; description: string }) =>
      perkScore(`${text.name} ${text.description}`, role);
    let best = current;
    let bestScore = current ? rate(current.displayProperties) : 0;
    for (const plug of socket.plugOptions) {
      const confirmed =
        !item.sockets?.fromDefinitions &&
        (socket.reusablePlugItems?.find((option) => option.plugItemHash === plug.plugDef.hash)
          ?.canInsert ??
          (socket.isReusable && plug.enabled));
      if (!confirmed) continue;
      const candidateScore = rate(plug.plugDef.displayProperties);
      if (candidateScore > bestScore) {
        best = plug.plugDef;
        bestScore = candidateScore;
      }
    }
    score += bestScore;
    if (best && current && best.hash !== current.hash) overrides[socket.socketIndex] = best.hash;
  }
  return { score, overrides };
}

/** Rank available artifact choices for the selected activity. Keep confirmed equipped perks
 * and use recommendations as a plan, since slot options alone do not prove tier prerequisites. */
export function artifactRecommendations(item: DimItem, role: Role) {
  const candidates = new Map<number, { name: string; score: number; active: boolean }>();
  for (const socket of item.sockets?.allSockets ?? []) {
    const current = (socket.actuallyPlugged ?? socket.plugged)?.plugDef.hash;
    for (const plug of [...(socket.plugSet?.plugs ?? []), ...socket.plugOptions]) {
      const { name, description } = plug.plugDef.displayProperties;
      const score =
        perkScore(`${name} ${description}`, role) +
        (/munizioni pesanti|heavy ammo|rigenerazione pesante|heavy ordnance|oro dal piombo|gold from lead/i.test(
          `${name} ${description}`,
        ) && role !== 'pvp'
          ? 5
          : 0);
      if (!score || !name) continue;
      candidates.set(plug.plugDef.hash, {
        name,
        score,
        active: current === plug.plugDef.hash || Boolean(candidates.get(plug.plugDef.hash)?.active),
      });
    }
  }
  return [...candidates.values()].sort((a, b) => b.score - a.score).slice(0, 7);
}
