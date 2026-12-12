import { DimItem } from 'app/inventory/item-types';
import { unlockedPlugSetItemsSelector } from 'app/inventory/selectors';
import { DimStore } from 'app/inventory/store-types';
import { hashesToPluggableItems, isPluggableItem } from 'app/inventory/store/sockets';
import { spaceLeftForItem } from 'app/inventory/stores-helpers';
import { inGameArmorEnergyRules } from 'app/loadout-builder/types';
import { applyLoadout } from 'app/loadout-drawer/loadout-apply';
import { editLoadout } from 'app/loadout-drawer/loadout-events';
import {
  convertToLoadoutItem,
  createSocketOverridesFromEquipped,
  newLoadout,
  newLoadoutFromEquipped,
  optimalItemSet,
} from 'app/loadout-drawer/loadout-utils';
import { updateLoadout } from 'app/loadout/actions';
import { Loadout } from 'app/loadout/loadout-types';
import { fitMostMods } from 'app/loadout/mod-assignment-utils';
import { useD2Definitions } from 'app/manifest/selectors';
import { useThunkDispatch } from 'app/store/thunk-dispatch';
import { itemCanBeEquippedBy } from 'app/utils/item-utils';
import { plugFitsIntoSocket } from 'app/utils/socket-utils';
import { BucketHashes } from 'data/d2/generated-enums';
import { useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router';
import CommandCenterItemArt from './CommandCenterItemArt';
import * as styles from './GuardianCommandCenter.m.scss';
import { artifactRecommendations, optimizeArmor, rankWeaponRoll } from './smart-build-engine';

function readBuild(source: string) {
  const value: unknown = JSON.parse(source);
  if (!value || typeof value !== 'object' || !('name' in value) || !('itemIds' in value)) {
    throw Error('Il JSON deve contenere il nome della build e gli ID degli oggetti.');
  }
  const { name, itemIds } = value;
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 100 ||
    !Array.isArray(itemIds) ||
    itemIds.length < 1 ||
    itemIds.length > 8 ||
    itemIds.some((id) => typeof id !== 'string' || !/^\d{1,20}$/.test(id)) ||
    new Set(itemIds).size !== itemIds.length
  ) {
    throw Error('Usa un nome e da 1 a 8 ID di istanza diversi, scritti tra virgolette.');
  }
  const extensions = value as Record<string, unknown>;
  return { name: name.trim(), itemIds: itemIds as string[], extensions };
}

function isHash(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 0xffffffff;
}

function readOverrides(item: DimItem, value: unknown, unlocked: Set<number>) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw Error(`Socket non validi per ${item.name}.`);
  }
  const overrides: Record<number, number> = {};
  const used = new Set<number>();
  for (const [index, hash] of Object.entries(value)) {
    const socket = item.sockets?.allSockets.find((entry) => String(entry.socketIndex) === index);
    if (!socket || !isHash(hash)) throw Error(`Socket o hash non valido per ${item.name}.`);
    const special = !item.bucket.inWeapons;
    const available =
      (socket.actuallyPlugged ?? socket.plugged)?.plugDef.hash === hash ||
      socket.reusablePlugItems?.some((plug) => plug.plugItemHash === hash && plug.canInsert) ||
      (!item.sockets?.fromDefinitions &&
        socket.isReusable &&
        socket.plugOptions.some((plug) => plug.plugDef.hash === hash && plug.enabled)) ||
      (special && unlocked.has(hash) && plugFitsIntoSocket(socket, hash));
    if (!available || (special && used.has(hash))) {
      throw Error(`Opzione ${hash} non confermata o ripetuta per ${item.name}.`);
    }
    used.add(hash);
    overrides[Number(index)] = hash;
  }
  return overrides;
}

