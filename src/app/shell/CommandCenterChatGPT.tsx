import { DimStore } from 'app/inventory/store-types';
import { useRef, useState } from 'react';
import * as styles from './GuardianCommandCenter.m.scss';

export default function CommandCenterChatGPT({
  stores,
  exportFull,
  exportCompact,
  createFile,
  ready,
}: {
  stores: readonly DimStore[];
  exportFull: () => void;
  exportCompact: () => void;
  createFile: () => File;
  ready: boolean;
}) {
  const [guardian, setGuardian] = useState('Tutti e tre');
  const [goal, setGoal] = useState('Danni ai boss in squadra');
  const [status, setStatus] = useState('');
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const message = [
    `Analizza il JSON compatto di Destiny Vault Control V19.1 che allego. Guardiano: ${guardian}. Obiettivo: ${goal}.`,
    'Per ogni build indica sottoclasse ed elemento, Super, abilità, aspetti, frammenti, tre armi con perk effettivi e catalizzatore, cinque pezzi di armatura con statistiche, set, natura elementale se presente, mod e manufatto stagionale con i perk da attivare.',
    'Usa gli oggetti posseduti con gli ID di istanza esatti e i dati verificabili del Manifest. Distingui perk già installati, selezionabili e soltanto potenziali, mod disponibili e cambi da fare in gioco. Se manca un dato, segnalalo. Spiega rotazione, ruolo in squadra e compromessi.',
    'Oltre alla guida completa in italiano, restituisci un JSON importabile in Vault V19 per armi e armature, con name, itemIds e, se noti, mods (hash), socketOverrides (mappa ID → indice socket → hash), subclass e artifact (oggetti con hash e socketOverrides). Conserva gli ID come stringhe e usa un oggetto per slot.',
  ].join('\n\n');
  return (
    <section className={styles.card}>
      <h2>ChatGPT Plus</h2>
      <p>
        Scarica il JSON compatto, apri ChatGPT con il tuo account Plus e allega il file insieme al
        messaggio.
      </p>
      <div className={styles.actions}>
        <label>
          Guardiano
          <select
            value={guardian}
            onChange={(event) => {
              setGuardian(event.target.value);
              setStatus('');
            }}
          >
            <option>Tutti e tre</option>
            {stores
              .filter((store) => !store.isVault)
              .map((store) => (
                <option key={store.id}>{store.className || store.name}</option>
              ))}
          </select>
        </label>
        <label>
          Obiettivo
          <select
            value={goal}
            onChange={(event) => {
              setGoal(event.target.value);
              setStatus('');
            }}
          >
            <option>Danni ai boss in squadra</option>
            <option>PvE generale e sopravvivenza</option>
            <option>Controllo dei gruppi di nemici</option>
            <option>PvP</option>
            <option>Confronto dei doppioni e delle build</option>
          </select>
        </label>
      </div>
      <label className={styles.buildInput}>
        Messaggio per ChatGPT
        <textarea readOnly rows={5} value={message} ref={messageRef} />
      </label>
      <div className={styles.actions}>
        <button type="button" disabled={!ready} onClick={exportCompact}>
          Scarica JSON compatto
        </button>
        <button type="button" disabled={!ready} onClick={exportFull}>
          Scarica inventario completo
        </button>
        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button
            type="button"
            disabled={!ready}
            onClick={async () => {
              try {
                const data = {
                  files: [createFile()],
                  text: message,
                  title: 'Vault V19 · Analisi inventario',
                };
                if (!navigator.canShare?.(data)) {
                  setStatus(
                    'La condivisione del file non è disponibile. Scarica il JSON e allegalo in ChatGPT.',
                  );
                  return;
                }
                await navigator.share(data);
                setStatus('Condivisione completata nel pannello di iPadOS.');
              } catch (error) {
                if (!(error instanceof DOMException && error.name === 'AbortError')) {
                  setStatus(
                    'Impossibile condividere il file. Scarica il JSON e allegalo in ChatGPT.',
                  );
                }
              }
            }}
          >
            Condividi file e richiesta
          </button>
        )}
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(message);
              setStatus('Messaggio copiato.');
            } catch {
              messageRef.current?.focus();
              messageRef.current?.select();
              setStatus('Messaggio selezionato. Tocca Copia.');
            }
          }}
        >
          Copia messaggio
        </button>
        <a
          className="dim-button"
          href="https://chatgpt.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Apri ChatGPT
        </a>
      </div>
      {status && <p role="status">{status}</p>}
    </section>
  );
}
