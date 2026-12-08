export type Activity = 'pve' | 'pvp' | 'boss' | 'support';
export interface Evidence {
  sourceUrl: string;
  // Independent origin, not the name of a mirror.
  origin: string;
  gameVersion: string;
  checkedAt: string;
  activity: Activity;
  verdict: 'useful' | 'inferior' | 'unknown';
  kind: 'measured' | 'official' | 'community' | 'theory';
  reason: string;
}
export interface CleanupInput {
  protected: boolean;
  inSavedBuild: boolean;
  inventoryComplete: boolean;
  buildReferencesChecked: boolean;
  replacementId?: string;
  replacementVerified: boolean;
  gameVersion: string;
  evidence: readonly Evidence[];
}
export function cleanupDecision(input: CleanupInput, now = Date.now()) {
  if (input.protected || input.inSavedBuild) {
    return { status: 'keep', reason: 'Oggetto protetto o utilizzato in una build.' } as const;
  }
  const current = input.evidence.filter((e) => {
    const age = now - Date.parse(e.checkedAt);
    return Boolean(input.gameVersion && e.gameVersion === input.gameVersion &&
      e.sourceUrl.startsWith('https://') && e.origin.trim() && e.reason.trim() &&
      age >= 0 && age <= 7 * 86400000);
  });
  if (current.some((e) => e.verdict === 'useful')) {
    return { status: 'keep', reason: 'Utilità documentata per almeno una attività.' } as const;
  }
  const activities: Activity[] = ['pve', 'pvp', 'boss', 'support'];
  const covered = activities.every((activity) =>
    new Set(current.filter((e) => e.activity === activity &&
      e.verdict === 'inferior' && e.kind !== 'theory').map((e) => e.origin)).size >= 2);
  if (input.inventoryComplete && input.buildReferencesChecked &&
      input.replacementId && input.replacementVerified && covered) {
    return { status: 'dismantle-candidate', reason: 'Alternativa verificata; conferma manuale necessaria.' } as const;
  }
  return { status: 'review', reason: 'Evidenze o confronto insufficienti.' } as const;
}

// Reference registry only: these URLs do not imply that data has been imported.
export const researchSources = [
  { name: 'DIM wishlist documentation', url: 'https://github.com/DestinyItemManager/DIM/wiki/Creating-Wish-Lists' },
  { name: 'Voltron', url: 'https://github.com/48klocs/dim-wish-list-sources' },
  { name: 'Destiny Science / Aegis / Data Compendium', url: 'https://www.destiny2.science/' },
  { name: 'Bungie', url: 'https://www.bungie.net/' },
] as const;
