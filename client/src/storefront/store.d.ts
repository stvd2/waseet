import type { Product } from "../lib/catalog";
export function mountStore(
  root: ShadowRoot,
  collection: readonly Product[]
): () => void;