export default function CommandCenterBuilds({
  stores,
  items,
  builds,
}: {
  stores: readonly DimStore[];
  items: readonly DimItem[];
  builds: readonly Loadout[];
}) {
  const dispatch = useThunkDispatch();
  const defs = useD2Definitions();
  const [priority, setPriority] = useState(0);
  const guardians = stores.filter((store) => !store.isVault && store.destinyVersion === 2);
  const [guardianId, setGuardianId] = useState('');
  const [source, setSource] = useState('');
  const [preview, setPreview] = useState<{
    loadout: Loadout;
    storeId: string;
    itemNames: string[];
  }>();
  const [saved, setSaved] = useState(false);
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState('');
  const [goal, setGoal] = useState<'boss' | 'pve' | 'pvp'>('boss');
  const [review, setReview] = useState(false);
  const applyingRef = useRef(false);
  const guardian = guardians.find((store) => store.id === guardianId) ?? guardians[0];
  const unlocked = useSelector(unlockedPlugSetItemsSelector(guardian?.id));
  const equippedArmor =
    guardian?.items.filter((item) => item.equipped && item.bucket.inArmor) ?? [];
  const statOptions = equippedArmor.find((item) => item.stats?.length)?.stats ?? [];
  const savedBuilds = builds.filter((build) => build.classType === guardian?.classType);
  const [selectedBuildId, setSelectedBuildId] = useState('');
  const savedBuild = savedBuilds.find((build) => build.id === selectedBuildId);

  const allItemsById = new Map(
    items.filter((item) => item.instanced).map((item) => [item.id, item]),
  );
  const moves =
    guardian && savedBuild
      ? savedBuild.items.map((row) => {
          const item =
            allItemsById.get(row.id) ??
            items.find(
              (entry) => entry.hash === row.hash && entry.owner === guardian.id && !entry.instanced,
            );
          if (!item)
            return {
              id: row.id,
              name: `Oggetto …${row.id.slice(-6)}`,
              detail: 'Copia esatta non trovata',
              blocked: true,
            };
          const source = stores.find((store) => store.id === item.owner);
          if (item.owner === guardian.id)
            return {
              id: row.id,
              name: item.name,
              detail: item.equipped ? 'Già equipaggiato' : 'Già sul guardiano',
              blocked: false,
            };
          const free = spaceLeftForItem(guardian, item, [...stores]);
          return {
            id: row.id,
            name: item.name,
            detail: [
              `Da ${source?.name ?? item.owner}`,
              item.equipped ? 'Equipaggiato su un altro guardiano' : '',
              free < 1 ? 'Slot pieno: DIM proverà a fare spazio' : '',
            ]
              .filter(Boolean)
              .join(' · '),
            blocked: !itemCanBeEquippedBy(item, guardian, true),
          };
        })
      : [];

  function suggestBuild() {
    if (!guardian) return;
    const equipped = newLoadoutFromEquipped(
      'Bozza ' + goal.toUpperCase() + ' · ' + guardian.className,
      guardian,
    );
    const weapons = items.filter(
      (item) => item.instanced && item.bucket.inWeapons && !item.location.inPostmaster,
    );
    const ranks = new Map(weapons.map((item) => [item.id, rankWeaponRoll(item, goal)]));
    const { equippable } = optimalItemSet(
      weapons,
      guardian,
      (item) => 1000 * (ranks.get(item.id)?.score ?? 0) + item.power,
    );
    if (!equippable.length) {
      setMessage('Non ci sono ancora armi equipaggiabili disponibili per questo guardiano.');
      return;
    }
    const solution = optimizeArmor(
      items.filter(
        (item) =>
          item.instanced &&
          item.bucket.inArmor &&
          !item.location.inPostmaster &&
          itemCanBeEquippedBy(item, guardian, true),
      ),
      priority || undefined,
    );
    const armor = solution?.items ?? equippedArmor;
    const replacement = [...equippable, ...armor];
    const selectedSlots = new Set(replacement.map((item) => item.bucket.hash));
    const retained = equipped.items.filter((row) => {
      const current = guardian.items.find((item) => item.id === row.id && item.hash === row.hash);
      return !current || !selectedSlots.has(current.bucket.hash);
    });
    const loadout = {
      ...equipped,
      id: crypto.randomUUID(),
      items: [
        ...retained,
        ...replacement.map((item) => {
          const row = convertToLoadoutItem(item, true);
          const overrides = ranks.get(item.id)?.overrides;
          if (overrides && Object.keys(overrides).length) row.socketOverrides = overrides;
          return row;
        }),
      ],
      parameters: equipped.parameters && { mods: equipped.parameters.mods },
    };
    const fit = checkMods(armor, loadout.parameters?.mods ?? []);
    if (loadout.parameters) loadout.parameters.mods = fit.hashes;
    setSaved(false);
    setReview(false);
    setPreview({ loadout, storeId: guardian.id, itemNames: replacement.map((item) => item.name) });
    const setDetails = armor.flatMap((item) => (item.setBonus ? [item.setBonus] : []));
    const bonuses = [...new Map(setDetails.map((set) => [set.hash, set])).values()].flatMap((set) =>
      set.setPerks
        .filter((perk) => perk.requiredSetCount <= (solution?.sets[set.hash] ?? 0))
        .map((perk) => `${set.displayProperties.name} (${perk.requiredSetCount} pezzi)`),
    );
    const artifact = guardian.items.find(
      (item) => item.equipped && item.bucket.hash === BucketHashes.Artifacts,
    );
    const artifactPlan = artifact ? artifactRecommendations(artifact, goal) : [];
    const totals = statOptions
      .map(
        (stat) =>
          solution && `${stat.displayProperties.name} ${solution.stats[stat.statHash] ?? 0}`,
      )
      .filter(Boolean);
    setMessage(
      [
        'Bozza Smart Build Engine. Usa la sottoclasse e il manufatto equipaggiati come base.',
        totals.length ? `Statistiche base · ${totals.join(' · ')}.` : '',
        bonuses.length ? `Bonus set · ${bonuses.join(' · ')}.` : '',
        artifactPlan.length
          ? `Manufatto · ${artifactPlan.map((perk) => perk.name + (perk.active ? ' (attivo)' : ' (verifica in gioco)')).join(' · ')}.`
          : '',
        fit.details,
        fit.rejected ? `${fit.rejected} mod non inserite per incompatibilità o energia.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  }

  function checkMods(armor: DimItem[], hashes: number[]) {
    if (!hashes.length) return { hashes: [], rejected: 0, details: '' };
    if (!defs || !armor.length) return { hashes: [], rejected: hashes.length, details: '' };
    const installed = new Set(
      equippedArmor.flatMap(
        (item) =>
          item.sockets?.allSockets.flatMap((socket) =>
            socket.plugged ? [socket.plugged.plugDef.hash] : [],
          ) ?? [],
      ),
    );
    const mods = hashesToPluggableItems(defs, hashes).filter(
      (mod) =>
        mod.plug.energyCost !== undefined && (unlocked.has(mod.hash) || installed.has(mod.hash)),
    );
    const assignment = fitMostMods({
      defs,
      items: armor,
      plannedMods: mods,
      armorEnergyRules: inGameArmorEnergyRules,
    });
    const fitted = Object.values(assignment.itemModAssignments)
      .flat()
      .filter(isPluggableItem)
      .map((mod) => mod.hash);
    const details = armor
      .map((item) => {
        const energy = assignment.resultingItemEnergies[item.id];
        return energy && `${item.name} ${energy.energyUsed}/${energy.energyCapacity}`;
      })
      .filter(Boolean)
      .join(' · ');
    return { hashes: fitted, rejected: hashes.length - fitted.length, details };
  }

  function validateBuild() {
    setPreview(undefined);
    setSaved(false);
    setReview(false);
    setMessage('');
    if (!guardian) return;
    try {
      const { name, itemIds, extensions } = readBuild(source);
      const inventory = new Map(
        items.filter((item) => item.instanced).map((item) => [item.id, item]),
      );
      const selected: DimItem[] = [];
      const slots = new Set<number>();
      const exoticGroups = new Set<string>();
      for (const id of itemIds) {
        const item = inventory.get(id);
        if (!item) throw Error(`Oggetto non trovato nell’inventario: …${id.slice(-6)}.`);
        if (
          (!item.bucket.inWeapons && !item.bucket.inArmor) ||
          !itemCanBeEquippedBy(item, guardian)
        ) {
          throw Error(`${item.name} non è equipaggiabile su ${guardian.name}.`);
        }
        if (slots.has(item.bucket.hash))
          throw Error(`Due oggetti occupano lo stesso slot: ${item.name}.`);
        slots.add(item.bucket.hash);
        const exoticGroup = item.bucket.inWeapons ? 'arma' : 'armatura';
        if (item.isExotic && exoticGroups.has(exoticGroup)) {
          throw Error(`Puoi equipaggiare una sola ${exoticGroup} esotica.`);
        }
        if (item.isExotic) exoticGroups.add(exoticGroup);
        selected.push(item);
      }
      const weaponOverrides = extensions.socketOverrides;
      if (
        weaponOverrides !== undefined &&
        (!weaponOverrides || typeof weaponOverrides !== 'object' || Array.isArray(weaponOverrides))
      ) {
        throw Error('socketOverrides deve essere una mappa per ID di arma.');
      }
      const gear = selected.map((item) => convertToLoadoutItem(item, true));
      for (const [id, overrides] of Object.entries(weaponOverrides ?? {})) {
        const index = selected.findIndex((item) => item.id === id && item.bucket.inWeapons);
        if (index < 0) throw Error('I perk devono riferirsi a un’arma inclusa nella build.');
        gear[index].socketOverrides = readOverrides(selected[index], overrides, unlocked);
      }
      for (const [field, bucket] of [
        ['subclass', BucketHashes.Subclass],
        ['artifact', BucketHashes.Artifacts],
      ] as const) {
        const value = extensions[field];
        if (value === undefined) continue;
        if (!value || typeof value !== 'object' || !('hash' in value) || !isHash(value.hash)) {
          throw Error(`Definizione non valida per ${field}.`);
        }
        const item = guardian.items.find(
          (entry) => entry.bucket.hash === bucket && entry.hash === value.hash,
        );
        if (!item) throw Error(`Oggetto non disponibile sul guardiano: ${field}.`);
        const row = convertToLoadoutItem(item, true);
        row.socketOverrides =
          'socketOverrides' in value
            ? readOverrides(item, value.socketOverrides, unlocked)
            : createSocketOverridesFromEquipped(item);
        gear.push(row);
        selected.push(item);
      }
      const loadout = newLoadout(name, gear, guardian.classType);
      const mods = extensions.mods;
      if (mods !== undefined) {
        if (!Array.isArray(mods) || mods.length > 30 || !mods.every(isHash)) {
          throw Error('Inserisci gli hash numerici delle mod (massimo 30).');
        }
        const fit = checkMods(
          selected.filter((item) => item.bucket.inArmor),
          mods,
        );
        if (fit.rejected)
          throw Error(
            `${fit.rejected} mod non confermate o incompatibili con gli slot e l’energia attuale. ${fit.details}`,
          );
        loadout.parameters = { mods };
        setMessage(fit.details);
      }
      setPreview({ loadout, storeId: guardian.id, itemNames: selected.map((item) => item.name) });
    } catch (error) {
      setMessage(
        error instanceof SyntaxError
          ? 'Il file o il testo non contiene JSON valido.'
          : error instanceof Error
            ? error.message
            : 'Impossibile leggere la build.',
      );
    }
  }

  async function equipBuild(loadout: Loadout, store: DimStore) {
    if (applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);
    setMessage('Applicazione avviata. DIM mostra l’esito di trasferimenti ed equipaggiamento.');
    try {
      await dispatch(applyLoadout(store, loadout, { allowUndo: true, onlyMatchingClass: true }));
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  }

  return (
    <section aria-label="Build da ChatGPT e build salvate">
      <p>
        Allega l’export a ChatGPT e chiedi una build come JSON con nome e ID di istanza. Qui puoi
        importare armi, armature, perk, sottoclasse, manufatto e mod disponibili.
      </p>
      <div className={styles.actions}>
        <label>
          Guardiano
          <select
            value={guardian?.id ?? ''}
            disabled={applying}
            onChange={(event) => {
              setGuardianId(event.target.value);
              setPreview(undefined);
              setSaved(false);
              setSelectedBuildId('');
              setReview(false);
            }}
          >
            {guardians.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          File JSON della build
          <input
            type="file"
            accept=".json,application/json"
            onChange={async (event) => {
              const field = event.currentTarget;
              const file = field.files?.[0];
              setPreview(undefined);
              setSaved(false);
              if (file) {
                try {
                  if (file.size > 64_000) throw Error();
                  setSource(await file.text());
                  setMessage('');
                } catch {
                  setSource('');
                  setMessage('Impossibile leggere il file. Usa il JSON della singola build.');
                }
              }
              field.value = '';
            }}
          />
        </label>
      </div>
      <div className={styles.actions}>
        <label>
          Obiettivo
          <select value={goal} onChange={(event) => setGoal(event.target.value as typeof goal)}>
            <option value="boss">Danni ai boss</option>
            <option value="pve">PvE generale</option>
            <option value="pvp">PvP</option>
          </select>
        </label>
        <label>
          Statistica prioritaria
          <select value={priority} onChange={(event) => setPriority(Number(event.target.value))}>
            <option value={0}>Bilanciata</option>
            {statOptions.map((stat) => (
              <option key={stat.statHash} value={stat.statHash}>
                {stat.displayProperties.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!guardian || applying} onClick={suggestBuild}>
          Genera build Smart
        </button>
        <Link to="../optimizer">Ottimizza armature, statistiche e mod</Link>
      </div>
      <label className={styles.buildInput}>
        Oppure incolla il JSON
        <textarea
          value={source}
          maxLength={64000}
          rows={3}
          placeholder={'{"name":"Build boss","itemIds":["1234567890"]}'}
          onChange={(event) => {
            setSource(event.target.value);
            setPreview(undefined);
            setSaved(false);
          }}
        />
      </label>
      <div className={styles.actions}>
        <button
          type="button"
          disabled={!source.trim() || !guardian || applying}
          onClick={validateBuild}
        >
          Verifica build
        </button>
        {preview && guardian?.id === preview.storeId && (
          <>
            <button
              type="button"
              disabled={saved || applying}
              onClick={() => {
                dispatch(updateLoadout(preview.loadout));
                setSaved(true);
                setSelectedBuildId(preview.loadout.id);
                setMessage('Build salvata in DIM.');
              }}
            >
              Salva build
            </button>
            <button
              type="button"
              disabled={applying}
              onClick={() => editLoadout(preview.loadout, guardian.id, { fromExternal: true })}
            >
              Apri editor DIM
            </button>
          </>
        )}
      </div>
      {preview && (
        <div>
          <p>
            <strong>{preview.loadout.name}</strong> · {preview.itemNames.join(', ')}
          </p>
          <div className={styles.actions}>
            {preview.loadout.items.map((row) => {
              const item = allItemsById.get(row.id);
              return (
                item && (
                  <span key={row.id}>
                    <CommandCenterItemArt item={item} /> {item.name}
                  </span>
                )
              );
            })}
          </div>
        </div>
      )}
      {savedBuilds.length > 0 && (
        <div className={styles.actions}>
          <label>
            Build salvata
            <select
              value={selectedBuildId}
              disabled={applying}
              onChange={(event) => {
                setSelectedBuildId(event.target.value);
                setReview(false);
              }}
            >
              <option value="">Scegli una build</option>
              {savedBuilds.map((build) => (
                <option key={build.id} value={build.id}>
                  {build.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!guardian || !savedBuild || applying}
            onClick={() => setReview(true)}
          >
            Controlla prima di applicare
          </button>
        </div>
      )}
      {review && guardian && savedBuild && (
        <section className={styles.history}>
          <h3>
            {savedBuild.name} su {guardian.name}
          </h3>
          <ul>
            {moves.map((move, index) => (
              <li key={move.id + index}>
                {allItemsById.get(move.id) && (
                  <CommandCenterItemArt item={allItemsById.get(move.id)!} />
                )}{' '}
                {move.name} · {move.detail}
                {move.blocked && ' · Da risolvere'}
              </li>
            ))}
          </ul>
          <div className={styles.actions}>
            <button type="button" onClick={() => setReview(false)}>
              Chiudi anteprima
            </button>
            <button
              type="button"
              disabled={applying || !moves.length || moves.some((move) => move.blocked)}
              onClick={() => void equipBuild(savedBuild, guardian)}
            >
              {applying ? 'Applicazione in corso…' : 'Equipaggia sul guardiano'}
            </button>
          </div>
        </section>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
