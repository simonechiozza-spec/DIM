import { loadoutsByItemSelector } from 'app/loadout/selectors';
import { useState } from 'react';
import { useSelector } from 'react-redux';
import { vaultControlSelector } from './selectors';

export default function CleanupPanel() {
  const report = useSelector(vaultControlSelector);
  const loadouts = useSelector(loadoutsByItemSelector);
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button type="button" className="dim-button" onClick={() => setOpen(!open)}
        aria-expanded={open}>
        Pulizia deposito
      </button>
      {open && (
        <div>
          <p>Armi: {report.weapons} · Armature: {report.armor}</p>
          <p>Gruppi duplicati: {report.duplicates.length}</p>
          <p>Analisi preliminare: nessun oggetto è autorizzato allo smantellamento.</p>
          {report.hasStoreErrors && <p>Inventario incompleto: aggiornare DIM.</p>}
          {report.duplicates.map((group) => (
            <details key={group.hash}>
              <summary>{group.name} ({group.copies.length})</summary>
              {group.copies.map((item) => (
                <div key={item.id}>
                  <p>Potenza {item.power} · Grado {item.tier} · {
                    item.protected || loadouts[item.id]?.length ? 'Protetto' : 'Da verificare'
                  }</p>
                  <p>Perk installati: {item.sockets?.map((socket) => socket.installed)
                    .filter((hash) => hash !== null).join(', ') || 'Non disponibili'}</p>
                </div>
              ))}
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
