import { useLayoutEffect, useRef } from "react";
import { products } from "@/lib/catalog";
import { mountStore } from "@/storefront/store.js";
import layout from "@/storefront/layout.html?raw";
import styles from "@/storefront/store.css?inline";

type StoreData = {
  categories: Array<{ id: number; name: string; visible: boolean; sortOrder: number }>;
  products: Array<Record<string, unknown> & { id: number; cat: number; title: string; price: number; imageUrls: string[] }>;
};

/** Keep the existing Shadow DOM storefront and visual design intact. */
export default function Home() {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const target = host.current!;
    const root = target.shadowRoot ?? target.attachShadow({ mode: "open" });
    const sheet = document.createElement("style");
    sheet.textContent = styles;
    const shell = document.createElement("template");
    shell.innerHTML = layout;
    root.replaceChildren(sheet, shell.content.cloneNode(true));
    let active = true;
    let unmount = mountStore(root, products);
    fetch("/api/storefront", { credentials: "include", cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Central catalog is not ready");
        return response.json() as Promise<StoreData>;
      })
      .then(data => {
        if (!active || !Array.isArray(data.categories) || !Array.isArray(data.products)) return;
        unmount();
        unmount = mountStore(root, products, data);
      })
      .catch(() => {
        // Keep the repository's current catalog usable until Supabase is configured.
      });
    return () => {
      active = false;
      unmount();
      root.replaceChildren();
    };
  }, []);
  return <div ref={host} dir="rtl" lang="ar" className="nasj-store" />;
}
