import type { Product } from "../lib/catalog";
export function mountStore(
  root: ShadowRoot,
  collection: readonly Product[],
  storeData?: {
    categories: Array<{ id: number; name: string; visible: boolean; sortOrder: number }>;
    products: Array<Record<string, unknown> & { id: number; cat: number; title: string; price: number; imageUrls: string[] }>;
  } | null,
  cloud?: typeof import("./cloud").cloud
): () => void;
