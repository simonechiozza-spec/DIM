import { useState } from 'react';
import * as styles from './GuardianCommandCenter.m.scss';
import { simulateDps } from './smart-build-engine';

const inputs = {
  hit: ['Danno per colpo a segno', 0],
  rpm: ['Colpi al minuto', 60],
  magazine: ['Colpi nel caricatore', 1],
  reload: ['Secondi di ricarica', 2],
  duration: ['Durata fase (secondi)', 20],
  ammo: ['Colpi disponibili, incluso il caricatore', 6],
  hitRate: ['Colpi a segno (%)', 100],
  multiplier: ['Moltiplicatore medio (1 = nessun bonus)', 1],
} as const;
type Field = keyof typeof inputs;

export default function CommandCenterDps() {
  const [values, setValues] = useState<Partial<Record<Field, string>>>({});
  const [evidence, setEvidence] = useState('');
  const fields = Object.keys(inputs) as Field[];
  const result = simulateDps(
    Object.fromEntries(
      fields.map((key) => [key, values[key] === '' ? NaN : Number(values[key] ?? inputs[key][1])]),
    ) as Record<Field, number>,
  );
  const format = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
  return (
    <details className={styles.card}>
      <summary>Simula danno e DPS di una fase</summary>
      <p>
        Un’arma alla volta, caricatore pieno al via. I valori iniziali sono ipotesi modificabili.
        Inserisci il danno per colpo sul bersaglio scelto.
      </p>
      <div className={styles.actions}>
        {fields.map((key) => (
          <label key={key}>
            {inputs[key][0]}
            <input
              type="number"
              step="any"
              min="0"
              inputMode="decimal"
              value={values[key] ?? inputs[key][1]}
              onChange={(event) => setValues({ ...values, [key]: event.target.value })}
            />
          </label>
        ))}
      </div>
      <label className={styles.buildInput}>
        Fonte del danno per colpo verificato (facoltativa)
        <input value={evidence} onChange={(event) => setEvidence(event.target.value)} />
      </label>
      <p>
        {evidence.trim()
          ? 'Danno per colpo dichiarato verificato da te. '
          : 'Danno per colpo da verificare. '}
        Il totale e il DPS sono stime del modello.
      </p>
      <p role="status">
        {result
          ? `${result.shots} colpi sparati · ${format.format(result.total)} danni stimati · ${format.format(result.dps)} DPS stimati`
          : 'Completa i valori della simulazione.'}
      </p>
    </details>
  );
}
