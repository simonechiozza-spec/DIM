import { DimItem } from 'app/inventory/item-types';
import {
  allItemsSelector,
  getNotesSelector,
  getTagSelector,
  profileErrorSelector,
  profileResponseSelector,
  storesSelector,
} from 'app/inventory/selectors';
import { loadoutsSelector } from 'app/loadout/loadouts-selector';
import { d2ManifestSelector } from 'app/manifest/selectors';
import { refresh } from 'app/shell/refresh-events';
import { download } from 'app/utils/download';
import { getArmorArchetype, isEnhancedPerk } from 'app/utils/socket-utils';
import { DestinyAmmunitionType } from 'bungie-api-ts/destiny2';
import { BucketHashes } from 'data/d2/generated-enums';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router';
import CommandCenterBuilds from './CommandCenterBuilds';
import CommandCenterChatGPT from './CommandCenterChatGPT';
import CommandCenterDps from './CommandCenterDps';
import { CraftingReview, InfusionReview } from './CommandCenterEquipment';
import CommandCenterHome, { CommandView, GuardianCards, commandViews } from './CommandCenterHome';
import CommandCenterItemArt, { itemArtUrl } from './CommandCenterItemArt';
import { CommandCenterBackup, CommandCenterJournal, HistoryChange } from './CommandCenterTools';
import { compactVaultArchive } from './compact-vault-archive';
import * as styles from './GuardianCommandCenter.m.scss';
import { rankWeaponRoll } from './smart-build-engine';

function serializeItem(item: DimItem) {
  return {
    id: item.instanced ? item.id : null,
    hash: item.hash,
    name: item.name,
    type: item.typeName,
    icon: itemArtUrl(item.icon),
    itemSlot: item.bucket.name,
    ammoType: item.ammoType,
    armorEnergy: item.energy,
    armorArchetype: item.bucket.inArmor
      ? getArmorArchetype(item)?.displayProperties.name
      : undefined,
    tier: item.tier,
    set: item.setBonus?.displayProperties,
    subclass: item.bucket.hash === BucketHashes.Subclass,
    artifact: item.bucket.hash === BucketHashes.Artifacts,
    rarity: item.rarity,
    owner: item.owner,
    bucket: item.location.hash,
    amount: item.amount,
    power: item.power,
    equipped: item.equipped,
    locked: item.locked,
    elementalHash: item.element?.hash,
    element: item.element?.displayProperties.name,
    classType: item.classType,
    stats: item.stats,
    crafted: item.crafted,
    catalyst: item.catalystInfo,
    socketsFromDefinitions: item.sockets?.fromDefinitions,
    sockets: item.sockets?.allSockets.map((socket) => {
      const installed = socket.actuallyPlugged ?? socket.plugged;
      const available = new Map(socket.plugOptions.map((plug) => [plug.plugDef.hash, plug]));
      const choices = new Map(
        [
          ...(socket.plugSet?.plugs ?? []),
          ...socket.plugOptions,
          ...(installed ? [installed] : []),
        ].map((plug) => [plug.plugDef.hash, plug]),
      );
      return {
        index: socket.socketIndex,
        mod: socket.isMod,
        perk: socket.isPerk,
        category: item.sockets?.categories.find((category) =>
          category.socketIndexes.includes(socket.socketIndex),
        )?.category.displayProperties.name,
        plugs: [...choices.values()].map((plug) => ({
          hash: plug.plugDef.hash,
          name: plug.plugDef.displayProperties.name,
          description: plug.plugDef.displayProperties.description,
          installed: installed?.plugDef.hash === plug.plugDef.hash,
          selectable:
            !item.sockets?.fromDefinitions &&
            (socket.reusablePlugItems?.find((entry) => entry.plugItemHash === plug.plugDef.hash)
              ?.canInsert ??
              (socket.isReusable && available.get(plug.plugDef.hash)?.enabled === true)),
          enhanced: isEnhancedPerk(plug.plugDef),
          canRoll: socket.plugSet?.plugHashesThatCanRoll.includes(plug.plugDef.hash),
          objectives: plug.plugObjectives,
        })),
      };
    }),
  };
}

type WeaponUse = 'boss' | 'pve' | 'pvp' | 'nemici';

