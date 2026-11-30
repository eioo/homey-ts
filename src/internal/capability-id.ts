const letters = "abcdefghijklmnopqrstuvwxyz";
const tail = `${letters}0123456789_`;
const baseId = new RegExp(`^[${letters}][${tail}]*$`);

export function isCapabilityBaseId(id: string): boolean {
  return baseId.test(id);
}

type Characters<S extends string> = S extends `${infer First}${infer Rest}`
  ? First | Characters<Rest>
  : never;

type ValidTail<S extends string> = S extends ""
  ? true
  : S extends `${Characters<typeof tail>}${infer Rest}`
    ? ValidTail<Rest>
    : false;

type InvalidKey<K> = K extends `${Characters<typeof letters>}${infer Rest}`
  ? ValidTail<Rest> extends true
    ? never
    : K
  : K;

// Broad string-indexed catalogs are checked at runtime and do not widen typed reads.
export type CatalogKeys<C> = string extends keyof C ? unknown : Record<InvalidKey<keyof C>, never>;
