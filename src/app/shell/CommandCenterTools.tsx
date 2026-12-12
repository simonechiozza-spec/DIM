import { DimItem } from 'app/inventory/item-types';
import {
  currenciesSelector,
  storesSelector,
  upgradeCurrenciesSelector,
} from 'app/inventory/selectors';
import { Loadout } from 'app/loadout/loadout-types';
import { exportBackupData, exportLocalData } from 'app/storage/export-data';
import { useThunkDispatch } from 'app/store/thunk-dispatch';
import { download } from 'app/utils/download';
import { FormEvent, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router';
import CommandCenterItemArt from './CommandCenterItemArt';
import * as styles from './GuardianCommandCenter.m.scss';

const sections = {
  raid: {
    label: 'Raid e squadra',
    fields: [
      ['Attività / incontro', 'text'],
      ['Build o ruolo', 'text'],
      ['Squadra e supporto', 'text'],
      ['Rotazione, cambi e mod', 'textarea'],
    ],
  },
  dps: {
    label: 'Prove DPS',
    fields: [
      ['Boss / difficoltà', 'text'],
      ['Build e armi', 'text'],
      ['Danno totale', 'number'],
      ['Fasi', 'number'],
      ['Squadra e condizioni', 'textarea'],
    ],
  },
  wish: {
    label: 'Lista dei desideri',
    fields: [
      ['Nome esatto arma', 'text'],
      ['Perk desiderati, separati da virgola', 'textarea'],
    ],
  },
  materials: {
    label: 'Piano materiali',
    fields: [
      ['Oggetto o upgrade', 'text'],
      ['Nome materiale', 'text'],
      ['Quantità necessaria', 'number'],
    ],
  },
  patch: {
    label: 'Note patch',
    fields: [
      ['Arma, perk o esotica', 'text'],
      ['URL della nota ufficiale Bungie', 'url'],
      ['Modifica da verificare', 'textarea'],
    ],
  },
} as const;

type Tool = keyof typeof sections;
type Entry = { id: string; created: string; tool: Tool; fields: string[] };
const kinds = Object.keys(sections) as Tool[];

function officialLink(input: string) {
  try {
    const url = new URL(input);
    return url.protocol === 'https:' &&
      ['www.bungie.net', 'bungie.net', 'help.bungie.net'].includes(url.hostname) &&
      !url.username &&
      !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

function validEntries(value: unknown): value is Entry[] {
  return (
    Array.isArray(value) &&
    value.length <= 300 &&
    value.every(
      (row) =>
        row &&
        typeof row === 'object' &&
        typeof row.id === 'string' &&
        row.id.length <= 50 &&
        typeof row.created === 'string' &&
        Number.isFinite(Date.parse(row.created)) &&
        kinds.includes(row.tool) &&
        Array.isArray(row.fields) &&
        row.fields.length === sections[row.tool as Tool].fields.length &&
        row.fields.every((field: unknown) => typeof field === 'string' && field.length <= 1200) &&
        (row.tool !== 'patch' || !!officialLink(row.fields[1])),
    ) &&
    new Set(value.map((row) => row.id)).size === value.length
  );
}

function readJournal(membershipId: string): Entry[] {
  try {
    const raw: unknown = JSON.parse(
      localStorage.getItem('dvc-v19-journal:' + membershipId) ?? '[]',
    );
    return validEntries(raw) ? raw : [];
  } catch {
    return [];
  }
}

const normalize = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase('it-IT');

function plugNames(item: DimItem) {
  if (!item.sockets || item.sockets.fromDefinitions) return [];
  return item.sockets.allSockets.flatMap((socket) => {
    const installed = socket.actuallyPlugged ?? socket.plugged;
    return [
      ...(installed ? [installed] : []),
      ...socket.plugOptions.filter((plug) =>
        socket.reusablePlugItems?.some(
          (choice) => choice.canInsert && choice.plugItemHash === plug.plugDef.hash,
        ),
      ),
    ].map((plug) => normalize(plug.plugDef.displayProperties.name));
  });
}

export function CommandCenterJournal({
  membershipId,
  items,
  builds,
}: {
  membershipId: string;
  items: readonly DimItem[];
  builds: readonly Loadout[];
}) {
  const [tool, setTool] = useState<Tool>('raid');
  const [rows, setRows] = useState(() => readJournal(membershipId));
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Entry>();
  const stores = useSelector(storesSelector);
  const regularCurrencies = useSelector(currenciesSelector);
  const upgradeCurrencies = useSelector(upgradeCurrenciesSelector);
  const currencies = [
    ...new Map([...regularCurrencies, ...upgradeCurrencies].map((c) => [c.itemHash, c])).values(),
  ];

  function save(next: Entry[]) {
    try {
      localStorage.setItem('dvc-v19-journal:' + membershipId, JSON.stringify(next));
      setRows(next);
      setError('');
      return true;
    } catch {
      setError('Salvataggio locale non disponibile. Le voci precedenti sono ancora disponibili.');
      return false;
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const fields = sections[tool].fields.map((_, i) => String(data.get(String(i)) ?? '').trim());
    if (!fields[0] || (tool === 'wish' && !fields[1])) {
      setError('Completa i campi obbligatori.');
      return;
    }
    if (tool === 'patch' && !officialLink(fields[1])) {
      setError('Inserisci un link HTTPS ufficiale di Bungie.');
      return;
    }
    const row = {
      id: editing?.id ?? crypto.randomUUID(),
      created: new Date().toISOString(),
      tool,
      fields,
    };
    const next = [row, ...rows.filter((old) => old.id !== row.id)];
    if (next.length > 300) {
      setError('Hai raggiunto 300 voci. Scarica un backup prima di rimuovere le voci più vecchie.');
      return;
    }
    if (save(next)) {
      form.reset();
      setEditing(undefined);
    }
  }

  const entries = rows.filter((row) => row.tool === tool);
  const dpsGroups = new Map<string, Entry[]>();
  if (tool === 'dps') {
    for (const row of entries) {
      const key = JSON.stringify([normalize(row.fields[0]), normalize(row.fields[4])]);
      const group = dpsGroups.get(key) ?? [];
      group.push(row);
      dpsGroups.set(key, group);
    }
  }
  const itemsById = new Map(items.filter((item) => item.instanced).map((item) => [item.id, item]));
  return (
    <section className={styles.card}>
      <h2>Preparazione e diario</h2>
      <nav className={styles.submenu} aria-label="Strumenti di preparazione">
        {kinds.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={kind === tool}
            onClick={() => {
              setTool(kind);
              setEditing(undefined);
              setError('');
            }}
          >
            {sections[kind].label}
          </button>
        ))}
      </nav>
      {tool === 'dps' && (
        <p>
          Confronta il danno medio per fase solo a parità di boss, difficoltà e condizioni della
          squadra.
        </p>
      )}
      {tool === 'materials' && (
        <p>
          Inserisci il costo mostrato in gioco. Il saldo usa i materiali visibili nell’inventario.
        </p>
      )}
      {tool === 'patch' && (
        <p>
          Registra una modifica dalla fonte ufficiale per trovare le build da ricontrollare.{' '}
          <a href="https://www.bungie.net/7/en/News" target="_blank" rel="noreferrer">
            Notizie Bungie
          </a>
        </p>
      )}
      <form key={tool + (editing?.id ?? '')} onSubmit={add} className={styles.buildInput}>
        <div className={styles.actions}>
          {sections[tool].fields.map(([label, type], index) => (
            <label key={label}>
              {label}
              {type === 'textarea' ? (
                <textarea
                  name={String(index)}
                  rows={2}
                  maxLength={1200}
                  required={tool === 'wish'}
                  defaultValue={editing?.fields[index]}
                />
              ) : (
                <input
                  name={String(index)}
                  type={type}
                  min={type === 'number' ? 1 : undefined}
                  max={type === 'number' ? 999999999 : undefined}
                  maxLength={1200}
                  required={
                    index === 0 || type === 'number' || type === 'url' || tool === 'materials'
                  }
                  defaultValue={editing?.fields[index]}
                />
              )}
            </label>
          ))}
        </div>
        <div className={styles.actions}>
          <button type="submit">{editing ? 'Salva modifiche' : 'Aggiungi voce'}</button>
          {editing && (
            <button type="button" onClick={() => setEditing(undefined)}>
              Annulla
            </button>
          )}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {tool === 'dps' &&
        [...dpsGroups.entries()]
          .filter(([, group]) => group.length > 1)
          .map(([key, group]) => (
            <details key={key} className={styles.history}>
              <summary>
                Confronto · {group[0].fields[0]} · {group.length} prove
              </summary>
              <ul>
                {[...group]
                  .sort(
                    (a, b) =>
                      Number(b.fields[2]) / Number(b.fields[3]) -
                      Number(a.fields[2]) / Number(a.fields[3]),
                  )
                  .map((row) => (
                    <li key={row.id}>
                      {row.fields[1] || 'Build non indicata'} ·{' '}
                      {Math.round(Number(row.fields[2]) / Number(row.fields[3])).toLocaleString(
                        'it-IT',
                      )}{' '}
                      per fase
                    </li>
                  ))}
              </ul>
            </details>
          ))}
      {!entries.length && <p>Nessuna voce salvata.</p>}
      {entries.map((row) => {
        const [title, detail, amount, phases] = row.fields;
        const wishItems =
          tool === 'wish'
            ? items.filter((item) => item.instanced && normalize(item.name) === normalize(title))
            : [];
        const wanted = detail?.split(',').map(normalize).filter(Boolean) ?? [];
        const materials =
          tool === 'materials'
            ? items.filter((item) => !item.instanced && normalize(item.name) === normalize(detail))
            : [];
        const currency =
          tool === 'materials'
            ? currencies.find(
                (entry) => normalize(entry.displayProperties.name) === normalize(detail),
              )
            : undefined;
        const owned = currency?.quantity ?? materials.reduce((sum, item) => sum + item.amount, 0);
        const affected =
          tool === 'patch'
            ? builds.filter((build) =>
                build.items.some((entry) => {
                  const item = itemsById.get(entry.id);
                  return (
                    item &&
                    (normalize(item.name) === normalize(title) ||
                      plugNames(item).includes(normalize(title)))
                  );
                }),
              )
            : [];
        return (
          <details key={row.id} className={styles.history}>
            <summary>
              {title} · {new Date(row.created).toLocaleDateString('it-IT')}
            </summary>
            <dl className={styles.metrics}>
              {row.fields.slice(1).map(
                (value, i) =>
                  value && (
                    <div key={i}>
                      <dt>{sections[tool].fields[i + 1][0]}</dt>
                      <dd>{value}</dd>
                    </div>
                  ),
              )}
            </dl>
            {tool === 'dps' && Number(phases) > 0 && (
              <p>
                Media per fase:{' '}
                {Math.round(Number(amount) / Number(phases)).toLocaleString('it-IT')}
              </p>
            )}
            {tool === 'wish' &&
              (wishItems.length ? (
                <ul>
                  {wishItems.map((item) => {
                    const available = plugNames(item);
                    const missing = wanted.filter((perk) => !available.includes(perk));
                    return (
                      <li key={item.id}>
                        <CommandCenterItemArt item={item} />
                        {stores.find((store) => store.id === item.owner)?.name ?? item.owner} · ID …
                        {item.id.slice(-6)} ·{' '}
                        {missing.length ? `Mancano: ${missing.join(', ')}` : 'Roll trovato'}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>Nessuna copia con questo nome nell’inventario.</p>
              ))}
            {tool === 'materials' && (
              <p>
                {materials.length || currency
                  ? `Disponibili: ${owned} · Mancanti: ${Math.max(0, Number(amount) - owned)}`
                  : 'Saldo non disponibile nell’inventario.'}
              </p>
            )}
            {tool === 'patch' && (
              <p>
                <a href={officialLink(detail)} target="_blank" rel="noreferrer">
                  Apri nota Bungie
                </a>{' '}
                ·{' '}
                {affected.length
                  ? `Build da verificare: ${affected.map((build) => build.name).join(', ')}`
                  : 'Nessuna corrispondenza nelle build salvate.'}
              </p>
            )}
            <div className={styles.actions}>
              <button type="button" onClick={() => setEditing(row)}>
                Modifica
              </button>
              <button
                type="button"
                onClick={() => save(rows.filter((other) => other.id !== row.id))}
              >
                Rimuovi
              </button>
            </div>
          </details>
        );
      })}
    </section>
  );
}

export type HistoryChange = { date: string; added: string[]; removed: string[]; changed: string[] };

function validHistory(value: unknown): value is HistoryChange[] {
  return (
    Array.isArray(value) &&
    value.length <= 30 &&
    value.every(
      (entry) =>
        entry &&
        typeof entry.date === 'string' &&
        Number.isFinite(Date.parse(entry.date)) &&
        ['added', 'removed', 'changed'].every(
          (key) =>
            Array.isArray(entry[key]) &&
            entry[key].length <= 6000 &&
            entry[key].every((label: unknown) => typeof label === 'string' && label.length < 400),
        ),
    )
  );
}

export function CommandCenterBackup({
  membershipId,
  ps5,
  restoreExtras,
  history,
  savedSearch,
}: {
  membershipId: string;
  ps5: readonly string[];
  history: HistoryChange[];
  savedSearch: string;
  restoreExtras: (ids: string[], history: HistoryChange[], savedSearch?: string) => void;
}) {
  const dispatch = useThunkDispatch();
  const [message, setMessage] = useState('');

  return (
    <section className={styles.card}>
      <h2>Backup e ripristino</h2>
      <div className={styles.actions}>
        <button
          type="button"
          onClick={async () => {
            try {
              download(
                JSON.stringify({
                  kind: 'Vault V19',
                  history,
                  savedSearch,
                  schema: 1,
                  ps5,
                  journal: readJournal(membershipId),
                }),
                'Vault-V19-backup.json',
                'application/json',
              );
              setMessage('Backup dei dati locali Vault V19 scaricato.');
            } catch {
              setMessage('Impossibile scaricare il backup.');
            }
          }}
        >
          Backup dati locali Vault V19
        </button>
        <button
          type="button"
          onClick={async () => {
            try {
              exportBackupData(await dispatch(exportLocalData()));
              setMessage('Backup DIM di build, note, tag, ricerche e impostazioni scaricato.');
            } catch {
              setMessage('Impossibile scaricare il backup DIM.');
            }
          }}
        >
          Backup build e impostazioni
        </button>
        <label>
          Unisci backup Vault V19
          <input
            type="file"
            accept=".json,application/json"
            onChange={async (event) => {
              const field = event.currentTarget;
              const file = field.files?.[0];
              field.value = '';
              if (!file) return;
              try {
                if (file.size > 2_500_000) throw Error();
                const data = JSON.parse(await file.text());
                if (
                  data?.kind !== 'Vault V19' ||
                  data.schema !== 1 ||
                  !validEntries(data.journal) ||
                  (data.history !== undefined && !validHistory(data.history)) ||
                  (data.savedSearch !== undefined &&
                    (typeof data.savedSearch !== 'string' || data.savedSearch.length > 200)) ||
                  !Array.isArray(data.ps5) ||
                  data.ps5.length > 1500 ||
                  data.ps5.some((id: unknown) => typeof id !== 'string' || !/^\d{1,20}$/.test(id))
                )
                  throw Error();
                const journal = [
                  ...new Map(
                    [...data.journal, ...readJournal(membershipId)].map((entry) => [
                      entry.id,
                      entry,
                    ]),
                  ).values(),
                ];
                if (journal.length > 300) throw Error();
                localStorage.setItem('dvc-v19-journal:' + membershipId, JSON.stringify(journal));
                restoreExtras(
                  [...new Set<string>([...ps5, ...data.ps5])],
                  data.history ?? [],
                  data.savedSearch,
                );
                setMessage('Backup unito ai dati già presenti.');
              } catch {
                setMessage(
                  'Impossibile completare il ripristino. Scegli un backup Vault V19 compatibile e verifica lo spazio locale.',
                );
              }
            }}
          />
        </label>
        <Link to="/settings#storage">Ripristina backup DIM</Link>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