function weaponAssessment(item: DimItem, use: WeaponUse) {
  const perks =
    item.sockets?.allSockets
      .filter((socket) => socket.isPerk)
      .flatMap((socket) => {
        const plug = (socket.actuallyPlugged ?? socket.plugged)?.plugDef;
        return plug ? [plug.displayProperties] : [];
      }) ?? [];
  const text = (perk: (typeof perks)[number]) =>
    (perk.name + ' ' + perk.description).toLocaleLowerCase();
  const damage = perks.filter((perk) => /dann[oi]|damage/.test(text(perk)));
  const reload = perks.filter((perk) => /ricaric|reload|refill/.test(text(perk)));
  const kills = perks.filter((perk) =>
    /uccision|sconfigg|kill|final blow|colp[oi] di grazia/.test(text(perk)),
  );
  const area = perks.filter((perk) => /esplo|area|nearby|vicin|chain reaction/.test(text(perk)));
  const directDamage = damage.filter((perk) => !kills.includes(perk));
  const activation = perks.filter((perk) =>
    /precision|precis|swap|stow|riponi|cambi|tutte le armi|all weapons/i.test(text(perk)),
  );
  const sustainedReload = reload.filter((perk) => !kills.includes(perk));
  const handling = perks.filter((perk) =>
    /mira|stabilit|gittata|maneggevolezza|accuracy|aim assist|stability|range|handling/.test(
      text(perk),
    ),
  );
  const signals = {
    boss: [...directDamage, ...sustainedReload],
    pve: [...area, ...kills, ...reload],
    pvp: [...handling, ...directDamage],
    nemici: [...area, ...kills],
  }[use];
  const ammo =
    item.ammoType === DestinyAmmunitionType.Heavy
      ? 'Pesante'
      : item.ammoType === DestinyAmmunitionType.Special
        ? 'Speciale'
        : 'Primaria';
  return {
    ammo,
    signals: [...new Set(signals)].map((perk) => perk.name),
    conditional: kills.map((perk) => perk.name),
    activation: activation.map((perk) => perk.name),
    pairing:
      directDamage.length && sustainedReload.length
        ? 'Il roll combina indizi di danno e ricarica. Controlla se puoi attivare entrambi nella stessa rotazione.'
        : undefined,
    advice: {
      boss: 'Controlla se i perk di danno e ricarica si attivano durante la fase del boss.',
      pve: 'Controlla le condizioni dei perk di danno ad area, eliminazioni e ricarica.',
      pvp: 'Confronta gittata, stabilità e maneggevolezza, poi verifica le condizioni dei perk contro altri guardiani.',
      nemici: 'Cerca perk che concatenano le eliminazioni o colpiscono più nemici vicini.',
    }[use],
  };
}

type DuplicateAdvice = { label: string; reason: string };

function exactRoll(item: DimItem) {
  if (
    !item.instanced ||
    item.classified ||
    !item.sockets ||
    item.sockets.fromDefinitions ||
    item.missingSockets ||
    !item.stats?.length
  ) {
    return undefined;
  }
  return JSON.stringify([
    item.hash,
    item.element?.hash,
    item.tier,
    item.stats.map((stat) => [stat.statHash, stat.base, stat.value]),
    item.sockets.allSockets.map((socket) => [
      socket.socketIndex,
      (socket.actuallyPlugged ?? socket.plugged)?.plugDef.hash,
      socket.plugOptions
        .filter((plug) => plug.enabled)
        .map((plug) => plug.plugDef.hash)
        .sort((a, b) => a - b),
      socket.reusablePlugItems
        ?.filter((plug) => plug.canInsert)
        .map((plug) => plug.plugItemHash)
        .sort((a, b) => a - b),
    ]),
  ]);
}

function duplicateAdvice(weapons: readonly DimItem[], protectionFor: (item: DimItem) => string[]) {
  const advice = new Map<string, DuplicateAdvice>();
  const byRoll = new Map<string, DimItem[]>();
  for (const weapon of weapons) {
    const protections = protectionFor(weapon);
    if (protections.length) {
      advice.set(weapon.id, { label: 'Da tenere', reason: protections.join(', ') });
    }
    const roll = exactRoll(weapon);
    if (roll) {
      const group = byRoll.get(roll) ?? [];
      group.push(weapon);
      byRoll.set(roll, group);
    }
  }

  for (const group of byRoll.values()) {
    if (group.length < 2) {
      continue;
    }
    group.sort((a, b) => Number(advice.has(b.id)) - Number(advice.has(a.id)) || b.power - a.power);
    const [keeper, ...others] = group;
    if (!advice.has(keeper.id)) {
      advice.set(keeper.id, {
        label: 'Da tenere',
        reason: 'Una copia di questo roll va conservata.',
      });
    }
    for (const item of others) {
      if (!advice.has(item.id) && item.power <= keeper.power) {
        advice.set(item.id, {
          label: 'Candidata allo smontaggio',
          reason:
            'Hai già una copia con gli stessi perk, opzioni e statistiche, di potere pari o superiore.',
        });
      }
    }
  }
  return advice;
}

type Snapshot = Record<string, { name: string; signature: string }>;
type Change = HistoryChange;
type History = { snapshot: Snapshot; changes: Change[] };

const reviewViews = [
  ['duplicates', 'Doppioni'],
  ['ps5', 'Lista PS5'],
  ['infusion', 'Infusione'],
  ['crafting', 'Forgiatura'],
  ['history', 'Storico'],
] as const;
type ReviewView = (typeof reviewViews)[number][0];

