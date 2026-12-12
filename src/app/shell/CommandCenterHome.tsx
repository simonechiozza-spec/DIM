import { DimItem } from 'app/inventory/item-types';
import { DimStore } from 'app/inventory/store-types';
import { BucketHashes } from 'data/d2/generated-enums';
import { ReactNode, useState } from 'react';
import CommandCenterItemArt from './CommandCenterItemArt';
import * as styles from './GuardianCommandCenter.m.scss';

export const commandViews = [
  ['home', 'Home'],
  ['guardians', 'Guardiani'],
  ['weapons', 'Armi'],
  ['armor', 'Armature'],
  ['builds', 'Build'],
  ['planning', 'Preparazione'],
  ['analysis', 'Analisi'],
  ['export', 'Esportazioni'],
  ['chatgpt', 'ChatGPT Plus'],
  ['settings', 'Impostazioni'],
  ['inventory', 'Inventario'],
] as const;
export type CommandView = (typeof commandViews)[number][0];

const weaponBuckets = [
  [BucketHashes.KineticWeapons, 'Cinetiche'],
  [BucketHashes.EnergyWeapons, 'Energetiche'],
  [BucketHashes.PowerWeapons, 'Pesanti'],
] as const;
const formatCount = (value: number) => value.toLocaleString('it-IT');

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.card}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function GuardianCards({ stores, open }: { stores: readonly DimStore[]; open: () => void }) {
  return (
    <div className={styles.guardianList}>
      {stores
        .filter((store) => !store.isVault)
        .map((store) => (
          <button type="button" className={styles.guardian} key={store.id} onClick={open}>
            {store.icon && <img alt="" src={store.icon} />}
            <span>
              <strong>{store.className || store.name}</strong>
              <span>
                Potere <b>{store.powerLevel}</b>
              </span>
            </span>
          </button>
        ))}
    </div>
  );
}

export default function CommandCenterHome({
  stores,
  items,
  weapons,
  armor,
  duplicates,
  candidates,
  updated,
  navigate,
}: {
  stores: readonly DimStore[];
  items: readonly DimItem[];
  weapons: readonly DimItem[];
  armor: readonly DimItem[];
  duplicates: number;
  candidates: number;
  updated?: string;
  navigate: (view: CommandView, query?: string) => void;
}) {
  const [picked, setPicked] = useState('');
  const [gallery, setGallery] = useState<'weapons' | 'armor'>('weapons');
  const galleryItems = gallery === 'weapons' ? weapons : armor;
  const featured = [
    ...galleryItems.filter((item) => item.equipped),
    ...galleryItems.filter((item) => !item.equipped),
  ].slice(0, 5);
  const selected = featured.find((item) => item.index === picked) ?? featured[0];
  const bucketCounts = weaponBuckets.map(([hash, label]) => ({
    label,
    count: weapons.filter((weapon) => weapon.bucket.hash === hash).length,
  }));
  const counts = [
    ['Armi', weapons.length],
    ['Armature', armor.length],
    ['Esotiche', items.filter((item) => item.isExotic).length],
    ['Leggendarie', items.filter((item) => item.rarity === 'Legendary').length],
    ['Oggetti inventariati', items.length],
  ] as const;
  const total = bucketCounts.reduce((sum, group) => sum + group.count, 0);
  const blue = total ? (100 * bucketCounts[0].count) / total : 0;
  const purple = total ? blue + (100 * bucketCounts[1].count) / total : 0;
  const barColor = total
    ? `conic-gradient(#4facfc 0% ${blue}%, #ac7dfa ${blue}% ${purple}%, #f8b943 ${purple}% 100%)`
    : undefined;

  return (
    <div className={styles.dashboard}>
      <div className={styles.dashboardTop}>
        <Panel title={`I miei guardiani (${stores.filter((store) => !store.isVault).length})`}>
          <GuardianCards stores={stores} open={() => navigate('guardians')} />
        </Panel>
        <div className={styles.dashboardCenter}>
          <div className={styles.hero}>
            <img className={styles.heroArtwork} src="/guardian-art.webp" alt="" />
            <div className={styles.heroActions}>
              <h2>Bentornato, Guardiano</h2>
              <button type="button" onClick={() => navigate('inventory')}>
                Apri inventario
              </button>
              <button type="button" onClick={() => navigate('analysis')}>
                Analizza deposito
              </button>
            </div>
          </div>
          <Panel title="Equipaggiamento in evidenza">
            <div className={styles.actions}>
              <button
                type="button"
                aria-pressed={gallery === 'weapons'}
                onClick={() => setGallery('weapons')}
              >
                Armi
              </button>
              <button
                type="button"
                aria-pressed={gallery === 'armor'}
                onClick={() => setGallery('armor')}
              >
                Armature
              </button>
            </div>
            <div className={styles.featured}>
              {featured.map((item) => (
                <button
                  key={item.index}
                  type="button"
                  aria-pressed={selected?.index === item.index}
                  onClick={() => setPicked(item.index)}
                >
                  <CommandCenterItemArt item={item} />
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          </Panel>
        </div>
        <div className={styles.dashboardCenter}>
          <Panel title="Analisi deposito">
            <dl className={styles.metrics}>
              <div>
                <dt>Ultimo aggiornamento</dt>
                <dd>{updated || 'In attesa'}</dd>
              </div>
              <div>
                <dt>Armi</dt>
                <dd>{formatCount(weapons.length)}</dd>
              </div>
              <div>
                <dt>Gruppi di doppioni</dt>
                <dd>{formatCount(duplicates)}</dd>
              </div>
              <div>
                <dt>Copie candidate</dt>
                <dd>{formatCount(candidates)}</dd>
              </div>
            </dl>
            <button type="button" onClick={() => navigate('analysis')}>
              Confronta doppioni
            </button>
          </Panel>
          <Panel title="Valutazione armi">
            <p>Apri una scheda per vedere perk, statistiche e uso consigliato.</p>
            <button type="button" onClick={() => navigate('weapons')}>
              Analizza perk e roll
            </button>
          </Panel>
        </div>
      </div>
      <div className={styles.dashboardBottom}>
        <Panel title="Statistiche deposito">
          <dl className={styles.metrics}>
            {counts.map(([label, count]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{formatCount(count)}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="Distribuzione armi">
          <div className={styles.distribution}>
            <span className={styles.ring} style={{ background: barColor }} aria-hidden="true">
              <strong>{formatCount(total)}</strong>
            </span>
            <dl className={styles.metrics}>
              {bucketCounts.map(({ label, count }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{formatCount(count)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Panel>
        <Panel title={gallery === 'armor' ? 'Statistiche armatura' : 'Statistiche arma'}>
          {selected && (
            <button type="button" onClick={() => navigate(gallery, selected.name)}>
              Apri scheda oggetto
            </button>
          )}
          {selected && (
            <>
              <strong>{selected.name}</strong>
              <dl className={styles.metrics}>
                {selected.stats?.slice(0, 6).map((stat) => (
                  <div key={stat.statHash}>
                    <dt>{stat.displayProperties.name}</dt>
                    <dd>{stat.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </Panel>
        <Panel title="Le tue build">
          <p>Importa una build preparata in ChatGPT oppure equipaggia una build salvata.</p>
          <button type="button" onClick={() => navigate('chatgpt')}>
            ChatGPT Plus
          </button>
          <button type="button" onClick={() => navigate('builds')}>
            Apri Build
          </button>
        </Panel>
      </div>
    </div>
  );
}
