import { allItemsSelector, storesSelector, profileMintedSelector } from 'app/inventory/selectors';
import { createSelector } from 'reselect';
import { duplicateGroups } from './duplicate-groups';

export const vaultControlSelector = createSelector(
  allItemsSelector,
  storesSelector,
  profileMintedSelector,
  (items, stores, minted) => {
    const equipment = items.filter((item) =>
      item.destinyVersion === 2 && item.instanced &&
      (item.bucket.inArmor || item.bucket.inWeapons));
    return {
      refreshedAt: minted.toISOString(),
      // A loaded store is not proof of complete profile coverage.
      hasStoreErrors: stores.some((store) => store.hadErrors),
      guardians: stores.filter((store) => !store.isVault).map((store) => ({
        name: store.className,
        power: store.powerLevel,
        equipped: store.items.filter((item) => item.equipped).map((item) => ({
          hash: item.hash, name: item.name, power: item.power,
        })),
      })),
      weapons: equipment.filter((item) => item.bucket.inWeapons).length,
      armor: equipment.filter((item) => item.bucket.inArmor).length,
      duplicates: duplicateGroups(equipment),
    };
  },
);
