import { useLayoutEffect, useRef } from "react";
import { products } from "@/lib/catalog";
import { cloud } from "@/storefront/cloud";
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
    let unmount: (() => void) | undefined;
    const loading = document.createElement("p");
    loading.setAttribute("role", "status");
    loading.textContent = "جارٍ تحميل متجر نَسْج…";
    root.append(loading);
    const start = (data: StoreData | null) => {
      if (!active || unmount) return;
      loading.remove();
      unmount = mountStore(root, products, data, cloud);
    };
    fetch("/api/storefront", { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(7000) })
      .then(async response => {
        if (!response.ok) throw new Error("Central catalog is not ready");
        return response.json() as Promise<StoreData>;
      })
      .then(data => {
        start(Array.isArray(data.categories) && Array.isArray(data.products) ? data : null);
      })
      .catch(() => start(null));
    return () => {
      active = false;
      unmount?.();
      root.replaceChildren();
    };
  }, []);
  return <div ref={host} dir="rtl" lang="ar" className="nasj-store" />;
}
