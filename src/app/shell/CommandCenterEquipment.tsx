import { DimItem } from 'app/inventory/item-types';
import { DestinyRecordState } from 'bungie-api-ts/destiny2';
import { useState } from 'react';
import CommandCenterItemArt from './CommandCenterItemArt';
import * as styles from './GuardianCommandCenter.m.scss';

export function InfusionReview({
  items,
  candidates,
}: {
  items: readonly DimItem[];
  candidates: ReadonlySet<string>;
}) {
  const [query, setQuery] = useState('');
  const [targetId, setTargetId] = useState('');
  const targets = items.filter((item) => item.instanced && item.infusable);
  const target = targets.find((item) => item.id === targetId);
  const donors = target
    ? items
        .filter(
          (item) =>
            item.id !== target.id &&
            item.infusionFuel &&
            item.bucket.hash === target.bucket.hash &&
            item.power > target.power &&
            candidates.has(item.id) &&
            (target.infusionCategoryHashes ?? []).some((hash) =>
              item.infusionCategoryHashes?.includes(hash),
            ),
        )
        .sort((a, b) => b.power - a.power)
    : [];

  return (
    <section className={styles.card}>
      <h2>Infusione</h2>
      <p>
        Seleziona un pezzo da potenziare. La lista include solo donatori compatibili già segnalati
        come copie equivalenti.
      </p>
      <label className={styles.buildInput}>
        Cerca il pezzo
        <input value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className={styles.choiceList}>
        {targets
          .filter((item) =>
            item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
          )
          .slice(0, 12)
          .map((item) => (
            <button
              type="button"
              aria-pressed={targetId === item.id}
              key={item.id}
              onClick={() => setTargetId(item.id)}
            >
              <CommandCenterItemArt item={item} /> {item.name} · Potere {item.power} · ID …
              {item.id.slice(-6)}
            </button>
          ))}
      </div>
      {target && (
        <div>
          <h3>
            <CommandCenterItemArt item={target} /> {target.name} · Potere {target.power}
          </h3>
          {donors.length ? (
            <ul>
              {donors.map((item) => (
                <li key={item.id}>
                  <CommandCenterItemArt item={item} /> {item.name} · Potere {item.power} · ID …
                  {item.id.slice(-6)}
                </li>
              ))}
            </ul>
          ) : (
            <p>Nessun donatore compatibile tra le copie equivalenti rilevate.</p>
          )}
          <p>
            Per eseguire l’infusione, usa la schermata del pezzo su PS5. Il donatore viene
            consumato.
          </p>
        </div>
      )}
    </section>
  );
}

export function CraftingReview({ weapons }: { weapons: readonly DimItem[] }) {
  const [query, setQuery] = useState('');
  const byHash = new Map(
    weapons.filter((item) => item.patternUnlockRecord).map((item) => [item.hash, item]),
  );
  const matches = [...byHash.values()].filter((item) =>
    item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <section className={styles.card}>
      <h2>Forgiatura</h2>
      <label className={styles.buildInput}>
        Cerca un modello tra le armi possedute
        <input value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {matches.length ? (
        <div className={styles.results}>
          {matches.map((item) => {
            const record = item.patternUnlockRecord!;
            const unlocked = !(record.state & DestinyRecordState.ObjectiveNotCompleted);
            return (
              <details key={item.hash}>
                <summary>
                  <CommandCenterItemArt item={item} /> {item.name} ·{' '}
                  {unlocked ? 'Modello sbloccato' : 'Modello in corso'}
                </summary>
                {record.objectives.map((objective) => (
                  <p key={objective.objectiveHash}>
                    {objective.progress ?? 0} / {objective.completionValue}
                  </p>
                ))}
              </details>
            );
          })}
        </div>
      ) : (
        <p>Nessun modello corrispondente tra i dati disponibili.</p>
      )}
      <p>La forgiatura si esegue alla Reliquia su PS5.</p>
    </section>
  );
}
