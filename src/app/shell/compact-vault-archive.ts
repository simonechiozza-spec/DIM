/** Intern repeated large values by content. Indexes are zero-based. */
export function compactVaultArchive<
  T extends {
    hash: number;
    name: string;
    type: string;
    icon: string | undefined;
    sockets?: readonly {
      plugs: readonly {
        hash: number;
        name: string;
        description: string;
        enhanced: boolean;
      }[];
    }[];
  },
>(items: Iterable<T>, characters: readonly unknown[], extra: object) {
  function dictionary<V>() {
    const values: V[] = [];
    const indexes = new Map<string, number>();
    return {
      values,
      add(value: V) {
        const key = JSON.stringify(value);
        let index = indexes.get(key);
        if (index === undefined) {
          index = values.length;
          values.push(value);
          indexes.set(key, index);
        }
        return index;
      },
    };
  }
  const equipment = dictionary<{
    hash: number;
    name: string;
    type: string;
    icon: string | undefined;
  }>();
  const plugs = dictionary<{
    hash: number;
    name: string;
    description: string;
    enhanced: boolean;
  }>();
  const states = dictionary<unknown>();
  const socketLayouts = dictionary<unknown>();
  const arrangements = dictionary<number[]>();
  const rows = [];
  for (const { hash, name, type, icon, sockets, ...instance } of items) {
    rows.push({
      ...instance,
      definition: equipment.add({ hash, name, type, icon }),
      sockets:
        sockets &&
        arrangements.add(
          sockets.map(({ plugs: options, ...socket }) =>
            socketLayouts.add({
              ...socket,
              plugs: options.map(({ hash, name, description, enhanced, ...availability }) =>
                states.add({
                  ...availability,
                  definition: plugs.add({ hash, name, description, enhanced }),
                }),
              ),
            }),
          ),
        ),
    });
  }
  return {
    ...extra,
    schema: '19.1',
    format: 'vault-inventory-compact',
    legend:
      'items[].definition → equipment; items[].sockets → arrangements; arrangements contiene indici in socketLayouts; socketLayouts[].plugs contiene indici in states; states[].definition → plugs. Indici da zero. Gli ID di istanza sono stringhe.',
    equipment: equipment.values,
    plugs: plugs.values,
    arrangements: arrangements.values,
    socketLayouts: socketLayouts.values,
    states: states.values,
    items: rows,
    characters,
  };
}
