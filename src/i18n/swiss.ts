import type { Catalog } from './catalogs/fr-FR';

type Tree = { [key: string]: string | Tree };

function mapStrings(tree: Tree, transform: (value: string) => string): Tree {
  return Object.fromEntries(Object.entries(tree).map(([key, value]) => [key, typeof value === 'string' ? transform(value) : mapStrings(value, transform)]));
}

/** Swiss Standard German writes ss where German writes ß. */
export function toSwissGerman(catalog: Catalog): Catalog {
  return mapStrings(catalog as unknown as Tree, (value) => value.replace(/ß/g, 'ss').replace(/ẞ/g, 'SS')) as unknown as Catalog;
}
