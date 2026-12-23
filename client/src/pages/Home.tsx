import { useLayoutEffect, useRef } from "react";
import { products } from "@/lib/catalog";
import { cloud } from "@/storefront/cloud";
import { publicCloudConfig } from "@shared/publicConfig";
import { stagingStorefront } from "@shared/stagingFixtures";
import { mountStore } from "@/storefront/store.js";
import layout from "@/storefront/layout.html?raw";
import styles from "@/storefront/store.css?inline";

type StoreData = {
  synthetic?: boolean;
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
    const loading = document.createElement("section");
    loading.className = "store-init";
    loading.setAttribute("role", "status");
    loading.setAttribute("aria-live", "polite");
    loading.setAttribute("aria-label", "جارٍ تحميل متجر نَسْج");
    const message = document.createElement("div");
    message.className = "store-init__message";
    const spinner = document.createElement("span");
    spinner.className = "store-init__spinner";
    spinner.setAttribute("aria-hidden", "true");
    const label = document.createElement("p");
    label.textContent = "جارٍ تحميل متجر نَسْج…";
    message.append(spinner, label);
    const skeleton = document.createElement("div");
    skeleton.className = "store-init__cards";
    skeleton.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 4; index += 1) {
      const card = document.createElement("div");
      card.className = "store-init__card";
      const image = document.createElement("span");
      image.className = "store-init__image store-init__placeholder";
      const title = document.createElement("span");
      title.className = "store-init__line store-init__placeholder";
      const price = document.createElement("span");
      price.className = "store-init__line store-init__line--short store-init__placeholder";
      card.append(image, title, price);
      skeleton.append(card);
    }
    loading.append(message, skeleton);
    root.append(loading);
    const start = (data: StoreData | null) => {
      if (!active || unmount) return;
      loading.remove();
      // Recheck when the async catalog resolves; missing config is always offline.
      const cloudAvailable = publicCloudConfig() !== null;
      unmount = mountStore(
        root,
        cloudAvailable ? products : [],
        cloudAvailable ? data : (data?.synthetic === true ? data : stagingStorefront),
        cloudAvailable ? cloud : undefined
      );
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