export default function GuardianCommandCenter({
  membershipId,
  children,
}: {
  membershipId: string;
  children: ReactNode;
}) {
  const items = useSelector(allItemsSelector);
  const profile = useSelector(profileResponseSelector);
  const profileError = useSelector(profileErrorSelector);
  const builds = useSelector(loadoutsSelector);
  const stores = useSelector(storesSelector);
  const manifest = useSelector(d2ManifestSelector);
  const getTag = useSelector(getTagSelector);
  const getNotes = useSelector(getNotesSelector);
  const [query, setQuery] = useState('');
  const [heavyOnly, setHeavyOnly] = useState(false);
  const searchKey = 'dvc-v19-search:' + membershipId;
  const [savedSearch, setSavedSearch] = useState(() => {
    try {
      return localStorage.getItem(searchKey) ?? '';
    } catch {
      return '';
    }
  });
  const [searchSaveError, setSearchSaveError] = useState(false);
  const [exportScope, setExportScope] = useState('all');
  const [armorClass, setArmorClass] = useState('');
  const [armorSlot, setArmorSlot] = useState('');
  const [view, setView] = useState<CommandView>('home');
  const [reviewView, setReviewView] = useState<ReviewView>('duplicates');
  const ps5Key = 'dvc-v19-ps5:' + membershipId;
  const [ps5, setPs5] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(ps5Key) ?? '[]');
      return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [ps5Error, setPs5Error] = useState(false);
  const [use, setUse] = useState<WeaponUse>('boss');
  const [history, setHistory] = useState<Change[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [limit, setLimit] = useState(20);
  const [exportError, setExportError] = useState(false);
  const [exported, setExported] = useState(false);
  const activeItems = useMemo(() => items.filter((item) => item.destinyVersion === 2), [items]);
  const weapons = useMemo(
    () =>
      activeItems.filter((item) => item.ammoType !== DestinyAmmunitionType.None && item.equipment),
    [activeItems],
  );
  const armor = useMemo(
    () => activeItems.filter((item) => item.bucket.inArmor && item.equipment),
    [activeItems],
  );
  const comparable = useMemo(() => [...weapons, ...armor], [weapons, armor]);
  const counts = useMemo(() => {
    const result = new Map<number, number>();
    for (const item of comparable) {
      if (item.instanced) {
        result.set(item.hash, (result.get(item.hash) ?? 0) + 1);
      }
    }
    return result;
  }, [comparable]);
  const storedNames = new Map(stores.map((store) => [store.id, store.name]));
  const advice = useMemo(() => {
    const buildItems = new Set(builds.flatMap((build) => build.items.map((item) => item.id)));
    for (const character of Object.values(profile?.characterLoadouts?.data ?? {})) {
      for (const loadout of character.loadouts) {
        for (const item of loadout.items) {
          buildItems.add(item.itemInstanceId);
        }
      }
    }
    return duplicateAdvice(comparable, (item) => {
      const reasons = [];
      if (item.isExotic) reasons.push('Esotica');
      if (item.equipped) reasons.push('Equipaggiata');
      if (item.locked) reasons.push('Bloccata');
      if (item.crafted || item.deepsightInfo)
        reasons.push('Fabbricata, potenziata o con Risonanza');
      if (item.masterwork || item.masterworkInfo?.tier === 10) reasons.push('Prodigio');
      if (item.metricHash || item.metricObjective) reasons.push('Contatore presente');
      if (buildItems.has(item.id)) reasons.push('Usata in una build');
      if (item.canPullFromPostmaster) reasons.push('Dagli Amministratori');
      if (getNotes(item) || (getTag(item) && getTag(item) !== 'junk'))
        reasons.push('Con nota o etichetta DIM');
      return reasons;
    });
  }, [builds, comparable, getNotes, getTag, profile]);
  const duplicatesOnly = view === 'analysis';
  const assessedItems = view === 'armor' ? armor : duplicatesOnly ? comparable : weapons;
  const queryText = query.trim().toLocaleLowerCase();
  const matches = assessedItems.filter(
    (item) =>
      (view !== 'weapons' || !heavyOnly || item.ammoType === DestinyAmmunitionType.Heavy) &&
      (!duplicatesOnly || (item.instanced && (counts.get(item.hash) ?? 0) > 1)) &&
      (view !== 'armor' ||
        ((!armorClass || armorClass === String(item.classType)) &&
          (!armorSlot || armorSlot === String(item.bucket.hash)))) &&
      `${item.name} ${item.setBonus?.displayProperties.name ?? ''}`
        .toLocaleLowerCase()
        .includes(queryText),
  );
  if (duplicatesOnly) {
    matches.sort((a, b) => a.name.localeCompare(b.name) || a.hash - b.hash || b.power - a.power);
  }
  const visibleMatches = duplicatesOnly
    ? [...new Map(matches.map((item) => [item.hash, item])).values()]
    : matches;
  const armorBuckets = new Map(armor.map((item) => [item.bucket.hash, item.bucket.name]));

  const candidateIds = useMemo(
    () =>
      new Set(
        [...advice]
          .filter(([, result]) => result.label === 'Candidata allo smontaggio')
          .map(([id]) => id),
      ),
    [advice],
  );
  const updated = profile?.responseMintedTimestamp
    ? new Date(profile.responseMintedTimestamp).toLocaleTimeString('it-IT', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : undefined;

  function navigate(next: CommandView, search?: string) {
    if (search !== undefined) setQuery(search);
    else if (!['weapons', 'armor', 'analysis'].includes(next)) setQuery('');
    setView(next);
    setLimit(20);
    window.scrollTo(0, 0);
  }

  function restorePs5(next: string[]) {
    localStorage.setItem(ps5Key, JSON.stringify(next));
    setPs5(next);
  }
  function restoreExtras(ids: string[], incoming: Change[], search?: string) {
    const key = 'dvc-v19-inventory-history:' + membershipId;
    const previous = JSON.parse(localStorage.getItem(key) ?? 'null') as History | null;
    const merged = [
      ...new Map([...incoming, ...history].map((entry) => [JSON.stringify(entry), entry])).values(),
    ]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30);
    if (previous || merged.length) {
      localStorage.setItem(
        key,
        JSON.stringify({ snapshot: previous?.snapshot ?? {}, changes: merged }),
      );
      setHistory(merged);
    }
    if (!savedSearch && search) {
      localStorage.setItem(searchKey, search);
      setSavedSearch(search);
    }
    restorePs5(ids);
  }

  function togglePs5(id: string) {
    const next = ps5.includes(id) ? ps5.filter((value) => value !== id) : [...ps5, id];
    try {
      restorePs5(next);
      setPs5Error(false);
    } catch {
      setPs5Error(true);
    }
  }

  useEffect(() => {
    if (!profile || !activeItems.length) {
      return;
    }
    const key = 'dvc-v19-inventory-history:' + membershipId;
    try {
      const previous = JSON.parse(localStorage.getItem(key) ?? 'null') as History | null;
      const snapshot: Snapshot = {};
      for (const item of activeItems) {
        const id = item.instanced ? item.id : [item.owner, item.location.hash, item.hash].join(':');
        const quantity = snapshot[id] ? Number(snapshot[id].signature) + item.amount : item.amount;
        snapshot[id] = {
          name: item.name,
          signature: item.instanced
            ? JSON.stringify([
                item.owner,
                item.location.hash,
                item.power,
                item.equipped,
                item.locked,
                item.amount,
                item.sockets?.allSockets.map(
                  (socket) => (socket.actuallyPlugged ?? socket.plugged)?.plugDef.hash,
                ),
              ])
            : String(quantity),
        };
      }
      const changes = previous?.changes ?? [];
      if (previous && Object.keys(previous.snapshot).length) {
        const added = Object.keys(snapshot).filter((id) => !previous.snapshot[id]);
        const removed = Object.keys(previous.snapshot).filter((id) => !snapshot[id]);
        const changed = Object.keys(snapshot).filter(
          (id) =>
            previous.snapshot[id] && previous.snapshot[id].signature !== snapshot[id].signature,
        );
        if (added.length || removed.length || changed.length) {
          changes.unshift({
            date: new Date().toISOString(),
            added: added.map((id) => snapshot[id].name),
            removed: removed.map((id) => previous.snapshot[id].name),
            changed: changed.map((id) => {
              const before = previous.snapshot[id];
              const after = snapshot[id];
              const prior = JSON.parse(before.signature);
              const next = JSON.parse(after.signature);
              if (!Array.isArray(prior) || !Array.isArray(next)) {
                return `${after.name} · quantità ${prior} → ${next}`;
              }
              const details: string[] = [];
              if (prior[0] !== next[0]) {
                const label = (owner: string) =>
                  stores.find((store) => store.id === owner)?.name ?? owner;
                details.push(`${label(prior[0])} → ${label(next[0])}`);
              }
              if (prior[2] !== next[2]) details.push(`potere ${prior[2]} → ${next[2]}`);
              if (prior[3] !== next[3])
                details.push(next[3] ? 'equipaggiato' : 'rimosso dallo slot');
              if (JSON.stringify(prior[6]) !== JSON.stringify(next[6]))
                details.push('perk o mod cambiati');
              return details.length ? `${after.name} · ${details.join(' · ')}` : after.name;
            }),
          });
        }
      }
      const recent = changes.slice(0, 30);
      localStorage.setItem(key, JSON.stringify({ snapshot, changes: recent }));
      setHistory(recent);
      setHistoryError(false);
    } catch {
      setHistoryError(true);
    }
  }, [activeItems, membershipId, profile, stores]);

  function createFullArchive(compact = false) {
    const description = (hash: number) => {
      const definition = manifest?.InventoryItem.get(hash);
      return (
        definition && {
          name: definition.displayProperties.name,
          description: definition.displayProperties.description,
          icon: itemArtUrl(definition.displayProperties.icon),
          plugCategory: definition.plug?.plugCategoryIdentifier,
          energyCost: definition.plug?.energyCost,
        }
      );
    };
    const characters = stores
      .filter((store) => !store.isVault)
      .map((store) => {
        const artifact = profile?.characterProgressions?.data?.[store.id]?.seasonalArtifact;
        const characterPlugs = profile?.characterPlugSets?.data?.[store.id]?.plugs;
        const accountPlugs = profile?.profilePlugSets?.data?.plugs;
        const mods = [
          ...new Set(
            [accountPlugs, characterPlugs].flatMap((set) =>
              Object.values(set ?? {}).flatMap((plugs) =>
                plugs.filter((plug) => plug.canInsert).map((plug) => plug.plugItemHash),
              ),
            ),
          ),
        ].flatMap((hash) => {
          const info = description(hash);
          return info?.plugCategory?.startsWith('enhancements.') ? [{ hash, ...info }] : [];
        });
        return {
          id: store.id,
          name: store.name,
          classType: store.classType,
          power: store.powerLevel,
          stats: store.stats,
          equippedIds: store.items
            .filter((item) => item.equipped && item.instanced)
            .map((item) => item.id),
          subclasses: !compact
            ? store.items
                .filter((item) => item.bucket.hash === BucketHashes.Subclass)
                .map(serializeItem)
            : undefined,
          availableArmorMods: mods,
          seasonalArtifact: artifact && {
            ...artifact,
            info: description(artifact.artifactHash),
            tiers: artifact.tiers.map((tier) => ({
              ...tier,
              items: tier.items.map((item) => ({ ...item, info: description(item.itemHash) })),
            })),
          },
        };
      });
    if (compact) {
      function* compactItems() {
        for (const item of activeItems) {
          yield {
            ...serializeItem(item),
            equipmentBucket: item.bucket.hash,
            assessments: item.bucket.inWeapons
              ? {
                  boss: rankWeaponRoll(item, 'boss'),
                  pve: rankWeaponRoll(item, 'pve'),
                  pvp: rankWeaponRoll(item, 'pvp'),
                  duplicate: advice.get(item.id),
                }
              : undefined,
            setThresholds: item.setBonus?.setPerks.map(({ requiredSetCount, sandboxPerkHash }) => ({
              requiredSetCount,
              sandboxPerkHash,
              info: manifest?.SandboxPerk.get(sandboxPerkHash)?.displayProperties,
            })),
          };
        }
      }
      return compactVaultArchive(compactItems(), characters, {
        exportedAt: new Date().toISOString(),
        builds,
      });
    }
    return {
      schema: 19,
      characters,
      armor: armor.map(serializeItem),
      exportedAt: new Date().toISOString(),
      profile,
      items: activeItems.map(serializeItem),
      weapons: weapons
        .map((item) => ({
          ...serializeItem(item),
          boss: weaponAssessment(item, 'boss'),
          pve: weaponAssessment(item, 'pve'),
          pvp: weaponAssessment(item, 'pvp'),
          nemici: weaponAssessment(item, 'nemici'),
          recommendation: advice.get(item.id),
        }))
        .filter((item) => item.id !== null),
      builds,
      history,
      ps5Review: comparable
        .filter((item) => ps5.includes(item.id))
        .map((item) => ({
          id: item.id,
          name: item.name,
          owner: item.owner,
          power: item.power,
          stillRecommendedForReview: candidateIds.has(item.id),
        })),
    };
  }

  function downloadCompact() {
    try {
      download(
        JSON.stringify(createFullArchive(true)),
        'Vault-V19.1-ChatGPT.json',
        'application/json',
      );
      setExportError(false);
      setExported(true);
    } catch {
      setExportError(true);
    }
  }

  function downloadArchive(scope = exportScope) {
    try {
      if (scope !== 'all') {
        const selected =
          scope === 'heavy'
            ? weapons.filter((item) => item.ammoType === DestinyAmmunitionType.Heavy)
            : activeItems.filter((item) => item.owner === scope && item.equipped);
        download(
          JSON.stringify({
            schema: 19,
            exportedAt: new Date().toISOString(),
            scope,
            items: selected.map(serializeItem),
            weapons: selected
              .filter((item) => item.bucket.inWeapons)
              .map((item) => ({ ...serializeItem(item), boss: weaponAssessment(item, 'boss') })),
          }),
          'Vault-V19-selezione.json',
          'application/json',
        );
        setExported(true);
        setExportError(false);
        return;
      }
      const archive = createFullArchive();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(archive)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Destiny_Vault_Control_V19.json';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setExportError(false);
      setExported(true);
    } catch {
      setExportError(true);
      setExported(false);
    }
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.masthead}>
        <img src="/guardian-art.webp" alt="" />
        <div className={styles.brand}>
          <span>Destiny Vault Control</span>
          <strong>V19.1 TURBO</strong>
          <span>Guardian Command Center</span>
        </div>
        <div className={styles.manifest}>
          <strong>{manifest ? 'Manifest caricato' : 'Manifest in caricamento'}</strong>
          <span>
            {updated ? `Inventario aggiornato alle ${updated}` : 'Sincronizzazione in attesa'}
          </span>
        </div>
      </div>
      <nav
        className={styles.menu}
        data-sticky={view !== 'inventory'}
        aria-label="Menu Destiny Vault Control"
      >
        {commandViews.map(([key, label]) => (
          <button type="button" key={key} aria-pressed={view === key} onClick={() => navigate(key)}>
            {label}
          </button>
        ))}
      </nav>
      {profileError && profile && (
        <div className={styles.card} role="status">
          Bungie non ha completato l’ultimo aggiornamento. Stai consultando i dati delle{' '}
          {updated ?? 'ultima sincronizzazione'}.{' '}
          <button type="button" onClick={refresh}>
            Riprova aggiornamento
          </button>
        </div>
      )}
      {view === 'home' && (
        <CommandCenterHome
          stores={stores}
          items={activeItems}
          weapons={weapons}
          armor={armor}
          duplicates={[...counts.values()].filter((count) => count > 1).length}
          candidates={candidateIds.size}
          updated={updated}
          navigate={navigate}
        />
      )}
      {view === 'guardians' && (
        <section className={styles.card}>
          <h2>I miei guardiani</h2>
          <GuardianCards stores={stores} open={() => navigate('inventory')} />
          {stores
            .filter((store) => !store.isVault)
            .map((store) => (
              <details className={styles.history} key={store.id}>
                <summary>{store.name} · equipaggiamento</summary>
                <div className={styles.actions}>
                  {store.items
                    .filter(
                      (item) => item.equipped && (item.bucket.inWeapons || item.bucket.inArmor),
                    )
                    .map((item) => (
                      <button
                        key={item.index}
                        type="button"
                        onClick={() =>
                          navigate(item.bucket.inWeapons ? 'weapons' : 'armor', item.name)
                        }
                      >
                        <CommandCenterItemArt item={item} /> {item.name}
                      </button>
                    ))}
                </div>
              </details>
            ))}
        </section>
      )}
      {view === 'analysis' && (
        <nav className={styles.submenu} aria-label="Strumenti di analisi">
          {reviewViews.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={reviewView === key}
              onClick={() => {
                setReviewView(key);
                setQuery('');
                setLimit(20);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      {(view === 'weapons' ||
        view === 'armor' ||
        (view === 'analysis' && reviewView === 'duplicates')) && (
        <section className={styles.command}>
          <h2>
            {view === 'weapons'
              ? 'Analisi perk e roll'
              : view === 'armor'
                ? 'Armature'
                : 'Confronto doppioni'}
          </h2>
          <div className={styles.actions}>
            <label>
              {view === 'armor' ? 'Cerca armatura' : 'Cerca oggetto'}
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLimit(20);
                }}
              />
            </label>
            {view === 'armor' ? (
              <>
                <label>
                  Classe
                  <select
                    value={armorClass}
                    onChange={(event) => {
                      setArmorClass(event.target.value);
                      setLimit(20);
                    }}
                  >
                    <option value="">Tutte le classi</option>
                    {[
                      ...new Map(
                        stores
                          .filter((store) => !store.isVault)
                          .map((store) => [store.classType, store.name]),
                      ),
                    ].map(([type, name]) => (
                      <option key={type} value={type}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Slot
                  <select
                    value={armorSlot}
                    onChange={(event) => {
                      setArmorSlot(event.target.value);
                      setLimit(20);
                    }}
                  >
                    <option value="">Tutti gli slot</option>
                    {[...armorBuckets].map(([hash, name]) => (
                      <option key={hash} value={hash}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <label>
                Valutazione
                <select value={use} onChange={(event) => setUse(event.target.value as WeaponUse)}>
                  <option value="boss">Danni ai boss</option>
                  <option value="pve">PvE generale</option>
                  <option value="pvp">PvP</option>
                  <option value="nemici">Gruppi di nemici</option>
                </select>
              </label>
            )}
          </div>
          {view === 'weapons' && (
            <div className={styles.actions}>
              <button
                type="button"
                onClick={() => setHeavyOnly(!heavyOnly)}
                aria-pressed={heavyOnly}
              >
                Solo pesanti
              </button>
              <button
                type="button"
                disabled={!query.trim()}
                onClick={() => {
                  try {
                    localStorage.setItem(searchKey, query.trim().slice(0, 200));
                    setSavedSearch(query.trim().slice(0, 200));
                    setSearchSaveError(false);
                  } catch {
                    setSearchSaveError(true);
                  }
                }}
              >
                Salva ricerca
              </button>
              {savedSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery(savedSearch);
                    setLimit(20);
                  }}
                >
                  {savedSearch}
                </button>
              )}
              {searchSaveError && <p role="alert">Ricerca non salvata sul dispositivo.</p>}
            </div>
          )}
          {ps5Error && <p role="alert">La Lista PS5 non è stata salvata su questo dispositivo.</p>}
          {view === 'weapons' && (
            <p>
              Analisi indicativa basata sui perk installati. Il DPS effettivo dipende da bersaglio,
              build e rotazione.
            </p>
          )}
          <div className={styles.results}>
            {visibleMatches.slice(0, limit).map((item) => {
              const assessment = item.bucket.inWeapons ? weaponAssessment(item, use) : undefined;
              const recommendation = advice.get(item.id);
              const details = serializeItem(item);
              const copies = counts.get(item.hash) ?? 0;
              const ownedCopies = duplicatesOnly
                ? comparable.filter((copy) => copy.hash === item.hash && copy.instanced)
                : [];
              const roleHints = new Map<string, string[]>();
              if (ownedCopies.length > 1 && item.bucket.inWeapons) {
                for (const [mode, label] of [
                  ['boss', 'Boss'],
                  ['pve', 'PvE'],
                  ['pvp', 'PvP'],
                  ['nemici', 'Gruppi'],
                ] as const) {
                  const compare = ownedCopies
                    .filter(
                      (copy) =>
                        !copy.missingSockets && copy.sockets && !copy.sockets.fromDefinitions,
                    )
                    .map((copy) => ({
                      id: copy.id,
                      score: weaponAssessment(copy, mode).signals.length,
                    }))
                    .sort((a, b) => b.score - a.score);
                  if (compare.length > 1 && compare[0].score > compare[1].score) {
                    const best = compare[0].id;
                    roleHints.set(best, [...(roleHints.get(best) ?? []), label]);
                  }
                }
              }
              return (
                <details key={item.index}>
                  <summary>
                    <CommandCenterItemArt item={item} />
                    {item.name} · {item.typeName} · {item.power} ·{' '}
                    {storedNames.get(item.owner) ??
                      (item.owner === 'vault' ? 'Deposito' : 'Guardiano')}
                    {copies > 1 && ` · ${copies} copie · ID …${item.id.slice(-6)}`}
                    {recommendation && ` · ${recommendation.label}`}
                  </summary>
                  {assessment && (
                    <p>
                      {assessment.ammo}. {assessment.advice} {assessment.pairing}
                      {assessment.activation.length > 0 &&
                        ` Perk con condizioni di rotazione o precisione: ${assessment.activation.join(', ')}.`}
                    </p>
                  )}
                  {item.setBonus && <p>Set: {item.setBonus.displayProperties.name}</p>}
                  {item.bucket.inArmor && item.stats && (
                    <dl className={styles.metrics}>
                      {item.stats.map((stat) => (
                        <div key={stat.statHash}>
                          <dt>{stat.displayProperties.name}</dt>
                          <dd>{stat.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {duplicatesOnly && (
                    <div className={styles.comparison}>
                      {ownedCopies.map((copy) => (
                        <div key={copy.id}>
                          <CommandCenterItemArt item={copy} />
                          <strong>
                            {storedNames.get(copy.owner) ?? 'Deposito'} · {copy.power} · ID …
                            {copy.id.slice(-6)}
                          </strong>
                          <p>{advice.get(copy.id)?.label ?? 'Da confrontare'}</p>
                          {roleHints.has(copy.id) && (
                            <p>
                              Da provare per {roleHints.get(copy.id)?.join(', ')} in base ai perk
                              installati.
                            </p>
                          )}
                          {copy.bucket.inWeapons && (
                            <p>
                              Indizi per {use}:{' '}
                              {weaponAssessment(copy, use).signals.join(' · ') ||
                                'nessun perk individuato'}
                            </p>
                          )}
                          <p>
                            {copy.sockets?.allSockets
                              .filter((socket) => socket.isPerk)
                              .map(
                                (socket) =>
                                  (socket.actuallyPlugged ?? socket.plugged)?.plugDef
                                    .displayProperties.name,
                              )
                              .filter(Boolean)
                              .join(' · ') || 'Perk non disponibili'}
                          </p>
                          {candidateIds.has(copy.id) && (
                            <button
                              type="button"
                              aria-pressed={ps5.includes(copy.id)}
                              onClick={() => togglePs5(copy.id)}
                            >
                              {ps5.includes(copy.id)
                                ? 'Rimuovi dalla Lista PS5'
                                : 'Aggiungi alla Lista PS5'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {recommendation && (
                    <p>
                      <strong>{recommendation.label}.</strong> {recommendation.reason}
                    </p>
                  )}
                  {!recommendation && copies > 1 && (
                    <p>
                      <strong>Da confrontare.</strong> Controlla le differenze del roll prima di
                      scegliere.
                    </p>
                  )}
                  {details.sockets
                    ?.filter((socket) => socket.perk || socket.mod)
                    .map((socket) => (
                      <details key={socket.index}>
                        <summary>{socket.category || `Alloggiamento ${socket.index + 1}`}</summary>
                        <ul>
                          {socket.plugs.map((plug) => (
                            <li key={plug.hash}>
                              <strong>{plug.name}</strong>
                              {plug.installed
                                ? ' · Installato'
                                : plug.selectable
                                  ? ' · Selezionabile'
                                  : plug.canRoll
                                    ? ' · Potenziale'
                                    : ''}
                              {plug.enhanced && ' · Potenziato'}
                              {plug.description && <div>{plug.description}</div>}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ))}
                  {assessment && (
                    <p>
                      Perk rilevanti: {assessment.signals.join(', ') || 'nessuno identificato'}.
                    </p>
                  )}
                  {assessment && assessment.conditional.length > 0 && (
                    <p>Perk legati a eliminazioni: {assessment.conditional.join(', ')}.</p>
                  )}
                </details>
              );
            })}
            {!visibleMatches.length && <p>Nessun oggetto corrispondente.</p>}
            {visibleMatches.length > limit && (
              <button type="button" onClick={() => setLimit(limit + 20)}>
                Mostra altri risultati
              </button>
            )}
          </div>
        </section>
      )}
      {view === 'analysis' && <CommandCenterDps />}
      {view === 'analysis' && reviewView === 'ps5' && (
        <section className={styles.card}>
          <h2>Lista PS5</h2>
          {!ps5.length && <p>Aggiungi una copia dal confronto doppioni.</p>}
          {ps5Error && <p role="alert">La lista non è stata salvata su questo dispositivo.</p>}
          {ps5.map((id) => {
            const item = comparable.find((entry) => entry.id === id);
            return (
              <div className={styles.listRow} key={id}>
                {item && <CommandCenterItemArt item={item} />}
                <span>
                  {item
                    ? `${item.name} · ${storedNames.get(item.owner) ?? 'Deposito'} · Potere ${item.power}`
                    : 'Copia non più presente'}{' '}
                  · ID …{id.slice(-6)}
                  {!candidateIds.has(id) && ' · Ricontrolla prima di smontare'}
                </span>
                <button type="button" onClick={() => togglePs5(id)}>
                  Rimuovi
                </button>
              </div>
            );
          })}
        </section>
      )}
      {view === 'analysis' && reviewView === 'infusion' && (
        <InfusionReview items={comparable} candidates={candidateIds} />
      )}
      {view === 'analysis' && reviewView === 'crafting' && <CraftingReview weapons={weapons} />}
      {view === 'analysis' && reviewView === 'history' && (
        <section className={styles.card}>
          <h2>Storico inventario su questo dispositivo</h2>
          {historyError && <p role="alert">Salvataggio locale non disponibile.</p>}
          {!history.length && !historyError && (
            <p>Le prossime modifiche all’inventario compariranno qui.</p>
          )}
          {history.map((entry, index) => (
            <details key={entry.date + index}>
              <summary>
                {new Date(entry.date).toLocaleString('it-IT')} · {entry.added.length} aggiunti,{' '}
                {entry.removed.length} rimossi, {entry.changed.length} modificati
              </summary>
              {entry.added.length > 0 && <p>Aggiunti: {entry.added.join(', ')}</p>}
              {entry.removed.length > 0 && <p>Rimossi: {entry.removed.join(', ')}</p>}
              {entry.changed.length > 0 && <p>Modificati: {entry.changed.join(', ')}</p>}
            </details>
          ))}
        </section>
      )}
      {view === 'builds' && (
        <section className={styles.card}>
          <h2>Build</h2>
          <CommandCenterBuilds stores={stores} items={activeItems} builds={builds} />
        </section>
      )}
      {view === 'chatgpt' && (
        <>
          <CommandCenterChatGPT
            stores={stores}
            ready={Boolean(profile && activeItems.length)}
            exportFull={() => downloadArchive('all')}
            exportCompact={downloadCompact}
            createFile={() =>
              new File([JSON.stringify(createFullArchive(true))], 'Vault-V19.1-ChatGPT.json', {
                type: 'application/json',
              })
            }
          />
          {exportError && <p role="alert">Impossibile creare il JSON completo.</p>}
          {exported && !exportError && <p role="status">JSON pronto da allegare in ChatGPT.</p>}
        </>
      )}
      {view === 'planning' && (
        <CommandCenterJournal membershipId={membershipId} items={activeItems} builds={builds} />
      )}
      {view === 'export' && (
        <>
          <CommandCenterBackup
            membershipId={membershipId}
            ps5={ps5}
            restoreExtras={restoreExtras}
            history={history}
            savedSearch={savedSearch}
          />
          <section className={styles.card}>
            <h2>Esportazioni</h2>
            <button
              type="button"
              onClick={downloadCompact}
              disabled={!profile || !activeItems.length}
            >
              Esporta inventario compatto per ChatGPT
            </button>
            <label className={styles.buildInput}>
              Selezione da esportare
              <select value={exportScope} onChange={(event) => setExportScope(event.target.value)}>
                <option value="all">Inventario completo</option>
                <option value="heavy">Solo armi pesanti</option>
                {stores
                  .filter((store) => !store.isVault)
                  .map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name} · equipaggiato
                    </option>
                  ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => downloadArchive()}
              disabled={!profile || !activeItems.length}
            >
              Esporta backup completo o selezione
            </button>
            {exportError && <p role="alert">Impossibile creare il file JSON.</p>}
            {exported && (
              <p role="status">
                Allega il JSON a ChatGPT per analizzare il tuo inventario e preparare una build.
              </p>
            )}
          </section>
        </>
      )}
      {view === 'settings' && (
        <section className={styles.card}>
          <h2>Impostazioni</h2>
          <p>
            Manifest {manifest ? 'caricato' : 'in caricamento'} ·{' '}
            {updated ? `Inventario aggiornato alle ${updated}` : 'In attesa dell’inventario'}
          </p>
          <div className={styles.actions}>
            <button type="button" onClick={refresh}>
              Aggiorna inventario
            </button>
            <Link to="/settings">Lingua e aggiornamento automatico</Link>
          </div>
        </section>
      )}
      <div hidden={view !== 'inventory'}>{children}</div>
    </div>
  );
}
