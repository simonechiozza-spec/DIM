import { DimItem } from 'app/inventory/item-types';
import { useState } from 'react';
import * as styles from './GuardianCommandCenter.m.scss';

export function itemArtUrl(path?: string) {
  if (path?.startsWith('/common/')) return 'https://www.bungie.net' + path;
  if (path?.startsWith('https://www.bungie.net/common/')) return path;
  return undefined;
}

export default function CommandCenterItemArt({ item }: { item: Pick<DimItem, 'icon' | 'rarity'> }) {
  const url = itemArtUrl(item.icon);
  const [failedUrl, setFailedUrl] = useState<string>();
  if (!url || failedUrl === url) return null;
  return (
    <img
      className={styles.itemArt}
      data-rarity={item.rarity}
      src={url}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(url)}
    />
  );
}
