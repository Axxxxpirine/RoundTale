import type { Catalog } from './catalogs/fr-FR';

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };

type Tree = { [key: string]: string | Tree };

function mergeTree(base: Tree, diff: Tree): Tree {
  const merged: Tree = { ...base };
  for (const [key, value] of Object.entries(diff)) {
    const current = base[key];
    merged[key] = typeof value === 'string' || typeof current === 'string' || current === undefined ? value : mergeTree(current, value);
  }
  return merged;
}

/** A regional variant: the base catalog with only the differing texts replaced. */
export function mergeCatalog(base: Catalog, diff: DeepPartial<Catalog>): Catalog {
  return mergeTree(base as unknown as Tree, diff as unknown as Tree) as unknown as Catalog;
}
